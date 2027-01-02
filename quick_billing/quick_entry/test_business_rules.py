# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Money, stock and price rules of the counter, checked against ERPNext's own documents.

	bench --site <site> run-tests --module quick_billing.quick_entry.test_business_rules
"""

import uuid
from unittest.mock import patch

import frappe
from frappe.utils import add_days, flt, nowdate

from quick_billing.quick_entry import counter_page
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import GROUP, make_fixtures, test_company

try:
	from frappe.tests import IntegrationTestCase as TestCase
except ImportError:  # Frappe v15
	from frappe.tests.utils import FrappeTestCase as TestCase

PRICE_LIST = "Standard Selling"


class TestBusinessRules(TestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		cls.company = test_company()
		make_fixtures(cls.company)

	def setUp(self):
		self.settings(submit_sales_order=1, rates_include_tax=0, taxes_and_charges=None, save_item_price=1)

	def tearDown(self):
		frappe.db.rollback()
		frappe.clear_document_cache("Quick Entry Settings", self.company)

	def settings(self, **values):
		frappe.db.set_value("Quick Entry Settings", self.company, values)
		frappe.clear_document_cache("Quick Entry Settings", self.company)

	def item(self, **values):
		name = f"QBR {frappe.generate_hash(length=8)}"
		qe.create_item({"company": self.company, "item_name": name, "item_group": GROUP, "uom": "Nos", **values})
		return name

	def bill(self, item, qty=1, rate=0, **values):
		uom = values.pop("uom", None)
		return qe.make_entry(
			{
				"entry_type": "Billing",
				"company": self.company,
				"items": [{"item_code": item, "qty": qty, "rate": rate, "uom": uom}],
				**values,
			}
		)

	def receive(self, item, qty=1, rate=0, **values):
		return qe.make_entry(
			{
				"entry_type": "Stock Receipt",
				"company": self.company,
				"items": [{"item_code": item, "qty": qty, "rate": rate}],
				**values,
			}
		)

	def price(self, item, rate, **values):
		return frappe.get_doc(
			{
				"doctype": "Item Price",
				"item_code": item,
				"price_list": PRICE_LIST,
				"price_list_rate": rate,
				**values,
			}
		).insert()

	def listed_rate(self, item):
		return counter_page.get_catalog(self.company, txt=item)["rows"][0]["rate"]

	def tax_template(self, rate=5):
		account = frappe.db.get_value("Account", {"company": self.company, "account_name": "QBR Tax"})
		if not account:
			parent = frappe.db.get_value("Account", {"company": self.company, "account_name": "Duties and Taxes"})
			account = (
				frappe.get_doc(
					{
						"doctype": "Account",
						"account_name": "QBR Tax",
						"company": self.company,
						"parent_account": parent,
						"account_type": "Tax",
					}
				)
				.insert()
				.name
			)
		self.account = account
		return (
			frappe.get_doc(
				{
					"doctype": "Sales Taxes and Charges Template",
					"title": f"QBR {frappe.generate_hash(length=6)}",
					"company": self.company,
					"taxes": [
						{"charge_type": "On Net Total", "account_head": account, "description": "Tax", "rate": rate}
					],
				}
			)
			.insert()
			.name
		)

	# ---- units ----

	def test_another_unit_is_billed_in_that_unit(self):
		item = self.item(rate=145)
		doc = frappe.get_doc("Item", item)
		doc.append("uoms", {"uom": "Box", "conversion_factor": 12})
		doc.save()
		order = self.bill(item, 2, 1600, uom="Box")["sales_order"]
		row = frappe.get_doc("Sales Order", order).items[0]
		self.assertEqual((row.uom, flt(row.stock_qty), flt(row.rate)), ("Box", 24, 1600))

	def test_unit_without_conversion_is_refused(self):
		self.assertRaises(frappe.ValidationError, self.bill, self.item(rate=145), 1, 1600, uom="Box")

	# ---- prices ----

	def test_editing_the_price_leaves_other_prices_alone(self):
		item = self.item(rate=145)
		doc = frappe.get_doc("Item", item)
		doc.append("uoms", {"uom": "Box", "conversion_factor": 12})
		doc.save()
		box = self.price(item, 1600, uom="Box", valid_from=nowdate())
		old = self.price(item, 99, uom="Nos", valid_from=add_days(nowdate(), -90), valid_upto=add_days(nowdate(), -60))
		self.assertEqual(qe.get_item(self.company, item)["rate"], 145)
		qe.update_item({"company": self.company, "item_code": item, "item_name": item, "rate": 150})
		self.assertEqual(self.listed_rate(item), 150)
		self.assertEqual(frappe.db.get_value("Item Price", box.name, "price_list_rate"), 1600)
		self.assertEqual(frappe.db.get_value("Item Price", old.name, "price_list_rate"), 99)

	def test_a_customers_price_does_not_become_everyones(self):
		item, customer = self.item(), "BC Walk-in"
		self.price(item, 40, customer=customer)
		self.bill(item, customer=customer)
		self.assertFalse(frappe.db.exists("Item Price", {"item_code": item, "customer": ["is", "not set"]}))

	def test_changing_the_unit_keeps_the_price(self):
		item = self.item(rate=45)
		qe.update_item({"company": self.company, "item_code": item, "item_name": item, "uom": "Kg"})
		self.assertEqual(self.listed_rate(item), 45)

	def test_no_negative_or_broken_numbers(self):
		item = self.item(rate=10)
		edit = {"company": self.company, "item_code": item, "item_name": item, "rate": -1}
		self.assertRaises(frappe.ValidationError, qe.update_item, edit)
		self.assertRaises(frappe.ValidationError, self.item, rate=-5)
		self.assertRaises(frappe.ValidationError, self.receive, item, 1, -5)
		self.assertRaises(frappe.ValidationError, self.bill, item, "nan", 5)

	def test_item_tax_edit_keeps_the_other_tax_rows(self):
		self.tax_template()

		def template(title):
			return (
				frappe.get_doc(
					{
						"doctype": "Item Tax Template",
						"title": f"{title} {frappe.generate_hash(length=5)}",
						"company": self.company,
						"taxes": [{"tax_type": self.account, "tax_rate": 5}],
					}
				)
				.insert()
				.name
			)

		inside, outside, new = template("In"), template("Out"), template("New")
		category = frappe.get_doc({"doctype": "Tax Category", "title": frappe.generate_hash(length=8)}).insert().name
		item = self.item(rate=10, item_tax_template=inside)
		doc = frappe.get_doc("Item", item)
		doc.append("taxes", {"item_tax_template": outside, "tax_category": category})
		doc.save()
		qe.update_item({"company": self.company, "item_code": item, "item_name": item, "item_tax_template": new})
		rows = [(r.item_tax_template, r.tax_category) for r in frappe.get_doc("Item", item).taxes]
		self.assertEqual(rows, [(new, None), (outside, category)])

	# ---- money ----

	def test_preview_order_and_payment_agree(self):
		template = self.tax_template(18)
		item = self.item(rate=33.33)
		mode = frappe.get_doc(
			{
				"doctype": "Mode of Payment",
				"mode_of_payment": f"QBR {frappe.generate_hash(length=6)}",
				"type": "Cash",
				"accounts": [
					{
						"company": self.company,
						"default_account": frappe.db.get_value(
							"Account", {"company": self.company, "account_type": "Cash", "is_group": 0}
						),
					}
				],
			}
		).insert()
		for inclusive in (0, 1):
			self.settings(taxes_and_charges=template, rates_include_tax=inclusive)
			for qty, rate in ((3, 33.33), (1, 0.4), (7, 19.99)):
				with self.subTest(inclusive=inclusive, qty=qty, rate=rate):
					items = [{"item_code": item, "qty": qty, "rate": rate}]
					shown = qe.preview_bill({"company": self.company, "items": items})
					made = self.bill(item, qty, rate, mode_of_payment=mode.name)
					order = frappe.get_doc("Sales Order", made["sales_order"])
					self.assertEqual(flt(shown["net_total"]), flt(order.net_total))
					self.assertEqual(flt(shown["grand_total"]), flt(order.grand_total))
					pay = flt(made["rounded_total"]) or flt(made["grand_total"])
					paid = frappe.db.get_value("Payment Entry", made["payment_entry"], "paid_amount")
					self.assertEqual(flt(paid), pay)

	def test_a_draft_order_is_unpaid_and_reported_before_tax(self):
		self.settings(taxes_and_charges=self.tax_template(5), rates_include_tax=1, submit_sales_order=0)
		item = self.item()
		made = self.bill(item, 10, 105, mode_of_payment="Cash")
		self.assertFalse(made["mode_of_payment"] or made["payment_entry"])
		report = qe.get_sales_summary(self.company, nowdate(), nowdate(), item_code=item)
		self.assertEqual(flt(report["totals"]["amount"]), 1000)

	# ---- stock ----

	def test_stock_needs_a_cost(self):
		self.assertRaisesRegex(frappe.ValidationError, "Cost", self.receive, self.item(), 5)
		self.assertRaisesRegex(frappe.ValidationError, "Cost", self.item, opening_qty=5)

	def test_a_free_item_can_be_edited(self):
		made = qe.make_entry(
			{
				"entry_type": "Stock Receipt",
				"company": self.company,
				"items": [{"item_name": f"QBR {frappe.generate_hash(length=8)}", "item_group": GROUP, "qty": 5}],
			}
		)
		item = frappe.get_doc("Quick Entry", made["name"]).items[0].item_code
		new = qe.amend_entry(made["name"], {"items": [{"item_code": item, "qty": 3}]})
		self.assertEqual(new["total_qty"], 3)

	# ---- once only ----

	def test_a_request_sent_twice_makes_one_entry(self):
		item, request = self.item(rate=10), str(uuid.uuid4())
		first = self.bill(item, client_request_id=request)
		self.assertEqual(self.bill(item, client_request_id=request)["name"], first["name"])

		receipt = self.receive(item, 5, 8)["name"]
		data = {"items": [{"item_code": item, "qty": 2, "rate": 8}], "client_request_id": str(uuid.uuid4())}
		edited = qe.amend_entry(receipt, dict(data))["name"]
		self.assertEqual(qe.amend_entry(receipt, dict(data))["name"], edited)

	# ---- lists ----

	def test_prices_follow_the_sites_day(self):
		item = self.item()
		tomorrow = add_days(nowdate(), 1)
		self.price(item, 70, valid_from=tomorrow)
		self.assertEqual(self.listed_rate(item), 0)
		with patch("quick_billing.quick_entry.counter_page.nowdate", return_value=tomorrow):
			self.assertEqual(self.listed_rate(item), 70)

	def test_catalog_groups(self):
		item = self.item(rate=5)
		groups = {g.name: g["items"] for g in counter_page.get_catalog_groups(self.company)}
		self.assertGreaterEqual(groups[GROUP], 1)
		rows = counter_page.get_catalog(self.company, item_group=GROUP, page_len=100)["rows"]
		self.assertIn(item, [r.item_code for r in rows])
		self.assertEqual({r.item_group for r in rows}, {GROUP})

	def test_desk_form_finds_items_of_the_company(self):
		item = self.item(rate=5)
		found = qe.search_items("Item", item, "name", 0, 20, {"entry_type": "Billing", "company": self.company})
		self.assertEqual(found[0][0], item)

	def test_quick_entry_roles_need_no_item_rights(self):
		"""The Quick Entry roles alone bill and receive: ERPNext asked for Item rights too."""
		item = self.item(rate=40)
		user = "qbr.entry@example.com"
		if not frappe.db.exists("User", user):
			frappe.get_doc(
				{"doctype": "User", "email": user, "first_name": "QBR", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		doc = frappe.get_doc("User", user)
		doc.set("roles", [])
		doc.add_roles("Quick Entry User", "Quick Counter User")
		frappe.set_user(user)
		try:
			self.assertFalse(frappe.has_permission("Item", "read"))
			receipt = qe.make_entry(
				{
					"entry_type": "Stock Receipt",
					"company": self.company,
					"items": [{"item_code": item, "qty": 5, "rate": 20}],
				}
			)
			bill = self.bill(item, rate=40)
			self.assertEqual(frappe.session.user, user)
		finally:
			frappe.set_user("Administrator")
		self.assertEqual(frappe.db.get_value("Sales Order", bill["sales_order"], ["docstatus", "owner"]), (1, user))
		self.assertEqual(frappe.db.get_value("Stock Entry", receipt["stock_entry"], "owner"), user)

	def test_web_app_switch_reaches_signed_in_users(self):
		"""Frappe keeps a user's start data: the switch must win over what it kept."""
		from quick_billing import pwa

		boot = frappe._dict(counter_pwa={"other": {"title": "Other"}}, counter_pwa_off=[f"/{pwa.SW_PATH}"])
		with patch.object(pwa, "web_app_enabled", return_value=True):
			pwa.extend_bootinfo(boot)
		self.assertEqual(set(boot.counter_pwa), {"other", "quick-counter"})
		self.assertEqual(boot.counter_pwa_off, [])
		with patch.object(pwa, "web_app_enabled", return_value=False):
			pwa.extend_bootinfo(boot)
		self.assertEqual(set(boot.counter_pwa), {"other"})
		self.assertEqual(boot.counter_pwa_off, [f"/{pwa.SW_PATH}"])

	def test_manifest_covers_the_page_address(self):
		from quick_billing import pwa

		for version, prefix in (("15.1.0", "/app"), ("16.1.0", "/desk")):
			with patch.object(frappe, "__version__", version):
				self.assertEqual(pwa.desk_manifest()["scope"], f"{prefix}/quick-counter")
