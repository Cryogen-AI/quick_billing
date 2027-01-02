# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""One screen for the counter: bill a customer or receive stock with minimal data.

Billing        -> Sales Order (items created on the fly), optionally sent to the customer
                  (WhatsApp, when an app plugs in -- see quick_billing/integrations.py),
                  with the company's tax template (GST ...), the rates optionally
                  tax-inclusive (MRP)
Stock Receipt  -> Stock Entry (Material Receipt) into the company's default warehouse

Defaults (warehouse, customer, price list, item group ...) come from the
company's Quick Entry Settings. The documents are created when the Quick
Entry is submitted and cancelled with it. They are created as the system,
so an operator only needs the Quick Entry User role to use this screen.

The counter APIs read as the system too, so the user's User Permissions
(Company, Customer, Item Group ...) are applied by hand: see
quick_entry/user_permissions.py.
"""

import math
import re
from contextlib import contextmanager

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import add_days, cint, flt, getdate

from quick_billing.integrations import bill_senders, can_send_bills
from quick_billing.phone import validate_phone
from quick_billing import receipt_printer
from quick_billing.quick_entry import user_permissions as up
from quick_billing.quick_entry.company_masters import (
	belongs_to,
	check_company,
	check_party,
	company_condition,
	company_items,
	find_item_by_name,
	free_name,
	link_company,
)

SETTINGS = "Quick Entry Settings"
BILLING = "Billing"
STOCK_RECEIPT = "Stock Receipt"
TAX_TEMPLATE = "Sales Taxes and Charges Template"
ITEM_TAX_TEMPLATE = "Item Tax Template"
# Shipped with the app (quick_entry/print_format): an 80 mm thermal bill.
RECEIPT_FORMAT = "Quick Counter Receipt"
REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{16,64}$")
TOTAL_FIELDS = ("net_total", "total_taxes_and_charges", "grand_total", "rounded_total")


class QuickEntry(Document):
	# -----------------------------------------------------------------
	# Validation
	# -----------------------------------------------------------------

	def before_insert(self):
		# A copy / amendment starts without the previous documents.
		for fieldname in ("sales_order", "stock_entry", "payment_entry", "whatsapp_status", "whatsapp_message"):
			self.set(fieldname, None)
		for fieldname in TOTAL_FIELDS:
			self.set(fieldname, 0)
		for row in self.items:
			row.new_item = 0
		self.set_default_taxes()

	def set_default_taxes(self):
		"""Bills always take the tax template of the company's Quick Entry Settings.

		It isn't picked per bill: each item's own rate comes from its Item Tax
		Template (set when the item is created).
		"""
		if self.entry_type != BILLING:
			return
		if self.company and frappe.db.exists(SETTINGS, self.company):
			self.taxes_and_charges = frappe.db.get_value(SETTINGS, self.company, "taxes_and_charges")

	def validate(self):
		settings = get_settings(self.company)
		if getdate(self.posting_date) > getdate():
			frappe.throw(_("The date can't be in the future."))
		self.set_default_taxes()
		self.apply_defaults(settings)
		self.validate_warehouse()
		self.validate_items(settings)
		self.validate_taxes(settings)
		self.set_totals()
		self.validate_whatsapp()
		self.validate_payment_mode(settings)

	def apply_defaults(self, settings):
		if not self.warehouse:
			self.warehouse = settings.warehouse
		if self.entry_type == BILLING:
			if not self.customer:
				self.customer = settings.default_customer
			if not self.customer:
				frappe.throw(
					_("Select a Customer, or set a Default Customer in {0}.").format(
						settings_link(self.company)
					)
				)
			# Master data is per company: the company's own customers (or its walk-in one).
			check_party("Customer", self.customer, self.company)
			# Frappe fetched the name before the default customer was filled in.
			self.customer_name = frappe.db.get_value("Customer", self.customer, "customer_name")
			if not self.whatsapp_number and self.customer != settings.default_customer:
				self.whatsapp_number = get_customer_whatsapp(self.customer)
			self.supplier = self.supplier_name = self.supplier_invoice_no = None
		else:
			if self.supplier:
				check_party("Supplier", self.supplier, self.company)
				self.supplier_name = frappe.db.get_value("Supplier", self.supplier, "supplier_name")
			else:
				self.supplier_name = None
			self.supplier_invoice_no = (self.supplier_invoice_no or "").strip() or None
			# Not used by a receipt; keep the record clean.
			self.customer = self.customer_name = self.whatsapp_number = None
			self.send_on_whatsapp = 0

	def validate_warehouse(self):
		owner, is_group = frappe.db.get_value("Warehouse", self.warehouse, ["company", "is_group"])
		if owner != self.company:
			frappe.throw(
				_("Warehouse {0} belongs to {1}, not {2}.").format(
					frappe.bold(self.warehouse), owner, frappe.bold(self.company)
				)
			)
		if is_group:
			frappe.throw(
				_("Warehouse {0} is a group warehouse. Choose a ledger warehouse.").format(self.warehouse)
			)

	def validate_items(self, settings):
		if not self.items:
			frappe.throw(_("Add at least one item."))

		price_list = selling_price_list(settings)
		for row in self.items:
			row.item_name = (row.item_name or "").strip()
			if not row.item_code and row.item_name:
				# Typed the name of an item that already exists: use it.
				row.item_code = find_existing_item(row.item_name, self.company)
			if row.item_code and not row.new_item:
				check_company("Item", row.item_code, self.company)
			if row.item_code:
				item = frappe.db.get_value(
					"Item",
					row.item_code,
					["item_name", "stock_uom", "is_stock_item", "is_sales_item", "disabled"],
					as_dict=True,
				)
				if not item:
					frappe.throw(_("Row {0}: Item {1} does not exist.").format(row.idx, row.item_code))
				if item.disabled:
					frappe.throw(
						_("Row {0}: Item {1} is disabled.").format(row.idx, frappe.bold(row.item_code))
					)
				if self.entry_type == STOCK_RECEIPT and not item.is_stock_item:
					frappe.throw(
						_(
							"Row {0}: {1} is not a stock item, so it can't be received into a warehouse."
						).format(row.idx, frappe.bold(row.item_code))
					)
				if self.entry_type == BILLING and not item.is_sales_item:
					frappe.throw(
						_("Row {0}: {1} is not a sales item.").format(row.idx, frappe.bold(row.item_code))
					)
				row.item_name = row.item_name or item.item_name
				row.uom = row.uom or item.stock_uom
				check_uom(row, item.stock_uom)
				if not row.new_item:
					row.item_tax_template = None  # existing items keep their own taxes
			else:
				if not row.item_name:
					frappe.throw(
						_("Row {0}: pick an Item or type the Item Name of a new item.").format(row.idx)
					)
				row.uom = row.uom or settings.stock_uom
				row.item_group = row.item_group or default_item_group()
				if not row.item_group:
					frappe.throw(
						_("Row {0}: select the Item Group for new item {1}.").format(
							row.idx, frappe.bold(row.item_name)
						)
					)
				if frappe.db.get_value("Item Group", row.item_group, "is_group"):
					frappe.throw(
						_("Row {0}: {1} is a group. Choose an Item Group under it.").format(
							row.idx, frappe.bold(row.item_group)
						)
					)
				validate_item_tax_template(row.get("item_tax_template"), self.company, row.idx)
				if self.entry_type == STOCK_RECEIPT and not settings.is_stock_item:
					frappe.throw(
						_(
							"Row {0}: new items are created as non-stock items (Maintain Stock is off in {1}), so they can't be received."
						).format(row.idx, settings_link(self.company))
					)

			if flt(row.qty) <= 0:
				frappe.throw(_("Row {0}: Qty must be greater than 0.").format(row.idx))

			if not flt(row.rate) and row.item_code:
				row.rate = get_rate(
					row.item_code, self.entry_type, price_list, self.warehouse, row.uom, self.customer
				)

			if flt(row.rate) < 0:
				frappe.throw(_("Row {0}: the Rate can't be below 0.").format(row.idx))
			if self.entry_type == STOCK_RECEIPT and row.item_code and not row.new_item and not flt(row.rate):
				self.check_cost(row)

			if self.entry_type == BILLING and flt(row.rate) <= 0:
				frappe.throw(
					_("Row {0}: enter the Rate for {1} (it has no price in {2}).").format(
						row.idx, frappe.bold(row.item_name), price_list or _("the price list")
					)
				)

			row.amount = flt(row.qty) * flt(row.rate)

	def check_cost(self, row):
		"""ERPNext can't value stock of an item whose cost was never entered; say so plainly."""
		if row.item_code in (self.flags.zero_cost_items or ()) or frappe.db.exists(
			"Stock Ledger Entry",
			{
				"item_code": row.item_code,
				"company": self.company,
				"is_cancelled": 0,
				"valuation_rate": [">", 0],
			},
		):
			return
		frappe.throw(_("Row {0}: enter the Cost of {1}.").format(row.idx, frappe.bold(row.item_name)))

	def validate_taxes(self, settings):
		if self.entry_type != BILLING:
			self.taxes_and_charges = None
			self.rates_include_tax = 0
			return
		self.rates_include_tax = cint(settings.get("rates_include_tax"))
		if not self.taxes_and_charges:
			return
		template = frappe.db.get_value(
			TAX_TEMPLATE, self.taxes_and_charges, ["company", "disabled"], as_dict=True
		)
		if not template:
			frappe.throw(_("Tax template {0} does not exist.").format(frappe.bold(self.taxes_and_charges)))
		if template.company != self.company:
			frappe.throw(
				_("Tax template {0} belongs to {1}, not {2}.").format(
					frappe.bold(self.taxes_and_charges), template.company, frappe.bold(self.company)
				)
			)
		if template.disabled:
			frappe.throw(_("Tax template {0} is disabled.").format(frappe.bold(self.taxes_and_charges)))

	def set_totals(self):
		self.total_qty = sum(flt(row.qty) for row in self.items)
		self.total = sum(flt(row.amount) for row in self.items)

	def validate_whatsapp(self):
		if self.entry_type != BILLING or not self.send_on_whatsapp:
			return
		if not can_send_bills():
			frappe.throw(
				_("No app that sends bills (e.g. WhatsApp) is installed. Untick Send Bill on WhatsApp.")
			)
		if not self.whatsapp_number:
			frappe.throw(_("Enter the customer's WhatsApp Number, or untick Send Bill on WhatsApp."))
		self.whatsapp_number = validate_phone(self.whatsapp_number)

	def validate_payment_mode(self, settings):
		"""A bill may be paid by one Mode of Payment, or left empty (paid later).

		A bill left as a draft Sales Order can't be paid: no mode then, so it isn't
		counted as money received."""
		if self.entry_type != BILLING or not cint(settings.submit_sales_order):
			self.mode_of_payment = None
			return
		if not self.mode_of_payment:
			return
		if payment_mode_account(self.mode_of_payment, self.company):
			return
		if not frappe.db.get_value("Mode of Payment", self.mode_of_payment, "enabled"):
			frappe.throw(_("Mode of Payment {0} is disabled.").format(frappe.bold(self.mode_of_payment)))
		frappe.throw(
			_("Mode of Payment {0} has no account for {1}. Add one in Mode of Payment > Accounts.").format(
				frappe.bold(self.mode_of_payment), frappe.bold(self.company)
			)
		)

	# -----------------------------------------------------------------
	# Submit / cancel
	# -----------------------------------------------------------------

	def on_submit(self):
		# As the system: who may submit a Quick Entry may bill / receive with it.
		# ERPNext also checks the user's own rights on Item, Customer ... deep inside
		# Sales Order and Stock Entry, whatever their ignore_permissions says, and
		# the Quick Entry roles alone don't have those.
		with as_system() as user:
			self.make_documents()
		if user != "Administrator":
			_set_owner(self, user, entry=False)

		if self.entry_type == BILLING and self.send_on_whatsapp:
			self.db_set("whatsapp_status", _("Queued"))
			frappe.enqueue(
				send_bill,
				queue="short",
				enqueue_after_commit=True,
				quick_entry=self.name,
			)

	def make_documents(self):
		settings = get_settings(self.company)
		self.create_new_items(settings)

		if self.entry_type == BILLING:
			self.save_item_prices(settings)
			self.db_set("sales_order", self.make_sales_order(settings))
			if self.mode_of_payment:
				self.db_set("payment_entry", self.make_payment_entry())
		else:
			self.db_set("stock_entry", self.make_stock_entry(settings))

	def before_cancel(self):
		# The created documents are linked from here, not to here: don't ask
		# the user to cancel them separately -- on_cancel does it.
		self.ignore_linked_doctypes = ("Sales Order", "Stock Entry", "Payment Entry", "Message")

	def on_cancel(self):
		with as_system():  # see on_submit
			self.cancel_documents()

	def cancel_documents(self):
		# The payment first: a Sales Order with a live Payment Entry can't be cancelled.
		for doctype, name in (
			("Payment Entry", self.payment_entry),
			("Sales Order", self.sales_order),
			("Stock Entry", self.stock_entry),
		):
			if not name:
				continue
			doc = frappe.get_doc(doctype, name)
			doc.flags.ignore_permissions = True
			if doc.docstatus == 1:
				doc.cancel()
			elif doc.docstatus == 0:
				# A draft left for review: unlink first, or Frappe refuses the delete.
				self.db_set(frappe.scrub(doctype), None)
				frappe.delete_doc(doctype, name, ignore_permissions=True)

	# -----------------------------------------------------------------
	# Items
	# -----------------------------------------------------------------

	def create_new_items(self, settings):
		for row in self.items:
			if row.item_code:
				continue
			item_code, created = find_or_create_item(row, settings, self)
			row.db_set({"item_code": item_code, "new_item": cint(created)})

	def save_item_prices(self, settings):
		price_list = selling_price_list(settings)
		if not (settings.save_item_price and price_list):
			return
		for row in self.items:
			# A customer's own price is not the item's price.
			if frappe.db.exists(
				"Item Price",
				{"item_code": row.item_code, "price_list": price_list, "customer": ["is", "not set"]},
			):
				continue
			if customer_rate(row.item_code, price_list, self.customer, row.uom):
				continue  # billed at this customer's own price
			frappe.get_doc(
				{
					"doctype": "Item Price",
					"item_code": row.item_code,
					"price_list": price_list,
					"uom": row.uom,
					"price_list_rate": row.rate,
				}
			).insert(ignore_permissions=True)

	# -----------------------------------------------------------------
	# Documents
	# -----------------------------------------------------------------

	def make_sales_order(self, settings):
		so = self.build_sales_order(settings)
		so.insert()
		if settings.submit_sales_order:
			so.submit()
		# Taxes are worked out by ERPNext on the Sales Order: keep its totals here.
		self.db_set(sales_order_totals(so))
		return so.name

	def make_payment_entry(self):
		"""The payment of this bill: a Payment Entry (Receive) for the whole Sales
		Order, into the account of the chosen Mode of Payment. Returns its name, or
		None when the Sales Order is left as a draft (a draft can't be paid)."""
		from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry

		so = frappe.get_doc("Sales Order", self.sales_order)
		if so.docstatus != 1:
			return None

		return self._submit_payment(get_payment_entry("Sales Order", so.name))

	def _submit_payment(self, pe):
		account = payment_mode_account(self.mode_of_payment, self.company)
		account_info = frappe.get_cached_value(
			"Account", account, ["account_currency", "account_type"], as_dict=True
		)
		pe.posting_date = self.posting_date
		pe.mode_of_payment = self.mode_of_payment
		pe.paid_to = account
		pe.paid_to_account_currency = account_info.account_currency
		pe.paid_to_account_type = account_info.account_type
		# A bank / card / UPI account asks for a reference: the bill itself.
		pe.reference_no = self.name
		pe.reference_date = self.posting_date
		pe.remarks = _("Quick Entry {0}: {1}").format(self.name, self.mode_of_payment)
		pe.flags.ignore_permissions = True
		pe.insert()
		pe.submit()
		return pe.name

	def build_sales_order(self, settings):
		"""The (unsaved) Sales Order of this bill."""
		so = frappe.new_doc("Sales Order")
		so.company = self.company
		so.customer = self.customer
		so.order_type = "Sales"
		so.transaction_date = self.posting_date
		so.delivery_date = add_days(self.posting_date, cint(settings.delivery_days))
		so.set_warehouse = self.warehouse
		so.selling_price_list = selling_price_list(settings)
		# The operator typed (or accepted) the rate: keep it as is.
		so.ignore_pricing_rule = 1
		for row in self.items:
			so.append(
				"items",
				{
					"item_code": row.item_code,
					"qty": row.qty,
					"uom": row.uom,
					"rate": row.rate,
					"warehouse": self.warehouse,
					"delivery_date": so.delivery_date,
				},
			)
		if self.taxes_and_charges:
			so.taxes_and_charges = self.taxes_and_charges
			taxes = template_taxes(self.taxes_and_charges)
			if self.rates_include_tax:
				mark_inclusive(taxes)
			for tax in taxes:
				so.append("taxes", tax)
		else:
			# No template in Quick Entry Settings: no tax, not ERPNext's default.
			so.flags.dont_auto_add_taxes = True

		so.flags.ignore_permissions = True
		return so

	def make_stock_entry(self, settings):
		se = frappe.new_doc("Stock Entry")
		se.company = self.company
		se.stock_entry_type = material_receipt_type()
		se.purpose = "Material Receipt"
		se.posting_date = self.posting_date
		se.set_posting_time = 1
		se.to_warehouse = self.warehouse
		source = [_("Supplier: {0}").format(self.supplier_name)] if self.supplier else []
		if self.supplier_invoice_no:
			source.append(_("Invoice: {0}").format(self.supplier_invoice_no))
		se.remarks = "\n".join([self.remarks or _("Quick Entry {0}").format(self.name), *source])
		for row in self.items:
			se.append(
				"items",
				{
					"item_code": row.item_code,
					"qty": row.qty,
					"uom": row.uom,
					"t_warehouse": self.warehouse,
					"basic_rate": row.rate,
					"set_basic_rate_manually": 1 if flt(row.rate) else 0,
					# No cost known for a brand-new item: receive it at zero.
					"allow_zero_valuation_rate": 1
					if not flt(row.rate)
					and (row.new_item or row.item_code in (self.flags.zero_cost_items or ()))
					else 0,
					"expense_account": settings.difference_account,
				},
			)

		se.flags.ignore_permissions = True
		se.insert()
		if settings.submit_stock_entry:
			se.submit()
		return se.name


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def check_uom(row, stock_uom):
	"""The unit must be the item's own or one it converts from: with an unknown one
	ERPNext bills / receives in the stock unit without a word."""
	if row.uom == stock_uom:
		return
	parents = [row.item_code, frappe.db.get_value("Item", row.item_code, "variant_of")]
	if frappe.db.exists(
		"UOM Conversion Detail",
		{"parenttype": "Item", "parent": ["in", [p for p in parents if p]], "uom": row.uom},
	):
		return
	from erpnext.stock.doctype.item.item import get_uom_conv_factor

	if flt(get_uom_conv_factor(row.uom, stock_uom)):
		return
	frappe.throw(
		_("Row {0}: {1} has no conversion from {2} to {3}. Add it to the item's UOMs, or use {3}.").format(
			row.idx, frappe.bold(row.item_name or row.item_code), frappe.bold(row.uom), frappe.bold(stock_uom)
		)
	)


