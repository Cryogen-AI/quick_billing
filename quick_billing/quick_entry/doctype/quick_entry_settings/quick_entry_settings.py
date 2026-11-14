# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class QuickEntrySettings(Document):
	"""Quick Entry defaults of one company (named after the company)."""

	def validate(self):
		for fieldname, doctype in (
			("warehouse", "Warehouse"),
			("difference_account", "Account"),
			("taxes_and_charges", "Sales Taxes and Charges Template"),
			("item_tax_template", "Item Tax Template"),
		):
			value = self.get(fieldname)
			if not value:
				continue
			owner = frappe.db.get_value(doctype, value, "company")
			if owner and owner != self.company:
				frappe.throw(
					_("{0} {1} belongs to {2}, not {3}.").format(
						_(self.meta.get_label(fieldname)),
						frappe.bold(value),
						owner,
						frappe.bold(self.company),
					)
				)

		for fieldname, doctype in (
			("customer_group", "Customer Group"),
			("territory", "Territory"),
		):
			if self.get(fieldname) and frappe.db.get_value(doctype, self.get(fieldname), "is_group"):
				frappe.throw(
					_("{0} {1} is a group. Choose one under it.").format(
						_(self.meta.get_label(fieldname)), frappe.bold(self.get(fieldname))
					)
				)

		if frappe.db.get_value("Warehouse", self.warehouse, "is_group"):
			frappe.throw(_("Default Warehouse can't be a group warehouse."))

		mode = self.get("default_mode_of_payment")
		if mode:
			from quick_billing.quick_entry.doctype.quick_entry.quick_entry import payment_mode_account

			if not payment_mode_account(mode, self.company):
				frappe.throw(
					_("Mode of Payment {0} has no account for {1}. Add one in Mode of Payment > Accounts.").format(
						frappe.bold(mode), frappe.bold(self.company)
					)
				)

		value = self.get("counter_print_format")
		if value and frappe.db.get_value("Print Format", value, "doc_type") != "Sales Order":
			frappe.throw(_("Print Format {0} is not a Sales Order print format.").format(value))

	def on_update(self):
		frappe.clear_document_cache(self.doctype, self.name)
