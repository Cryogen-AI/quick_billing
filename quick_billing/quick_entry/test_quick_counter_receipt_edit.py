# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Quick Counter: edit and cancel a Stock Receipt.

bench --site <site> run-tests --module quick_billing.quick_entry.test_quick_counter_receipt_edit
"""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt

from quick_billing.quick_entry import setup
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import make_fixtures, test_company
from quick_billing.quick_entry.test_quick_counter_company import make_item

CASHIER = "qc-receipt-cashier@example.com"
OTHER_CASHIER = "qc-receipt-cashier2@example.com"
ITEM = "QCRE-ITEM"


def counter_user(email, profile):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": "QCRE", "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	user = frappe.get_doc("User", email)
	if user.meta.has_field("role_profiles"):
		user.set("role_profiles", [{"role_profile": profile}])
	else:
		user.role_profile_name = profile
	user.save(ignore_permissions=True)


class TestQuickCounterReceiptEdit(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		setup.execute()
		cls.company = test_company()
		cls.main, _raw = make_fixtures(cls.company)
		frappe.db.set_value("Quick Entry Settings", cls.company, "submit_stock_entry", 1)
		frappe.clear_document_cache("Quick Entry Settings", cls.company)
		counter_user(CASHIER, setup.COUNTER_PROFILE)
		counter_user(OTHER_CASHIER, setup.COUNTER_PROFILE)
		make_item(ITEM, cls.company)
		frappe.db.commit()  # nosemgrep

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def stock(self):
		return flt(frappe.db.get_value("Bin", {"item_code": ITEM, "warehouse": self.main}, "actual_qty"))

	def receive(self, qty, rate=10):
		frappe.set_user(CASHIER)
		return qe.make_entry(
			{
				"entry_type": "Stock Receipt",
				"company": self.company,
				"items": [{"item_code": ITEM, "qty": qty, "rate": rate}],
			}
		)

	def test_cancel(self):
		before = self.stock()
		r = self.receive(5)
		self.assertEqual(self.stock(), before + 5)
		self.assertTrue(qe.get_bill(r["name"])["can_change"])

		qe.cancel_entry(r["name"])
		frappe.set_user("Administrator")
		self.assertEqual(frappe.db.get_value("Quick Entry", r["name"], "docstatus"), 2)
		self.assertEqual(frappe.db.get_value("Stock Entry", r["stock_entry"], "docstatus"), 2)
		self.assertEqual(self.stock(), before)

		frappe.set_user(CASHIER)
		self.assertRaises(frappe.ValidationError, qe.cancel_entry, r["name"])

	def test_edit(self):
		before = self.stock()
		r = self.receive(5, rate=10)
		new = qe.amend_entry(
			r["name"],
			{"items": [{"item_code": ITEM, "qty": 8, "rate": 12}]},
		)
		frappe.set_user("Administrator")
		self.assertEqual(new["amended_from"], r["name"])
		self.assertEqual(frappe.db.get_value("Quick Entry", r["name"], "docstatus"), 2)
		self.assertEqual(frappe.db.get_value("Stock Entry", r["stock_entry"], "docstatus"), 2)
		self.assertEqual(frappe.db.get_value("Stock Entry", new["stock_entry"], "docstatus"), 1)
		self.assertEqual(self.stock(), before + 8)
		doc = frappe.get_doc("Quick Entry", new["name"])
		self.assertEqual(doc.owner, CASHIER)
		self.assertEqual(
			str(doc.posting_date), str(frappe.db.get_value("Quick Entry", r["name"], "posting_date"))
		)
		self.assertEqual(flt(doc.items[0].rate), 12)

		frappe.set_user(CASHIER)
		old = qe.get_bill(r["name"])
		self.assertEqual(old["amended_to"], new["name"])
		self.assertFalse(old["can_change"])

	def test_failed_edit_keeps_the_receipt(self):
		r = self.receive(5)
		self.assertRaises(frappe.ValidationError, qe.amend_entry, r["name"], {"items": []})
		self.assertRaises(
			frappe.ValidationError,
			qe.amend_entry,
			r["name"],
			{"items": [{"item_code": ITEM, "qty": 0}]},
		)
		self.assertEqual(frappe.db.get_value("Quick Entry", r["name"], "docstatus"), 1)

	def test_only_own_receipts(self):
		r = self.receive(2)
		frappe.set_user(OTHER_CASHIER)
		self.assertRaises(frappe.PermissionError, qe.cancel_entry, r["name"])
		self.assertRaises(
			frappe.PermissionError,
			qe.amend_entry,
			r["name"],
			{"items": [{"item_code": ITEM, "qty": 1}]},
		)

	def test_bills_are_not_changed_here(self):
		frappe.set_user(CASHIER)
		bill = qe.make_entry(
			{
				"entry_type": "Billing",
				"company": self.company,
				"items": [{"item_code": ITEM, "qty": 1, "rate": 50}],
			}
		)
		self.assertFalse(qe.get_bill(bill["name"])["can_change"])
		self.assertRaises(frappe.ValidationError, qe.cancel_entry, bill["name"])