def payment_mode_account(mode, company):
	"""The account an enabled Mode of Payment collects into for `company`, or None."""
	if not mode or not frappe.db.get_value("Mode of Payment", mode, "enabled"):
		return None
	return (
		frappe.db.get_value(
			"Mode of Payment Account",
			{"parent": mode, "parenttype": "Mode of Payment", "company": company},
			"default_account",
		)
		or None
	)


def payment_modes(company, first=None):
	"""Enabled Modes of Payment that can take money for `company`, `first` leading."""
	rows = frappe.db.sql(
		"""
		select mop.name from `tabMode of Payment` mop
		inner join `tabMode of Payment Account` mpa
			on mpa.parent = mop.name and mpa.parenttype = 'Mode of Payment'
		where mop.enabled = 1 and mpa.company = %s and ifnull(mpa.default_account, '') != ''
		group by mop.name
		order by mop.name
		""",
		company,
		pluck=True,
	)
	if first in rows:
		rows.remove(first)
		rows.insert(0, first)
	return rows


def settings_link(company):
	return f'<a href="/app/quick-entry-settings/{company}">{_("Quick Entry Settings")}</a>'


def get_settings(company):
	if not company:
		frappe.throw(_("Select a Company."))
	if not frappe.db.exists(SETTINGS, company):
		frappe.throw(
			_("Create {0} for {1} first (default warehouse, item group ...).").format(
				settings_link(company), frappe.bold(company)
			),
			title=_("Quick Entry Not Set Up"),
		)
	return frappe.get_cached_doc(SETTINGS, company)


def selling_price_list(settings):
	return settings.price_list or frappe.db.get_single_value("Selling Settings", "selling_price_list")


@contextmanager
def as_system():
	"""Run as Administrator, then switch back to the session user."""
	user = frappe.session.user
	if user == "Administrator":
		yield user
		return
	frappe.set_user("Administrator")
	try:
		yield user
	finally:
		frappe.set_user(user)


def template_taxes(template):
	"""The tax rows of a Sales Taxes and Charges Template, ready to append."""
	try:
		from erpnext.controllers.accounts_controller import _get_taxes_and_charges as get_taxes
	except ImportError:  # older ERPNext
		from erpnext.controllers.accounts_controller import get_taxes_and_charges as get_taxes
	return get_taxes(TAX_TEMPLATE, template) or []


def mark_inclusive(taxes):
	"""Include the tax rows in the rate (MRP pricing), where ERPNext allows it.

	"Actual" amounts and Valuation charges can't be inclusive, and a row on a
	previous row only when the rows it is worked out from are inclusive too.
	"""
	for tax in taxes:
		charge_type = tax.get("charge_type")
		ok = charge_type != "Actual" and tax.get("category") != "Valuation"
		if ok and charge_type in ("On Previous Row Amount", "On Previous Row Total"):
			row_id = cint(tax.get("row_id"))
			refs = taxes[row_id - 1 : row_id] if charge_type == "On Previous Row Amount" else taxes[:row_id]
			ok = bool(refs) and all(cint(t.get("included_in_print_rate")) for t in refs)
		if ok:
			tax["included_in_print_rate"] = 1
	return taxes


def sales_order_totals(so):
	rounded = 0 if cint(so.get("disable_rounded_total")) else flt(so.get("rounded_total"))
	return {
		"net_total": flt(so.net_total),
		"total_taxes_and_charges": flt(so.total_taxes_and_charges),
		"grand_total": flt(so.grand_total),
		"rounded_total": rounded,
	}


