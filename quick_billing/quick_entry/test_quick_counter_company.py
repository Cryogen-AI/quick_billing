# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Quick Counter: items, customers and item groups per company.

bench --site <site> run-tests --module quick_billing.quick_entry.test_quick_counter_company
"""

import frappe
from frappe.tests.utils import FrappeTestCase

from quick_billing.quick_entry import setup
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import GROUP, make_fixtures, test_company

USER = "qc-company-manager@example.com"
OTHER = "BC Other Dairy"


def other_company(company):
	if not frappe.db.exists("Company", OTHER):
		frappe.get_doc(
			{
				"doctype": "Company",
				"company_name": OTHER,
				"abbr": "BCOD",
				"default_currency": frappe.db.get_value("Company", company, "default_currency"),
				"country": frappe.db.get_value("Company", company, "country"),
			}
		).insert(ignore_permissions=True)
	return OTHER


def make_item(code, company=None, stock=1):
	if frappe.db.exists("Item", code):
		return code
	frappe.get_doc(
		{
			"doctype": "Item",
			"item_code": code,
			"item_name": code,
			"item_group": GROUP,
			"stock_uom": "Nos",
			"is_stock_item": stock,
			"is_sales_item": 1,
			"item_defaults": [
				{
					"company": company,
					"default_warehouse": frappe.db.get_value(
						"Warehouse", {"company": company, "is_group": 0}, "name"
					),
				}
			]
			if company
			else [],
		}
	).insert(ignore_permissions=True)
	if not company:  # ERPNext links a new item to the default company
		frappe.db.delete("Item Default", {"parent": code, "parenttype": "Item"})
	return code


class TestQuickCounterPerCompany(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		setup.execute()
		cls.company = test_company()
		cls.main, _raw = make_fixtures(cls.company)
		if not frappe.db.exists("User", USER):
			frappe.get_doc(
				{"doctype": "User", "email": USER, "first_name": "QC", "send_welcome_email": 0}
			).insert(ignore_permissions=True)
		user = frappe.get_doc("User", USER)
		if user.meta.has_field("role_profiles"):
			user.set("role_profiles", [{"role_profile": setup.COUNTER_MANAGER_PROFILE}])
		else:
			user.role_profile_name = setup.COUNTER_MANAGER_PROFILE
		user.save(ignore_permissions=True)
		frappe.db.commit()  # nosemgrep

	def setUp(self):
		frappe.set_user("Administrator")
		self.other = other_company(self.company)
		make_item("QCPC-OURS", self.company)
		make_item("QCPC-THEIRS", self.other)
		make_item("QCPC-SHARED")
		self.theirs = frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": "QCPC Their Customer",
				"customer_group": frappe.db.get_value("Customer Group", {"is_group": 0}, "name"),
				"whatsapp_number": "919811100001",
				"accounts": [{"company": self.other}],
				"company": self.other,
			}
		).insert(ignore_permissions=True)
		frappe.set_user(USER)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def search(self, fn, txt, **filters):
		return {r[0] for r in fn("x", txt, "name", 0, 50, {"company": self.company, **filters})}

	def test_items(self):
		found = self.search(qe.search_items, "QCPC", entry_type="Billing", warehouse=self.main)
		self.assertEqual(found, {"QCPC-OURS", "QCPC-SHARED"})
		stock = {r.item_code for r in qe.get_stock_list(self.company, txt="QCPC")["rows"]}
		self.assertEqual(stock, {"QCPC-OURS", "QCPC-SHARED"})
		self.assertRaises(
			frappe.ValidationError, qe.get_item_details, "QCPC-THEIRS", self.company, "Billing", self.main
		)
		self.assertRaises(
			frappe.ValidationError,
			qe.make_entry,
			{
				"entry_type": "Billing",
				"company": self.company,
				"items": [{"item_code": "QCPC-THEIRS", "qty": 1, "rate": 10}],
			},
		)
		# Strict mode: shared items are gone too.
		frappe.db.set_value("Quick Entry Settings", self.company, "show_shared_items", 0)
		found = self.search(qe.search_items, "QCPC", entry_type="Billing", warehouse=self.main)
		self.assertEqual(found, {"QCPC-OURS"})

	def test_typed_name_of_another_companys_item(self):
		# A receipt typing the name of another company's item makes this company's own item.
		res = qe.make_entry(
			{
				"entry_type": "Stock Receipt",
				"company": self.company,
				"items": [
					{"item_name": "QCPC-THEIRS", "item_group": GROUP, "qty": 2, "rate": 5},
					{"item_name": "QCPC-OURS", "qty": 1, "rate": 5},
				],
			}
		)
		doc = frappe.get_doc("Quick Entry", res["name"])
		abbr = frappe.db.get_value("Company", self.company, "abbr")
		self.assertEqual(doc.items[0].item_code, f"QCPC-THEIRS - {abbr}")
		self.assertTrue(doc.items[0].new_item)
		self.assertEqual(doc.items[1].item_code, "QCPC-OURS")  # the company's own existing item

	def test_customers(self):
		found = self.search(qe.search_customers, "QCPC")
		self.assertNotIn(self.theirs.name, found)
		self.assertRaises(
			frappe.ValidationError,
			qe.make_entry,
			{
				"entry_type": "Billing",
				"company": self.company,
				"customer": self.theirs.name,
				"items": [{"item_code": "QCPC-OURS", "qty": 1, "rate": 10}],
			},
		)
		# Same number as the other company's customer: this company gets its own.
		new = qe.create_customer(
			{
				"company": self.company,
				"customer_name": "QCPC Their Customer",
				"whatsapp_number": "919811100001",
			}
		)
		self.assertFalse(new["existing"])
		self.assertNotEqual(new["customer"], self.theirs.name)
		self.assertEqual(
			frappe.get_all(
				"Party Account", {"parent": new["customer"], "parenttype": "Customer"}, pluck="company"
			),
			[self.company],
		)
		self.assertEqual(frappe.db.get_value("Customer", new["customer"], "owner"), USER)
		self.assertIn(new["customer"], self.search(qe.search_customers, "QCPC"))
		listed = {r.name for r in qe.list_customers(txt="QCPC", company=self.company)["rows"]}
		self.assertEqual(listed, {new["customer"]})
		# The bill works with this company's customer.
		res = qe.make_entry(
			{
				"entry_type": "Billing",
				"company": self.company,
				"customer": new["customer"],
				"items": [{"item_code": "QCPC-OURS", "qty": 1, "rate": 10}],
			}
		)
		self.assertTrue(res["sales_order"])

	def test_item_groups(self):
		group = qe.create_item_group({"company": self.company, "item_group_name": "QCPC Group"})
		self.assertEqual(
			frappe.get_all(
				"Item Default", {"parent": group["name"], "parenttype": "Item Group"}, pluck="company"
			),
			[self.company],
		)
		names = {g.name for g in qe.list_item_groups(txt="QCPC", company=self.company)}
		self.assertIn(group["name"], names)
		self.assertIn(group["name"], self.search(qe.search_item_groups, "QCPC"))
		frappe.set_user("Administrator")
		frappe.get_doc(
			{
				"doctype": "Item Group",
				"item_group_name": "QCPC Their Group",
				"parent_item_group": "All Item Groups",
				"company": self.other,
				"item_group_defaults": [
					{
						"company": self.other,
						"default_warehouse": frappe.db.get_value(
							"Warehouse", {"company": self.other, "is_group": 0}, "name"
						),
					}
				],
			}
		).insert(ignore_permissions=True)
		frappe.set_user(USER)
		self.assertNotIn("QCPC Their Group", self.search(qe.search_item_groups, "QCPC"))
		# A name another company uses: this company gets its own group.
		mine = qe.create_item_group({"company": self.company, "item_group_name": "QCPC Their Group"})
		abbr = frappe.db.get_value("Company", self.company, "abbr")
		self.assertEqual(mine["name"], f"QCPC Their Group - {abbr}")