def counter_settings(company):
	"""Quick Entry Settings of a company the session user may work for."""
	if not company:
		frappe.throw(_("Select a Company."))
	up.check("Company", company)
	settings = get_settings(company)
	up.check("Warehouse", settings.warehouse)
	return settings


def bill_print_format(settings):
	fmt = settings.get("counter_print_format")
	if not fmt and frappe.db.exists("Print Format", {"name": RECEIPT_FORMAT, "disabled": 0}):
		fmt = RECEIPT_FORMAT
	return fmt


def material_receipt_type():
	"""The Stock Entry Type for Material Receipt (renamed on some sites)."""
	if frappe.db.exists("Stock Entry Type", "Material Receipt"):
		return "Material Receipt"
	return frappe.db.get_value("Stock Entry Type", {"purpose": "Material Receipt"}, "name")


def get_rate(item_code, entry_type, price_list=None, warehouse=None, uom=None, customer=None):
	"""Selling price for a bill, valuation rate for a receipt (0 when unknown).

	With a customer: that customer's own price (Item Price with Customer set)
	comes first, then the price list's general price."""
	if entry_type == BILLING:
		if not price_list:
			return 0
		if customer:
			rate = _price_list_rate(item_code, price_list, uom, {"customer": customer})
			if rate:
				return rate
		return _price_list_rate(item_code, price_list, uom, {"customer": ["is", "not set"]})

	rate = 0
	if warehouse:
		rate = frappe.db.get_value("Bin", {"item_code": item_code, "warehouse": warehouse}, "valuation_rate")
	return flt(rate) or flt(frappe.db.get_value("Item", item_code, "valuation_rate"))


def customer_rate(item_code, price_list, customer, uom=None):
	"""The customer's own price of an item (0 when it has none)."""
	if not (customer and price_list):
		return 0
	return _price_list_rate(item_code, price_list, uom, {"customer": customer})


def _price_list_rate(item_code, price_list, uom, extra):
	"""The newest valid Item Price of an item in a price list (0 when none)."""
	rows = frappe.get_all(
		"Item Price",
		filters={"item_code": item_code, "price_list": price_list, "supplier": ["is", "not set"], **extra},
		fields=["price_list_rate", "uom", "valid_from", "valid_upto"],
		order_by="valid_from desc",
	)
	today = getdate()
	for r in rows:
		if r.valid_from and getdate(r.valid_from) > today:
			continue
		if r.valid_upto and getdate(r.valid_upto) < today:
			continue
		if not uom or not r.uom or r.uom == uom:
			return flt(r.price_list_rate)
	return 0


# An item's general price on %(today)s (the site's day, not the database server's) in
# %(price_list)s, as get_rate finds it for a bill.
PRICE_SQL = """(
	select ip.price_list_rate from `tabItem Price` ip
	where ip.item_code = i.name and ip.price_list = %(price_list)s
		and coalesce(ip.customer, '') = '' and coalesce(ip.supplier, '') = ''
		and coalesce(ip.uom, i.stock_uom) in ('', i.stock_uom)
		and (ip.valid_from is null or ip.valid_from <= %(today)s)
		and (ip.valid_upto is null or ip.valid_upto >= %(today)s)
	order by ip.valid_from desc limit 1
)"""


def default_item_group():
	"""Stock Settings' default Item Group, when it is a leaf group."""
	group = frappe.db.get_single_value("Stock Settings", "item_group")
	if group and not frappe.db.get_value("Item Group", group, "is_group"):
		return group
	return None


def find_existing_item(item_name, company=None):
	"""An enabled Item whose name or code is exactly `item_name` -- the company's
	own items when a company is given (master data is per company)."""
	return find_item_by_name(item_name, company)


def find_or_create_item(row, settings, qe):
	"""Item for a row typed by name: an existing item of that name, else a new one."""
	name = row.item_name
	existing = find_existing_item(name, qe.company)
	if existing:
		return existing, False

	item = frappe.new_doc("Item")
	if frappe.db.get_single_value("Stock Settings", "item_naming_by") != "Naming Series":
		if frappe.db.exists("Item", name) and belongs_to("Item", name, qe.company):
			frappe.throw(
				_(
					"Row {0}: an item with code {1} exists but is disabled. Enable it or use another name."
				).format(row.idx, frappe.bold(name))
			)
		# Another company's item of this name: this company gets its own.
		item.item_code = free_name("Item", name, qe.company)
	item.item_name = name
	item.item_group = row.item_group or default_item_group()
	item.stock_uom = row.uom or settings.stock_uom
	item.is_stock_item = cint(settings.is_stock_item)
	item.is_sales_item = 1
	item.include_item_in_manufacturing = 0
	if qe.entry_type == STOCK_RECEIPT and flt(row.rate):
		item.valuation_rate = flt(row.rate)
	item.append(
		"item_defaults",
		{
			"company": qe.company,
			"default_warehouse": settings.warehouse,
			"default_price_list": selling_price_list(settings),
		},
	)
	set_company_field(item, qe.company)
	hsn = (row.get("gst_hsn_code") or "").strip()
	if hsn and item.meta.has_field("gst_hsn_code"):
		item.gst_hsn_code = hsn  # optional unless GST Settings validates HSN
	if row.get("item_tax_template"):
		# Item-level tax (GST 5% / 18% ...): sets this item's rate on every bill.
		item.append("taxes", {"item_tax_template": row.item_tax_template})
	item.flags.ignore_permissions = True
	item.insert()
	return item.name, True


def validate_item_tax_template(template, company, idx=None):
	"""An Item Tax Template for a new item: it must exist, be enabled and be the company's."""
	if not template:
		return
	prefix = _("Row {0}: ").format(idx) if idx else ""
	fields = ["company"]
	if frappe.get_meta(ITEM_TAX_TEMPLATE).has_field("disabled"):
		fields.append("disabled")
	values = frappe.db.get_value(ITEM_TAX_TEMPLATE, template, fields, as_dict=True)
	if not values:
		frappe.throw(prefix + _("Item Tax Template {0} does not exist.").format(frappe.bold(template)))
	if values.company and values.company != company:
		frappe.throw(
			prefix
			+ _("Item Tax Template {0} belongs to {1}, not {2}.").format(
				frappe.bold(template), values.company, frappe.bold(company)
			)
		)
	if cint(values.get("disabled")):
		frappe.throw(prefix + _("Item Tax Template {0} is disabled.").format(frappe.bold(template)))


def set_company_field(doc, company):
	"""Sites that split Items / Customers / Item Groups per company with a
	Company field (and User Permissions on Company): new records go to the
	counter's company, so its users keep seeing them."""
	df = doc.meta.get_field("company")
	if df and df.fieldtype == "Link" and df.options == "Company" and not doc.get("company"):
		doc.company = company


def get_customer_whatsapp(customer):
	if not customer:
		return None
	meta = frappe.get_meta("Customer")
	fields = [f for f in ("whatsapp_number", "mobile_no") if meta.has_field(f)]
	if not fields:
		return None
	values = frappe.db.get_value("Customer", customer, fields, as_dict=True) or {}
	return next((values.get(f) for f in fields if values.get(f)), None)


# ---------------------------------------------------------------------------
# WhatsApp
# ---------------------------------------------------------------------------


def send_bill(quick_entry):
	"""Send the bill to the customer (background job).

	The sending itself is done by the apps registered under the
	`quick_billing_bill_senders` hook (see quick_billing/integrations.py),
	e.g. the WhatsApp app. They run as the system: the bill PDF needs Sales
	Order print access, which a Quick Counter Only user doesn't have. The send
	itself was authorised when the entry was submitted.
	"""
	frappe.set_user("Administrator")
	senders = bill_senders()
	if not senders:
		frappe.db.set_value(
			"Quick Entry", quick_entry, "whatsapp_status", _("Not sent: no sending app installed")
		)
		frappe.db.commit()
		return
	for method in senders:
		try:
			frappe.get_attr(method)(quick_entry)
		except Exception as exc:
			frappe.db.rollback()
			frappe.log_error(
				title=f"Quick Entry {quick_entry}: sending the bill failed", message=frappe.get_traceback()
			)
			frappe.db.set_value(
				"Quick Entry",
				quick_entry,
				"whatsapp_status",
				_("Failed: {0}").format(frappe.utils.strip_html(str(exc)))[:140],
			)
		frappe.db.commit()
	frappe.get_doc("Quick Entry", quick_entry).notify_update()


# Old name: jobs queued before the update still find it.
send_bill_on_whatsapp = send_bill


# ---------------------------------------------------------------------------
# Form API
# ---------------------------------------------------------------------------


COUNTER_ROLE = "Quick Counter User"
COUNTER_ROLES = ("Quick Counter User", "Quick Counter Manager")


def _has_counter_role():
	return bool(set(frappe.get_roles()).intersection(COUNTER_ROLES))


def _is_manager():
	from quick_billing.quick_entry.setup import is_counter_manager

	return is_counter_manager() or frappe.has_permission("Quick Entry", "read")


def _sees_all():
	"""Company-wide lists and reports: Quick Entry readers and counter managers."""
	return _is_manager()


def _check_manager():
	if not _is_manager():
		frappe.throw(_("Only a Quick Counter Manager can do this."), frappe.PermissionError)


def _check_access(ptype="create"):
	if not (frappe.has_permission("Quick Entry", ptype) or _has_counter_role()):
		frappe.throw(_("You are not permitted to use Quick Entry."), frappe.PermissionError)


def _check_customer(customer, company=None):
	"""User Permissions on the customer; the company's walk-in customer is always fine."""
	if not customer:
		return
	if company and customer == frappe.db.get_value(SETTINGS, company, "default_customer"):
		return
	up.check("Customer", customer)
	if company:
		check_company("Customer", customer, company)


@frappe.whitelist()
def get_defaults(company):
	"""Defaults for a new Quick Entry of `company`."""
	_check_access()
	up.check("Company", company)
	if not frappe.db.exists(SETTINGS, company):
		return {"configured": 0}
	settings = frappe.get_cached_doc(SETTINGS, company)
	up.check("Warehouse", settings.warehouse)
	return {
		"configured": 1,
		"warehouse": settings.warehouse,
		"customer": settings.default_customer,
		# "Send Bill on WhatsApp" is only offered when an app that sends bills
		# is installed (see quick_billing/integrations.py).
		"can_send_bill": cint(can_send_bills()),
		"send_on_whatsapp": cint(settings.get("send_on_whatsapp")) if can_send_bills() else 0,
		"price_list": selling_price_list(settings),
		"currency": frappe.get_cached_value("Company", company, "default_currency"),
		"item_group": default_item_group(),
		"stock_uom": settings.stock_uom,
		"taxes_and_charges": settings.taxes_and_charges,
		"rates_include_tax": cint(settings.get("rates_include_tax")),
		# Item-level tax for new items (the bill's template is fixed in the settings).
		"item_tax_template": settings.get("item_tax_template"),
		"auto_print": cint(settings.get("auto_print")),
		# Modes of Payment the counter offers (those with an account for the company).
		# A draft Sales Order can't take a payment: no modes then.
		"payment_modes": payment_modes(company, settings.get("default_mode_of_payment"))
		if cint(settings.submit_sales_order)
		else [],
		"default_mode_of_payment": settings.get("default_mode_of_payment")
		if cint(settings.submit_sales_order)
		and payment_mode_account(settings.get("default_mode_of_payment"), company)
		else None,
		**receipt_printer.print_defaults(settings),
		# GST sites (India Compliance): show the HSN/SAC field on new items.
		"hsn_field": cint(frappe.get_meta("Item").has_field("gst_hsn_code")),
		# Mandatory only when GST Settings > "Validate HSN/SAC Code" is on.
		"hsn_required": hsn_required(),
	}


def hsn_required():
	"""Whether India Compliance enforces HSN/SAC (GST Settings > Validate HSN/SAC Code)."""
	if not frappe.db.exists("DocType", "GST Settings"):
		return 0
	return cint(frappe.db.get_single_value("GST Settings", "validate_hsn_code"))


@frappe.whitelist()
def get_counter_companies():
	"""Companies this user can run the counter for, and the one to start with."""
	_check_access()
	companies = counter_companies()
	default = frappe.defaults.get_user_default("Company")
	return {
		"companies": companies,
		"default": default if default in companies else (companies[0] if companies else None),
	}


@frappe.whitelist()
def get_item_details(item_code, company, entry_type, warehouse=None, uom=None, customer=None):
	_check_access()
	up.check("Company", company)
	up.check("Item", item_code)
	check_company("Item", item_code, company)
	item = frappe.db.get_value("Item", item_code, ["item_name", "stock_uom"], as_dict=True)
	if not item:
		return {}
	price_list = None
	if frappe.db.exists(SETTINGS, company):
		price_list = selling_price_list(frappe.get_cached_doc(SETTINGS, company))
	uom = uom or item.stock_uom
	return {
		"item_name": item.item_name,
		"uom": uom,
		"rate": get_rate(item_code, entry_type, price_list, warehouse, uom, customer),
		"customer_rate": 1 if customer_rate(item_code, price_list, customer, uom) else 0,
		**stock_of(item_code, warehouse),
	}


def stock_of(item_code, warehouse):
	"""Stock of one item in a warehouse, for the counter."""
	row = (
		frappe.db.get_value(
			"Bin",
			{"item_code": item_code, "warehouse": warehouse},
			["actual_qty", "reserved_qty"],
			as_dict=True,
		)
		if warehouse
		else None
	) or {}
	actual = flt(row.get("actual_qty"))
	reserved = flt(row.get("reserved_qty"))
	is_stock = cint(frappe.db.get_value("Item", item_code, "is_stock_item"))
	return {
		"is_stock_item": is_stock,
		"actual_qty": actual,
		"reserved_qty": reserved,
		# Sales Orders reserve stock until delivered: that part isn't free to sell.
		"available_qty": actual - reserved,
	}


@frappe.whitelist()
def get_customer_details(customer, company=None):
	_check_access()
	_check_customer(customer, company)
	# The walk-in customer's number is not the buyer's: let the operator type it.
	default = frappe.db.get_value(SETTINGS, company, "default_customer") if company else None
	return {
		"customer_name": frappe.db.get_value("Customer", customer, "customer_name"),
		"whatsapp_number": None if customer == default else get_customer_whatsapp(customer),
	}


@frappe.whitelist()
def search_items(doctype, txt, searchfield, start, page_len, filters):
	"""Item search for the grid that works with only the Quick Entry User role."""
	_check_access()
	filters = frappe.parse_json(filters) if isinstance(filters, str) else (filters or {})
	flag = "is_stock_item" if filters.get("entry_type") == STOCK_RECEIPT else "is_sales_item"
	company = filters.get("company")
	if not company:
		return []
	up.check("Company", company)
	allowed = company_items(company) + up.conditions("Item", "i")
	where = f"i.disabled = 0 and i.has_variants = 0 and i.{flag} = 1 {allowed}"
	if txt:
		# A scanned barcode finds its item directly.
		by_barcode = frappe.db.get_value("Item Barcode", {"barcode": txt}, "parent")
		if by_barcode:
			rows = frappe.db.sql(
				f"select i.name, i.item_name from `tabItem` i where i.name = %(name)s and {where}",
				{"name": by_barcode},
			)
			if rows:
				return with_stock(rows, filters.get("warehouse"))
	rows = frappe.db.sql(
		f"""
		select i.name, i.item_name from `tabItem` i
		where {where}
			and (i.name like %(txt)s or i.item_name like %(txt)s or i.item_code like %(txt)s)
		order by i.item_name asc
		limit %(page_len)s offset %(start)s
		""",
		{"txt": f"%{txt or ''}%", "start": cint(start), "page_len": cint(page_len) or 20},
	)
	return with_stock(rows, filters.get("warehouse"))


def with_stock(rows, warehouse):
	"""Add "12 in stock" to search results (shown under the item in the dropdown)."""
	if not (warehouse and rows):
		return rows
	codes = [r[0] for r in rows]
	bins = {
		b.item_code: flt(b.actual_qty) - flt(b.reserved_qty)
		for b in frappe.get_all(
			"Bin",
			filters={"warehouse": warehouse, "item_code": ["in", codes]},
			fields=["item_code", "actual_qty", "reserved_qty"],
		)
	}
	stock_items = set(frappe.get_all("Item", {"name": ["in", codes], "is_stock_item": 1}, pluck="name"))
	out = []
	for code, name in ((r[0], r[1]) for r in rows):
		if code in stock_items:
			out.append([code, name, _("{0} in stock").format(f"{bins.get(code, 0):g}")])
		else:
			out.append([code, name])
	return out


@frappe.whitelist()
def resend_whatsapp(name):
	"""Send the bill again (button on a submitted Quick Entry)."""
	qe = frappe.get_doc("Quick Entry", name)
	qe.check_permission("submit")
	if not can_send_bills():
		frappe.throw(_("No app that sends bills (e.g. WhatsApp) is installed."))
	if qe.docstatus != 1 or qe.entry_type != BILLING or not qe.sales_order:
		frappe.throw(_("Only a submitted bill can be sent."))
	if not qe.whatsapp_number:
		frappe.throw(_("This bill has no WhatsApp Number."))
	qe.db_set("whatsapp_status", _("Queued"))
	frappe.enqueue(send_bill, queue="short", enqueue_after_commit=True, quick_entry=name)
	return True


# ---------------------------------------------------------------------------
# Quick Entry Counter page
# ---------------------------------------------------------------------------


def _number(value):
	value = flt(value)
	if not math.isfinite(value):
		frappe.throw(_("Enter a valid number."))
	return value


def made_before(request_id):
	"""The entry an earlier copy of this request made, or None.

	The counter page and the mobile app give every bill / receipt an id and send the
	same one again when no answer came: that must not make a second one."""
	if not request_id:
		return None
	if not REQUEST_ID.match(str(request_id)):
		frappe.throw(_("The request id is invalid."))
	row = frappe.db.get_value(
		"Quick Entry", {"client_request_id": request_id}, ["name", "owner"], as_dict=True
	)
	if not row:
		return None
	if row.owner != frappe.session.user:
		frappe.throw(_("The request id is already used."), frappe.PermissionError)
	return {**entry_summary(frappe.get_doc("Quick Entry", row.name)), "already_made": 1}


def _once(request_id, make):
	"""make(), at most once per request id."""
	done = made_before(request_id)
	if done:
		return done
	try:
		return make()
	except (frappe.UniqueValidationError, frappe.DuplicateEntryError):
		if not request_id:
			raise
		# The same request twice at the same moment: the other one won.
		frappe.db.rollback()
		done = made_before(request_id)
		if done:
			return done
		raise


def _entry_doc(data):
	"""An unsaved Quick Entry from the counter's data."""
	doc = frappe.get_doc(
		{
			"doctype": "Quick Entry",
			"entry_type": data.get("entry_type") or BILLING,
			"company": data.get("company"),
			"posting_date": data.get("posting_date") or frappe.utils.nowdate(),
			"customer": data.get("customer"),
			"whatsapp_number": data.get("whatsapp_number"),
			"send_on_whatsapp": cint(data.get("send_on_whatsapp")),
			"mode_of_payment": data.get("mode_of_payment") or None,
			"remarks": data.get("remarks"),
			"supplier": data.get("supplier") or None,
			"supplier_invoice_no": data.get("supplier_invoice_no") or None,
			# Mobile app: a request sent twice makes one entry (api/mobile.py).
			"client_request_id": data.get("client_request_id") or None,
			"items": [
				{
					"item_code": row.get("item_code"),
					"item_name": row.get("item_name"),
					"uom": row.get("uom"),
					"item_group": row.get("item_group"),
					"gst_hsn_code": row.get("gst_hsn_code"),
					"item_tax_template": row.get("item_tax_template"),
					"qty": _number(row.get("qty")),
					"rate": _number(row.get("rate")),
				}
				for row in data.get("items") or []
			],
		}
	)
	# The bill's tax template is never taken from the counter: it comes from
	# Quick Entry Settings (set_default_taxes).
	doc.set_default_taxes()
	return doc


def _check_entry(doc):
	"""The session user's User Permissions on everything the entry uses."""
	up.check("Company", doc.company)
	settings = get_settings(doc.company)
	up.check("Warehouse", doc.warehouse or settings.warehouse)
	if doc.entry_type == BILLING:
		_check_customer(doc.customer, doc.company)
		if doc.taxes_and_charges:
			up.check(TAX_TEMPLATE, doc.taxes_and_charges)
	elif doc.supplier:
		up.check("Supplier", doc.supplier)
	# A typed name of an existing item becomes that item (validate_items).
	codes = {
		row.item_code or find_existing_item((row.item_name or "").strip(), doc.company) for row in doc.items
	}
	codes.discard(None)
	denied = codes - up.permitted("Item", codes)
	if denied:
		frappe.throw(
			_("You are not permitted to use Item {0}.").format(
				", ".join(frappe.bold(c) for c in sorted(denied))
			),
			frappe.PermissionError,
		)
	for row in doc.items:
		if not row.item_code and row.item_group:
			up.check("Item Group", row.item_group)
			check_company("Item Group", row.item_group, doc.company)
		if not row.item_code and row.get("item_tax_template"):
			up.check(ITEM_TAX_TEMPLATE, row.item_tax_template)


@frappe.whitelist()
def make_entry(data):
	"""Create and submit a Quick Entry from the counter page in one call."""
	data = frappe._dict(frappe.parse_json(data))
	return _once(data.client_request_id, lambda: _make_entry(data))


def _make_entry(data):
	direct = frappe.has_permission("Quick Entry", "create") and frappe.has_permission("Quick Entry", "submit")
	if not (direct or _has_counter_role()):
		frappe.throw(_("You are not permitted to use Quick Counter."), frappe.PermissionError)
	if not direct:
		# Quick Counter User: the page is the only way in, so it creates as the system.
		company = data.get("company")
		if company not in counter_companies():
			frappe.throw(_("Quick Counter is not set up for {0}.").format(company), frappe.PermissionError)
		if (data.get("entry_type") or BILLING) == BILLING:
			data["posting_date"] = None  # the till bills today, never another day
	doc = _entry_doc(data)
	_check_entry(doc)
	if direct:
		doc.insert()
		doc.submit()
		return entry_summary(doc)

	# ERPNext checks the session user's own permissions deep inside Sales
	# Order / Stock Entry validation (Item read, Customer read ...), which a
	# Quick Counter User doesn't have. Create everything as the system, then
	# record the counter user as the owner so the audit trail is right.
	with as_system() as user:
		doc.insert(ignore_permissions=True)
		doc.submit()
	_set_owner(doc, user)
	return entry_summary(doc)


@frappe.whitelist()
def preview_bill(data):
	"""Taxes and totals of the bill on the counter, as the Sales Order will have them.

	ERPNext (and India Compliance for GST) work them out on a Sales Order
	that is validated but never saved.
	"""
	_check_access()
	data = frappe._dict(frappe.parse_json(data))
	data.entry_type = BILLING
	data.send_on_whatsapp = 0
	data["items"] = [r for r in data.get("items") or [] if r.get("item_code") and flt(r.get("qty")) > 0]
	empty = {"net_total": 0, "total_taxes_and_charges": 0, "grand_total": 0, "rounded_total": 0, "taxes": []}
	if not data["items"]:
		return empty

	doc = _entry_doc(data)
	_check_entry(doc)
	settings = get_settings(doc.company)
	try:
		with as_system():
			doc.validate()
			so = doc.build_sales_order(settings)
			# What Document.save() runs before the database write -- ERPNext
			# fills item details (Item Tax Template ...) only while saving.
			so._action = "save"
			so.run_method("before_validate")
			so.run_method("validate")
	except frappe.ValidationError as exc:
		return {**empty, "error": frappe.utils.strip_html(str(exc)) or _("Could not work out the taxes.")}
	except Exception:
		frappe.log_error(title="Quick Counter: bill preview failed", message=frappe.get_traceback())
		return {**empty, "error": _("Could not work out the taxes; they are added when the bill is saved.")}
	finally:
		# Nothing to show from a preview: validation messages come with the Submit.
		frappe.local.message_log = []

	return {
		**sales_order_totals(so),
		"total": flt(so.total),
		"currency": so.currency,
		"taxes_and_charges": doc.taxes_and_charges,
		"rates_include_tax": cint(doc.rates_include_tax),
		"taxes": _tax_rows(so.get("taxes")),
		"items": {
			row.item_code: {
				"item_tax_template": row.get("item_tax_template"),
				"net_amount": flt(row.net_amount),
			}
			for row in so.items
		},
	}


def _tax_rows(taxes):
	return [
		{
			"description": t.description or t.account_head,
			"rate": flt(t.rate),
			"tax_amount": flt(t.get("tax_amount_after_discount_amount") or t.tax_amount),
			"included": cint(t.included_in_print_rate),
		}
		for t in taxes or []
		if flt(t.get("tax_amount_after_discount_amount") or t.tax_amount)
	]


def _set_owner(doc, user, entry=True):
	"""Make `user` the owner of everything the Quick Entry created, and of the entry itself."""
	records = [
		("Quick Entry", doc.name if entry else None),
		("Sales Order", doc.sales_order),
		("Stock Entry", doc.stock_entry),
		("Payment Entry", doc.payment_entry),
	]
	records += [("Item", row.item_code) for row in doc.items if row.new_item]
	for doctype, name in records:
		if name:
			frappe.db.set_value(doctype, name, {"owner": user, "modified_by": user}, update_modified=False)


def entry_summary(doc):
	doc.reload()  # totals were set on the database by on_submit
	return {
		"name": doc.name,
		"entry_type": doc.entry_type,
		"customer_name": doc.customer_name,
		"total": doc.total,
		"total_qty": doc.total_qty,
		"net_total": doc.net_total,
		"total_taxes_and_charges": doc.total_taxes_and_charges,
		"grand_total": doc.grand_total,
		"rounded_total": doc.rounded_total,
		"currency": doc.currency,
		"sales_order": doc.sales_order,
		"stock_entry": doc.stock_entry,
		"mode_of_payment": doc.mode_of_payment,
		"payment_entry": doc.payment_entry,
		"amended_from": doc.amended_from,
		"whatsapp_status": doc.whatsapp_status,
		"auto_print": cint(frappe.db.get_value(SETTINGS, doc.company, "auto_print")),
	}


@frappe.whitelist()
def recent_entries(company=None, limit=8):
	_check_access("read")
	limit = min(cint(limit) or 8, 50)
	fields = [
		"name",
		"entry_type",
		"customer_name",
		"total",
		"total_qty",
		"grand_total",
		"rounded_total",
		"currency",
		"sales_order",
		"stock_entry",
		"whatsapp_status",
		"creation",
		"supplier_name",
		"mode_of_payment",
	]
	if company:
		up.check("Company", company)
	if frappe.has_permission("Quick Entry", "read"):
		# Desk users: Frappe applies their permissions itself.
		filters = {"docstatus": 1}
		if company:
			filters["company"] = company
		return frappe.get_list(
			"Quick Entry", filters=filters, fields=fields, order_by="creation desc", limit_page_length=limit
		)

	# Quick Counter User has no list access: their own entries (managers: all),
	# within their User Permissions.
	params = {"company": company, "owner": frappe.session.user, "limit": limit}
	where = "qe.docstatus = 1"
	if company:
		where += " and qe.company = %(company)s"
	if not _sees_all():
		where += " and qe.owner = %(owner)s"
	where += up.conditions("Quick Entry", "qe")
	return frappe.db.sql(
		f"""
		select {", ".join(f"qe.`{f}`" for f in fields)} from `tabQuick Entry` qe
		where {where}
		order by qe.creation desc
		limit %(limit)s
		""",
		params,
		as_dict=True,
	)


def counter_companies():
	"""Companies the counter can work for: those with Quick Entry Settings that
	the user's User Permissions allow."""
	names = frappe.get_all(SETTINGS, pluck="name", order_by="name asc")
	allowed = up.permitted("Company", names)
	return [n for n in names if n in allowed]


def _filter_company(filters):
	"""The company a counter search is for (master data is per company)."""
	filters = frappe.parse_json(filters) if isinstance(filters, str) else (filters or {})
	company = filters.get("company")
	if not company:
		frappe.throw(_("Select a Company."))
	up.check("Company", company)
	return company


def _search(doctype, txt, start, page_len, filters, fields=("name",), search_fields=("name",), company=None):
	"""Link search as the system, within the user's User Permissions (and, with
	`company`, only that company's records -- see company_masters)."""
	params = {"txt": f"%{txt or ''}%", "start": cint(start), "page_len": cint(page_len) or 20}
	where = []
	for i, (fieldname, value) in enumerate(filters.items()):
		params[f"f{i}"] = value
		where.append(f"`{fieldname}` = %(f{i})s")
	where.append("(" + " or ".join(f"`{f}` like %(txt)s" for f in search_fields) + ")")
	return frappe.db.sql(
		f"""
		select {", ".join(f"`{f}`" for f in fields)} from `tab{doctype}`
		where {" and ".join(where)} {up.conditions(doctype)}
			{company_condition(doctype, company, f"`tab{doctype}`") if company else ""}
		order by `name` asc
		limit %(page_len)s offset %(start)s
		""",
		params,
	)


@frappe.whitelist()
def search_customers(doctype, txt, searchfield, start, page_len, filters):
	"""Customer search that works with only the Quick Counter User role (the company's customers)."""
	_check_access()
	return _search(
		"Customer",
		txt,
		start,
		page_len,
		{"disabled": 0},
		fields=("name", "customer_name"),
		search_fields=("name", "customer_name", "mobile_no"),
		company=_filter_company(filters),
	)


@frappe.whitelist()
def search_suppliers(doctype, txt, searchfield, start, page_len, filters):
	"""The company's suppliers, for a Stock Receipt."""
	_check_access()
	return _search(
		"Supplier",
		txt,
		start,
		page_len,
		{"disabled": 0},
		fields=("name", "supplier_name"),
		search_fields=("name", "supplier_name"),
		company=_filter_company(filters),
	)


@frappe.whitelist()
def search_item_groups(doctype, txt, searchfield, start, page_len, filters):
	_check_access()
	return _search("Item Group", txt, start, page_len, {"is_group": 0}, company=_filter_company(filters))


@frappe.whitelist()
def search_uoms(doctype, txt, searchfield, start, page_len, filters):
	_check_access()
	return _search("UOM", txt, start, page_len, {"enabled": 1})


@frappe.whitelist()
def search_item_tax_templates(doctype, txt, searchfield, start, page_len, filters):
	"""The company's Item Tax Templates (GST 5%, GST 18% ...), for new items."""
	_check_access()
	filters = frappe.parse_json(filters) if isinstance(filters, str) else (filters or {})
	company = filters.get("company")
	if not company:
		return []
	up.check("Company", company)
	where = {"company": company}
	if frappe.get_meta(ITEM_TAX_TEMPLATE).has_field("disabled"):
		where["disabled"] = 0
	return _search(
		ITEM_TAX_TEMPLATE,
		txt,
		start,
		page_len,
		where,
		fields=("name", "title"),
		search_fields=("name", "title"),
	)


@frappe.whitelist()
def search_hsn_codes(doctype, txt, searchfield, start, page_len, filters):
	"""GST HSN Codes (India Compliance), for new items."""
	_check_access()
	if not frappe.db.exists("DocType", "GST HSN Code"):
		return []
	return _search(
		"GST HSN Code",
		txt,
		start,
		page_len,
		{},
		fields=("name", "description"),
		search_fields=("name", "description"),
	)


@frappe.whitelist()
def search_companies(doctype, txt, searchfield, start, page_len, filters):
	_check_access()
	names = counter_companies()
	txt = (txt or "").lower()
	return [[n] for n in names if txt in n.lower()][cint(start) : cint(start) + (cint(page_len) or 20)]


@frappe.whitelist()
def get_stock_list(company, txt=None, in_stock_only=0, start=0, page_len=30):
	"""Stock of the counter's warehouse: one row per stock item, with its selling rate."""
	_check_access()
	settings = counter_settings(company)
	start, page_len = cint(start), min(cint(page_len) or 30, 100)
	params = {
		"warehouse": settings.warehouse,
		"price_list": selling_price_list(settings) or "",
		"today": frappe.utils.nowdate(),
		"txt": f"%{(txt or '').strip()}%",
		"start": start,
		"page_len": page_len + 1,  # one extra row says whether there is more
	}
	in_stock = (
		"and coalesce(b.actual_qty, 0) - coalesce(b.reserved_qty, 0) > 0" if cint(in_stock_only) else ""
	)
	rows = frappe.db.sql(
		f"""
		select
			i.name as item_code, i.item_name, i.stock_uom,
			coalesce(b.actual_qty, 0) as actual_qty,
			coalesce(b.reserved_qty, 0) as reserved_qty,
			coalesce(b.actual_qty, 0) - coalesce(b.reserved_qty, 0) as available_qty,
			i.image, coalesce(nullif(b.valuation_rate, 0), i.valuation_rate, 0) as cost,
			{PRICE_SQL} as rate
		from `tabItem` i
		left join `tabBin` b on b.item_code = i.name and b.warehouse = %(warehouse)s
		where i.disabled = 0 and i.is_stock_item = 1 and i.has_variants = 0
			and (i.name like %(txt)s or i.item_name like %(txt)s)
			{in_stock}
			{company_items(company)}
			{up.conditions("Item", "i")}
		order by i.item_name asc
		limit %(page_len)s offset %(start)s
		""",
		params,
		as_dict=True,
	)
	more = len(rows) > page_len
	return {
		"warehouse": settings.warehouse,
		"low_stock_qty": flt(settings.get("low_stock_qty")),
		"rows": rows[:page_len],
		"more": more,
	}


@frappe.whitelist()
def create_item(data):
	"""New item from the counter's Stock tab, optionally with opening stock.

	data: company, item_name, item_group, uom, rate (selling), barcode,
	gst_hsn_code, item_tax_template (item-level tax), opening_qty,
	cost (valuation of the opening stock)
	"""
	_check_access()
	data = frappe._dict(frappe.parse_json(data))
	settings = counter_settings(data.company)
	name = (data.item_name or "").strip()
	if not name:
		frappe.throw(_("Enter the Item Name."))
	if min(_number(data.rate), _number(data.cost), _number(data.opening_qty)) < 0:
		frappe.throw(_("Rate, cost and quantity can't be below 0."))
	if _number(data.opening_qty) and not flt(data.cost):
		frappe.throw(_("Enter the Cost Rate of the opening stock."))
	if find_existing_item(name, data.company):
		frappe.throw(_("Item {0} already exists.").format(frappe.bold(name)))
	barcode = (data.barcode or "").strip()
	if barcode and frappe.db.exists("Item Barcode", {"barcode": barcode}):
		frappe.throw(_("Barcode {0} is already used by another item.").format(frappe.bold(barcode)))

	row = frappe._dict(
		idx=1,
		item_name=name,
		item_group=data.item_group or default_item_group(),
		uom=data.uom or settings.stock_uom,
		rate=flt(data.cost),
		gst_hsn_code=data.gst_hsn_code,
		item_tax_template=data.item_tax_template or None,
	)
	if not row.item_group:
		frappe.throw(_("Select the Item Group."))
	if frappe.db.get_value("Item Group", row.item_group, "is_group"):
		frappe.throw(_("{0} is a group. Choose an Item Group under it.").format(frappe.bold(row.item_group)))
	up.check("Item Group", row.item_group)
	check_company("Item Group", row.item_group, data.company)
	if row.item_tax_template:
		validate_item_tax_template(row.item_tax_template, data.company)
		up.check(ITEM_TAX_TEMPLATE, row.item_tax_template)
	qe = frappe._dict(company=data.company, entry_type=STOCK_RECEIPT)

	user = frappe.session.user
	elevate = not frappe.has_permission("Item", "create")
	try:
		if elevate:
			frappe.set_user("Administrator")
		item_code, _created = find_or_create_item(row, settings, qe)
		if barcode:
			item = frappe.get_doc("Item", item_code)
			item.append("barcodes", {"barcode": barcode})
			item.flags.ignore_permissions = True
			item.save()
		price_list = selling_price_list(settings)
		if flt(data.rate) and price_list:
			frappe.get_doc(
				{
					"doctype": "Item Price",
					"item_code": item_code,
					"price_list": price_list,
					"uom": row.uom,
					"price_list_rate": flt(data.rate),
				}
			).insert(ignore_permissions=True)
	finally:
		frappe.set_user(user)
	if elevate:
		frappe.db.set_value("Item", item_code, {"owner": user, "modified_by": user}, update_modified=False)

	receipt = None
	if flt(data.opening_qty) > 0:
		receipt = make_entry(
			{
				"entry_type": STOCK_RECEIPT,
				"company": data.company,
				"remarks": _("Opening stock for {0}").format(name),
				"items": [{"item_code": item_code, "qty": flt(data.opening_qty), "rate": flt(data.cost)}],
			}
		)
	return {"item_code": item_code, "item_name": name, "receipt": receipt}


def _counter_item(company, item_code):
	"""An item of `company` the session user may edit from the counter."""
	_check_access()
	up.check("Company", company)
	counter_settings(company)
	if not item_code or not frappe.db.exists("Item", item_code):
		frappe.throw(_("Item {0} does not exist.").format(frappe.bold(item_code or "")))
	up.check("Item", item_code)
	check_company("Item", item_code, company)
	return frappe.get_doc("Item", item_code)


def _general_price(item_code, price_list):
	"""The price the counter shows for the item (PRICE_SQL): the general one, of its
	stock unit, valid today."""
	if not price_list:
		return None
	rows = frappe.db.sql(
		"""select name, price_list_rate from `tabItem Price`
		where item_code = %(item)s and price_list = %(price_list)s
			and coalesce(customer, '') = '' and coalesce(supplier, '') = ''
			and coalesce(uom, '') in ('', %(uom)s)
			and (valid_from is null or valid_from <= %(today)s)
			and (valid_upto is null or valid_upto >= %(today)s)
		order by valid_from desc limit 1""",
		{
			"item": item_code,
			"price_list": price_list,
			"uom": frappe.db.get_value("Item", item_code, "stock_uom"),
			"today": frappe.utils.nowdate(),
		},
		as_dict=True,
	)
	return rows[0] if rows else None


def _company_tax_row(item, company):
	"""The item's first tax row of this company. An item can have more: other
	companies', or one per Tax Category (In-state / Out-state)."""
	for row in item.get("taxes") or []:
		owner = frappe.db.get_value(ITEM_TAX_TEMPLATE, row.item_tax_template, "company")
		if not owner or owner == company:
			return row
	return None


def _change_stock_uom(item, uom):
	"""ERPNext refuses this once the item has transactions. Its prices are of the old
	unit and would block the change (or get lost): they move to the new one."""
	old = item.stock_uom
	item.stock_uom = uom
	item.set("uoms", [r for r in item.get("uoms") or [] if r.uom not in (old, uom)])
	for price in frappe.get_all("Item Price", {"item_code": item.name, "uom": old}, pluck="name"):
		frappe.db.set_value("Item Price", price, "uom", uom)


@frappe.whitelist()
def get_item(company, item_code):
	"""An item for the counter's Edit Item dialog."""
	item = _counter_item(company, item_code)
	settings = counter_settings(company)
	price = _general_price(item.name, selling_price_list(settings))
	tax = _company_tax_row(item, company)
	return {
		"item_code": item.name,
		"item_name": item.item_name,
		"item_group": item.item_group,
		"uom": item.stock_uom,
		"barcode": item.barcodes[0].barcode if item.get("barcodes") else None,
		"rate": flt(price.price_list_rate) if price else None,
		"gst_hsn_code": item.get("gst_hsn_code"),
		"item_tax_template": tax.item_tax_template if tax else None,
		"disabled": cint(item.disabled),
		# ERPNext keeps the unit once the item has stock transactions.
		"has_transactions": 1
		if frappe.db.exists("Stock Ledger Entry", {"item_code": item.name, "is_cancelled": 0})
		else 0,
	}


@frappe.whitelist(methods=["POST"])
def update_item(data):
	"""Save the counter's Edit Item dialog.

	data: company, item_code, item_name, item_group, uom, rate (selling price),
	barcode, gst_hsn_code, item_tax_template, disabled
	"""
	data = frappe._dict(frappe.parse_json(data))
	item = _counter_item(data.company, data.item_code)
	settings = counter_settings(data.company)

	def text(field):
		return (data.get(field) or "").strip()

	name = text("item_name")
	if not name:
		frappe.throw(_("Enter the Item Name."))
	if _number(data.get("rate")) < 0:
		frappe.throw(_("The Selling Rate can't be below 0."))
	if name != item.item_name and frappe.db.sql(
		f"""select 1 from `tabItem` i where i.disabled = 0 and i.name != %(item)s
		and (i.item_name = %(name)s or i.name = %(name)s) {company_items(data.company)}""",
		{"name": name, "item": item.name},
	):
		frappe.throw(
			_("Item {0} already exists in {1}.").format(frappe.bold(name), frappe.bold(data.company))
		)
	item.item_name = name

	group = data.get("item_group") or item.item_group
	if group != item.item_group:
		if frappe.db.get_value("Item Group", group, "is_group"):
			frappe.throw(_("{0} is a group. Choose an Item Group under it.").format(frappe.bold(group)))
		up.check("Item Group", group)
		check_company("Item Group", group, data.company)
		item.item_group = group

	if data.get("uom") and data.uom != item.stock_uom:
		_change_stock_uom(item, data.uom)

	if "barcode" in data:
		barcode = text("barcode")
		current = item.barcodes[0].barcode if item.get("barcodes") else ""
		if barcode != current:
			if barcode and frappe.db.exists(
				"Item Barcode", {"barcode": barcode, "parent": ["!=", item.name]}
			):
				frappe.throw(_("Barcode {0} is already used by another item.").format(frappe.bold(barcode)))
			# The first barcode is the counter's; any others stay.
			rest = [{"barcode": b.barcode, "barcode_type": b.barcode_type} for b in item.get("barcodes")[1:]]
			item.set("barcodes", ([{"barcode": barcode}] if barcode else []) + rest)

	if item.meta.has_field("gst_hsn_code") and "gst_hsn_code" in data:
		item.gst_hsn_code = text("gst_hsn_code") or None

	if "item_tax_template" in data:
		template = data.item_tax_template or None
		if template:
			validate_item_tax_template(template, data.company)
			up.check(ITEM_TAX_TEMPLATE, template)
		row = _company_tax_row(item, data.company)
		if row and not template:
			item.remove(row)
		elif row:
			row.item_tax_template = template
		elif template:
			item.append("taxes", {"item_tax_template": template})

	if "disabled" in data:
		item.disabled = cint(data.disabled)

	with as_system() as user:
		item.flags.ignore_permissions = True
		item.save()
		price_list = selling_price_list(settings)
		if price_list and data.get("rate") not in (None, ""):
			rate = flt(data.rate)
			price = _general_price(item.name, price_list)
			if price and flt(price.price_list_rate) != rate:
				frappe.db.set_value("Item Price", price.name, "price_list_rate", rate)
			elif not price and rate:
				frappe.get_doc(
					{
						"doctype": "Item Price",
						"item_code": item.name,
						"price_list": price_list,
						"uom": item.stock_uom,
						"price_list_rate": rate,
					}
				).insert(ignore_permissions=True)
	frappe.db.set_value("Item", item.name, "modified_by", user, update_modified=False)
	return {"item_code": item.name, "item_name": item.item_name, "disabled": cint(item.disabled)}


def sales_range(from_date, to_date):
	"""(from, to) of a sales report: today when empty, in order, a year at most."""
	from_date = getdate(from_date or frappe.utils.nowdate())
	to_date = getdate(to_date or from_date)
	if from_date > to_date:
		from_date, to_date = to_date, from_date
	if (to_date - from_date).days > 366:
		frappe.throw(_("Choose a date range of one year or less."))
	return from_date, to_date


PAY_LATER = "Pay Later"
# Taxable value of a bill / a line, from the Sales Order (falls back to Qty x Rate).
LINE_SQL = """`tabQuick Entry Item` qi
	join `tabQuick Entry` qe on qe.name = qi.parent and qi.parenttype = 'Quick Entry'
	left join `tabSales Order Item` soi on soi.parent = qe.sales_order
		and soi.parenttype = 'Sales Order' and soi.idx = qi.idx and soi.docstatus < 2"""


def sales_filter(company, from_date, to_date, item_code=None, mode_of_payment=None):
	"""(where, params, own_only) of the counter's submitted bills the user may see."""
	params = {"company": company, "from_date": from_date, "to_date": to_date, "billing": BILLING}
	where = """qe.docstatus = 1 and qe.entry_type = %(billing)s and qe.company = %(company)s
		and qe.posting_date between %(from_date)s and %(to_date)s"""
	own = not _sees_all()
	if own:
		where += " and qe.owner = %(owner)s"
		params["owner"] = frappe.session.user
	if mode_of_payment == PAY_LATER:
		where += " and coalesce(qe.mode_of_payment, '') = ''"
	elif mode_of_payment:
		where += " and qe.mode_of_payment = %(mode)s"
		params["mode"] = mode_of_payment
	if item_code:
		where += """ and exists (select 1 from `tabQuick Entry Item` f
			where f.parent = qe.name and f.parenttype = 'Quick Entry' and f.item_code = %(item_code)s)"""
		params["item_code"] = item_code
	return where + up.conditions("Quick Entry", "qe"), params, own


def bills_sql(where, item_code=None):
	"""One row per bill: amount (before tax), grand (payable), qty, lines. With an
	item, only that item's part of each bill."""
	if item_code:
		return f"""(select qe.name, qe.posting_date, qe.owner, qe.customer_name, qe.mode_of_payment, qe.creation,
				sum(coalesce(soi.net_amount, qi.amount)) as amount,
				sum(coalesce(soi.net_amount, qi.amount)) as grand,
				sum(qi.qty) as qty, count(*) as line_count
			from {LINE_SQL} where {where} and qi.item_code = %(item_code)s group by qe.name)"""
	return f"""(select qe.name, qe.posting_date, qe.owner, qe.customer_name, qe.mode_of_payment, qe.creation,
			coalesce(so.net_total, qe.total) as amount,
			coalesce(nullif(so.rounded_total, 0), so.grand_total, qe.total) as grand,
			qe.total_qty as qty,
			(select count(*) from `tabQuick Entry Item` n where n.parent = qe.name and n.parenttype = 'Quick Entry') as line_count
		from `tabQuick Entry` qe
		left join `tabSales Order` so on so.name = qe.sales_order and so.docstatus < 2
		where {where})"""


@frappe.whitelist()
def get_sales_summary(company, from_date=None, to_date=None, item_code=None, mode_of_payment=None):
	"""Counter sales (submitted Billing entries) between two dates: totals, per day,
	per item, per cashier -- optionally of one item and / or one mode of payment.

	Amounts are the taxable value (before tax, also when the rates include
	tax). Users without Quick Entry read access (Quick Counter Only) see
	their own sales.
	"""
	_check_access("read")
	up.check("Company", company)
	from_date, to_date = sales_range(from_date, to_date)
	where, params, own = sales_filter(company, from_date, to_date, item_code, mode_of_payment)
	bills = bills_sql(where, item_code)
	sums = """count(*) as bills, coalesce(sum(b.amount), 0) as amount, coalesce(sum(b.qty), 0) as qty,
		coalesce(sum(b.grand), 0) as grand_total"""

	totals = frappe.db.sql(f"select {sums} from {bills} b", params, as_dict=True)[0]
	only = " and qi.item_code = %(item_code)s" if item_code else ""
	totals["items"] = frappe.db.sql(
		f"select count(distinct qi.item_code) from {LINE_SQL} where {where}{only}", params
	)[0][0]
	by_date = frappe.db.sql(
		f"""select b.posting_date as date, {sums} from {bills} b
		group by b.posting_date order by b.posting_date desc""",
		params,
		as_dict=True,
	)
	by_item = frappe.db.sql(
		f"""
		select qi.item_code, max(qi.item_name) as item_name, max(qi.uom) as uom,
			sum(qi.qty) as qty, sum(coalesce(soi.net_amount, qi.amount)) as amount,
			count(distinct qe.name) as bills
		from {LINE_SQL}
		where {where}{only}
		group by qi.item_code
		order by amount desc
		limit 100
		""",
		params,
		as_dict=True,
	)
	by_user = []
	if not own:
		by_user = frappe.db.sql(
			f"select b.owner as user, {sums} from {bills} b group by b.owner order by amount desc",
			params,
			as_dict=True,
		)
		for row in by_user:
			row["full_name"] = frappe.utils.get_fullname(row.user)

	# The same number of days just before, for the growth.
	days = (to_date - from_date).days + 1
	prev_where, prev_params, _own = sales_filter(
		company, add_days(from_date, -days), add_days(from_date, -1), item_code, mode_of_payment
	)
	previous = frappe.db.sql(
		f"select coalesce(sum(b.amount), 0) from {bills_sql(prev_where, item_code)} b", prev_params
	)[0][0]
	return {
		"from_date": str(from_date),
		"to_date": str(to_date),
		"currency": frappe.get_cached_value("Company", company, "default_currency"),
		"own_only": 1 if own else 0,
		"by_user": by_user,
		"totals": totals,
		"previous_amount": flt(previous),
		"by_date": by_date,
		"by_item": by_item,
	}


@frappe.whitelist()
def create_customer(data):
	"""New customer from the counter with minimal data: name + WhatsApp number.

	Customer Group / Type / Territory come from Quick Entry Settings (then
	Selling Settings). A number that already belongs to a customer the user
	may use selects that customer instead of making a duplicate.
	"""
	_check_access()
	return make_customer(frappe._dict(frappe.parse_json(data)))


def make_customer(data):
	"""create_customer without the counter's access check (Business Counter shares it).

	Master data is per company: a number known in this company selects that
	customer; a number known only elsewhere makes this company's own customer,
	linked to it (Customer > Accounts).
	"""
	data = frappe._dict(data)
	settings = counter_settings(data.company)
	name = (data.customer_name or "").strip()
	if not name:
		frappe.throw(_("Enter the Customer Name."))
	number = validate_phone(data.whatsapp_number) if data.whatsapp_number else None
	if not number:
		frappe.throw(_("Enter the customer's WhatsApp Number."))

	existing = frappe.db.sql(
		f"""
		select name, customer_name from `tabCustomer`
		where whatsapp_number = %(number)s and disabled = 0 {up.conditions("Customer")}
			{company_condition("Customer", data.company, "`tabCustomer`")}
		order by creation asc limit 1
		""",
		{"number": number},
		as_dict=True,
	)
	if existing:
		return {
			"customer": existing[0].name,
			"customer_name": existing[0].customer_name,
			"whatsapp_number": number,
			"existing": 1,
		}

	group = settings.get("customer_group") or frappe.db.get_single_value("Selling Settings", "customer_group")
	if group and frappe.db.get_value("Customer Group", group, "is_group"):
		group = None  # e.g. "All Customer Groups": ERPNext refuses a group here
	if not group:
		frappe.throw(
			_("Set the Customer Group for new customers in {0}.").format(settings_link(data.company)),
			title=_("Customer Group Missing"),
		)
	territory = settings.get("territory") or frappe.db.get_single_value("Selling Settings", "territory")
	if (
		territory
		and frappe.db.get_value("Territory", territory, "is_group")
		and not settings.get("territory")
	):
		territory = None

	customer = frappe.new_doc("Customer")
	customer.customer_name = name
	customer.customer_type = settings.get("customer_type") or "Individual"
	customer.customer_group = group
	if territory:
		customer.territory = territory
	customer.whatsapp_number = number
	customer.mobile_no = number  # becomes the primary contact's mobile too
	link_company(customer, data.company)

	# Made as the system: with an Accounts row ERPNext checks the session
	# user's rights on the company's receivable account.
	user = frappe.session.user
	with as_system():
		customer.insert(ignore_permissions=True)
	if user != "Administrator":
		frappe.db.set_value(
			"Customer", customer.name, {"owner": user, "modified_by": user}, update_modified=False
		)
	return {
		"customer": customer.name,
		"customer_name": customer.customer_name,
		"whatsapp_number": number,
		"existing": 0,
	}


# ---------------------------------------------------------------------------
# Manage tab (Quick Counter Manager)
# ---------------------------------------------------------------------------


@frappe.whitelist()
def list_bills(company, from_date=None, to_date=None, txt=None, entry_type=None, start=0, page_len=50):
	"""Submitted and cancelled entries of the company, newest first."""
	_check_manager()
	return entry_rows(company, from_date, to_date, txt, entry_type, start, page_len)


def entry_rows(company, from_date=None, to_date=None, txt=None, entry_type=None, start=0, page_len=50):
	"""list_bills for everyone: users who are not managers get their own entries."""
	_check_access("read")
	up.check("Company", company)
	from_date = getdate(from_date or frappe.utils.nowdate())
	to_date = getdate(to_date or from_date)
	if from_date > to_date:
		from_date, to_date = to_date, from_date
	page_len = min(cint(page_len) or 50, 200)
	params = {
		"company": company,
		"from_date": from_date,
		"to_date": to_date,
		"start": cint(start),
		"page_len": page_len + 1,
	}
	where = """qe.company = %(company)s and qe.docstatus in (1, 2)
		and qe.posting_date between %(from_date)s and %(to_date)s"""
	if not _sees_all():
		where += " and qe.owner = %(owner)s"
		params["owner"] = frappe.session.user
	if entry_type in (BILLING, STOCK_RECEIPT):
		where += " and qe.entry_type = %(entry_type)s"
		params["entry_type"] = entry_type
	if txt:
		params["txt"] = f"%{txt.strip()}%"
		where += """ and (qe.name like %(txt)s or qe.customer_name like %(txt)s
			or qe.sales_order like %(txt)s or qe.supplier_name like %(txt)s
			or qe.supplier_invoice_no like %(txt)s)"""
	where += up.conditions("Quick Entry", "qe")
	rows = frappe.db.sql(
		f"""
		select qe.name, qe.entry_type, qe.posting_date, qe.customer_name, qe.supplier_name, qe.total_qty, qe.total,
			qe.grand_total, qe.rounded_total, qe.currency, qe.docstatus, qe.owner,
			qe.sales_order, qe.stock_entry, qe.mode_of_payment, qe.creation
		from `tabQuick Entry` qe
		where {where}
		order by qe.creation desc
		limit %(page_len)s offset %(start)s
		""",
		params,
		as_dict=True,
	)
	for row in rows:
		row["by"] = frappe.utils.get_fullname(row.owner)
	return {"rows": rows[:page_len], "more": len(rows) > page_len}


def _own_or_managed(name):
	"""A Quick Entry the session user may open: their own, or any for a manager --
	within their User Permissions."""
	_check_access("read")
	row = frappe.db.get_value(
		"Quick Entry",
		name,
		["name", "owner", "company", "entry_type", "sales_order", "stock_entry"],
		as_dict=True,
	)
	if not row:
		frappe.throw(_("Quick Entry {0} not found.").format(name))
	if row.owner != frappe.session.user:
		_check_manager()
	up.check("Company", row.company)
	up.check("Quick Entry", name)
	return row


def _editable_receipt(name):
	"""A submitted Stock Receipt the session user may cancel or edit: their own,
	or any for a manager (within their User Permissions)."""
	_own_or_managed(name)
	doc = frappe.get_doc("Quick Entry", name)
	if doc.entry_type != STOCK_RECEIPT:
		frappe.throw(_("Only a Stock Receipt can be edited or cancelled from the counter."))
	if doc.docstatus == 2:
		frappe.throw(_("Stock Receipt {0} is already cancelled.").format(frappe.bold(name)))
	if doc.docstatus != 1:
		frappe.throw(_("Stock Receipt {0} is not submitted.").format(frappe.bold(name)))
	if doc.company not in counter_companies():
		frappe.throw(_("Quick Counter is not set up for {0}.").format(doc.company), frappe.PermissionError)
	return doc


def _can_change(doc):
	"""Whether the counter shows Edit / Cancel on this entry."""
	return cint(doc.entry_type == STOCK_RECEIPT and doc.docstatus == 1)


@frappe.whitelist(methods=["POST"])
def cancel_entry(name):
	"""Cancel a Stock Receipt from the counter: its Stock Entry is cancelled with it
	(QuickEntry.on_cancel). ERPNext refuses if the received stock is already used."""
	doc = _editable_receipt(name)
	if frappe.has_permission("Quick Entry", "cancel", doc):
		doc.cancel()
	else:
		# Quick Counter User: no Stock Entry rights, so cancel as the system.
		with as_system():
			doc.flags.ignore_permissions = True
			doc.cancel()
	return {"name": doc.name, "stock_entry": doc.stock_entry, "docstatus": 2}


@frappe.whitelist(methods=["POST"])
def amend_entry(name, data):
	"""Edit a Stock Receipt: cancel it and submit an amended copy (QE-...-1) with
	the counter's new items, in one transaction -- if the new one fails, the old
	one stays as it was."""
	data = frappe._dict(frappe.parse_json(data))
	return _once(data.client_request_id, lambda: _amend_entry(name, data))


def _amend_entry(name, data):
	old = _editable_receipt(name)
	data.entry_type = STOCK_RECEIPT
	data.company = old.company
	data.posting_date = old.posting_date  # same day in the stock ledger
	data.send_on_whatsapp = 0
	for field in ("remarks", "supplier", "supplier_invoice_no"):
		if data.get(field) is None:
			data[field] = old.get(field)
	if not data.get("items"):
		frappe.throw(_("Add at least one item, or cancel the receipt instead."))

	new = _entry_doc(data)
	new.warehouse = old.warehouse  # stays in the warehouse it was received into
	new.amended_from = old.name
	# What came in at no cost may stay so.
	new.flags.zero_cost_items = [r.item_code for r in old.items if not flt(r.rate)]
	_check_entry(new)

	direct = all(frappe.has_permission("Quick Entry", p) for p in ("cancel", "amend", "submit"))
	frappe.db.savepoint("amend_receipt")
	try:
		if direct:
			old.cancel()
			new.insert()
			new.submit()
			return entry_summary(new)

		with as_system() as user:
			old.flags.ignore_permissions = True
			old.cancel()
			new.insert(ignore_permissions=True)
			new.submit()
	except Exception:
		frappe.db.rollback(save_point="amend_receipt")
		raise
	_set_owner(new, user)
	return entry_summary(new)


@frappe.whitelist()
def get_bill(name):
	"""One entry with its items, for the details view (managers, or the user who made it)."""
	_own_or_managed(name)
	doc = frappe.get_doc("Quick Entry", name)
	so = (
		frappe.db.get_value(
			"Sales Order",
			doc.sales_order,
			["net_total", "total_taxes_and_charges", "grand_total", "rounded_total", "disable_rounded_total"],
			as_dict=True,
		)
		if doc.sales_order
		else None
	)
	taxes = (
		frappe.get_all(
			"Sales Taxes and Charges",
			filters={"parent": doc.sales_order, "parenttype": "Sales Order"},
			fields=[
				"description",
				"account_head",
				"rate",
				"tax_amount",
				"tax_amount_after_discount_amount",
				"included_in_print_rate",
			],
			order_by="idx asc",
		)
		if so
		else []
	)
	return {
		"name": doc.name,
		"entry_type": doc.entry_type,
		"posting_date": str(doc.posting_date),
		"customer_name": doc.customer_name,
		"whatsapp_number": doc.whatsapp_number,
		"warehouse": doc.warehouse,
		"total_qty": doc.total_qty,
		"total": doc.total,
		"net_total": so.net_total if so else None,
		"grand_total": so.grand_total if so else None,
		"rounded_total": (0 if cint(so.disable_rounded_total) else so.rounded_total) if so else None,
		"taxes_and_charges": doc.get("taxes_and_charges"),
		"rates_include_tax": cint(doc.get("rates_include_tax")),
		"taxes": _tax_rows(taxes),
		"currency": doc.currency,
		"docstatus": doc.docstatus,
		"sales_order": doc.sales_order,
		"stock_entry": doc.stock_entry,
		"mode_of_payment": doc.mode_of_payment,
		"payment_entry": doc.payment_entry,
		"supplier": doc.supplier,
		"supplier_name": doc.supplier_name,
		"supplier_invoice_no": doc.supplier_invoice_no,
		"amended_from": doc.amended_from,
		# The amended copy that replaced this one, if it was edited.
		"amended_to": frappe.db.get_value("Quick Entry", {"amended_from": doc.name, "docstatus": ["<", 2]})
		if doc.docstatus == 2
		else None,
		"can_change": _can_change(doc),
		"remarks": doc.remarks,
		"by": frappe.utils.get_fullname(doc.owner),
		"items": [
			{
				"item_code": r.item_code,
				"item_name": r.item_name,
				"uom": r.uom,
				"qty": r.qty,
				"rate": r.rate,
				"amount": r.amount,
			}
			for r in doc.items
		],
	}


# ---------------------------------------------------------------------------
# Printing
# ---------------------------------------------------------------------------


def _print_target(name):
	"""(doctype, name, print format) of the document to print for a Quick Entry."""
	row = _own_or_managed(name)
	if row.sales_order:
		settings = get_settings(row.company)
		return "Sales Order", row.sales_order, bill_print_format(settings)
	if row.stock_entry:
		return "Stock Entry", row.stock_entry, None
	frappe.throw(_("Quick Entry {0} has no document to print yet.").format(name))


@frappe.whitelist()
def get_print_html(name):
	"""The bill as print HTML, for the counter to print (a cashier has no Sales Order print access)."""
	doctype, docname, print_format = _print_target(name)
	with as_system():
		html = frappe.get_print(doctype, docname, print_format)
	return {"doctype": doctype, "name": docname, "print_format": print_format, "html": html}


@frappe.whitelist()
def get_receipt_text(name):
	"""The bill as receipt-printer text, for RawBT on Android (prints at once, no
	print window). None for a Stock Receipt: that prints the normal way."""
	doctype, docname, _print_format = _print_target(name)
	if doctype != "Sales Order":
		return {"text": None}
	with as_system():
		doc = frappe.get_doc(doctype, docname)
	width = receipt_printer.columns(get_settings(doc.company))
	payment = frappe.db.get_value("Quick Entry", name, "mode_of_payment")
	text = receipt_printer.sales_receipt(doc, width, payment_mode=payment)
	return {"doctype": doctype, "name": docname, "text": text}


@frappe.whitelist()
def download_bill_pdf(name):
	"""The bill as a PDF (opens in the browser's PDF viewer)."""
	doctype, docname, print_format = _print_target(name)
	with as_system():
		pdf = frappe.get_print(doctype, docname, print_format, as_pdf=True)
	frappe.local.response.filename = f"{docname}.pdf"
	frappe.local.response.filecontent = pdf
	frappe.local.response.type = "pdf"


# ---------------------------------------------------------------------------
# Customers and Item Groups (Manage tab)
# ---------------------------------------------------------------------------


@frappe.whitelist()
def list_customers(txt=None, start=0, page_len=50, company=None):
	_check_manager()
	if company:
		up.check("Company", company)
	page_len = min(cint(page_len) or 50, 200)
	has_number = frappe.get_meta("Customer").has_field("whatsapp_number")
	fields = ["name", "customer_name", "customer_group", "customer_type", "creation"]
	if frappe.get_meta("Customer").has_field("company"):
		fields.append("company")
	if has_number:
		fields.append("whatsapp_number")
	params = {"start": cint(start), "page_len": page_len + 1}
	where = "c.disabled = 0"
	if txt:
		params["txt"] = f"%{txt.strip()}%"
		search = ["c.name", "c.customer_name"] + (["c.whatsapp_number"] if has_number else [])
		where += " and (" + " or ".join(f"{f} like %(txt)s" for f in search) + ")"
	where += up.conditions("Customer", "c")
	if company:
		where += company_condition("Customer", company, "c")
	rows = frappe.db.sql(
		f"""
		select {", ".join(f"c.`{f}`" for f in fields)} from `tabCustomer` c
		where {where}
		order by c.customer_name asc
		limit %(page_len)s offset %(start)s
		""",
		params,
		as_dict=True,
	)
	return {"rows": rows[:page_len], "more": len(rows) > page_len}


@frappe.whitelist()
def list_item_groups(txt=None, company=None):
	_check_manager()
	if company:
		up.check("Company", company)
	return item_group_rows(txt, company)


def item_group_rows(txt=None, company=None):
	"""Item Groups with their item counts, within the user's User Permissions
	(and, with `company`, that company's groups and items)."""
	like = f"%{(txt or '').strip()}%"
	items = company_items(company) if company else ""
	groups = company_condition("Item Group", company, "ig") if company else ""
	return frappe.db.sql(
		f"""
		select ig.name, ig.parent_item_group, ig.is_group,
			(select count(*) from `tabItem` i where i.item_group = ig.name and i.disabled = 0
				{items} {up.conditions("Item", "i")}) as items
		from `tabItem Group` ig
		where ig.name like %(like)s {groups} {up.conditions("Item Group", "ig")}
		order by ig.lft asc
		limit 500
		""",
		{"like": like},
		as_dict=True,
	)


@frappe.whitelist()
def search_parent_item_groups(doctype, txt, searchfield, start, page_len, filters):
	_check_manager()
	company = _filter_company(filters)
	rows = _search("Item Group", txt, start, page_len, {"is_group": 1}, company=company)
	root = frappe.db.get_value("Item Group", {"lft": 1}, "name")
	if root and not cint(start) and (txt or "").lower() in root.lower() and root not in [r[0] for r in rows]:
		rows = [(root,), *rows]  # the top level is always there
	return rows


@frappe.whitelist()
def create_item_group(data):
	"""New Item Group under a parent group (default: the root group)."""
	_check_manager()
	return make_item_group(frappe._dict(frappe.parse_json(data)))


def make_item_group(data):
	"""create_item_group without the counter's access check (Business Counter shares it)."""
	data = frappe._dict(data)
	name = (data.item_group_name or "").strip()
	if not name:
		frappe.throw(_("Enter the Item Group name."))
	company = data.get("company")
	if frappe.db.exists("Item Group", name):
		if not company or belongs_to("Item Group", name, company):
			frappe.throw(_("Item Group {0} already exists.").format(frappe.bold(name)))
		name = free_name("Item Group", name, company)  # another company's group of that name
	parent = data.parent_item_group
	if not parent:
		allowed = up.allowed_values("Item Group", ("Item Group", *up.COUNTER_DOCTYPES))
		if allowed:
			frappe.throw(_("Choose the Parent Group."))
		parent = frappe.db.get_value("Item Group", {"lft": 1}, "name") or "All Item Groups"
	if not frappe.db.get_value("Item Group", parent, "is_group"):
		frappe.throw(_("{0} is not a group, so it can't hold other Item Groups.").format(frappe.bold(parent)))
	up.check("Item Group", parent)
	root = frappe.db.get_value("Item Group", {"lft": 1}, "name")
	if company and parent != root:
		check_company("Item Group", parent, company)

	user = frappe.session.user
	elevate = not frappe.has_permission("Item Group", "create")
	try:
		if elevate:
			frappe.set_user("Administrator")
		group = frappe.get_doc(
			{
				"doctype": "Item Group",
				"item_group_name": name,
				"parent_item_group": parent,
				"is_group": cint(data.is_group),
			}
		)
		if company:
			link_company(group, company)  # Item Group Defaults: this company's group
		group.insert(ignore_permissions=True)
	finally:
		frappe.set_user(user)
	if elevate:
		frappe.db.set_value(
			"Item Group", group.name, {"owner": user, "modified_by": user}, update_modified=False
		)
	# A permission on the parent also covers its children: let it see the new one.
	up.clear_cache(user)
	return {"name": group.name, "parent_item_group": parent}
