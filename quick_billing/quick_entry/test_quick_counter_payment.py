# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Quick Counter: Mode of Payment on a bill.

bench --site <site> run-tests --module quick_billing.quick_entry.test_quick_counter_payment
"""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt

from quick_billing.quick_entry import setup
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import make_fixtures, test_company
from quick_billing.quick_entry.test_quick_counter_company import make_item

ITEM = "QCPAY-ITEM"
MODE = "QCPAY Cash"
NO_ACCOUNT_MODE = "QCPAY No Account"


def make_mode(name, company, account=None):
	if not frappe.db.exists("Mode of Payment", name):
		doc = frappe.get_doc({"doctype": "Mode of Payment", "mode_of_payment": name, "type": "Cash"})
		if account:
			doc.append("accounts", {"company": company, "default_account": account})
		doc.insert(ignore_permissions=True)
	return name


class TestQuickCounterPayment(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		setup.execute()
		cls.company = test_company()
		make_fixtures(cls.company)
		frappe.db.set_value("Quick Entry Settings", cls.company, "submit_sales_order", 1)
		frappe.clear_document_cache("Quick Entry Settings", cls.company)
		make_item(ITEM, cls.company)
		account = frappe.db.get_value(
			"Account", {"company": cls.company, "account_type": "Cash", "is_group": 0}, "name"
		)
		make_mode(MODE, cls.company, account)
		make_mode(NO_ACCOUNT_MODE, cls.company)
		frappe.db.commit()  # nosemgrep

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def bill(self, mode=None):
		return qe.make_entry(
			{
				"entry_type": "Billing",
				"company": self.company,
				"mode_of_payment": mode,
				"items": [{"item_code": ITEM, "qty": 2, "rate": 50}],
			}
		)

	def test_modes_offered(self):
		modes = qe.get_defaults(self.company)["payment_modes"]
		self.assertIn(MODE, modes)
		self.assertNotIn(NO_ACCOUNT_MODE, modes)

	def test_paid_bill_makes_a_payment_entry(self):
		r = self.bill(MODE)
		self.assertEqual(r["mode_of_payment"], MODE)
		pe = frappe.get_doc("Payment Entry", r["payment_entry"])
		self.assertEqual(pe.docstatus, 1)
		self.assertEqual(pe.mode_of_payment, MODE)
		self.assertEqual(flt(pe.paid_amount), flt(r["rounded_total"] or r["grand_total"]))
		self.assertEqual(flt(frappe.db.get_value("Sales Order", r["sales_order"], "advance_paid")), flt(pe.paid_amount))

	def test_pay_later_makes_none(self):
		r = self.bill(None)
		self.assertFalse(r["payment_entry"])
		self.assertFalse(r["mode_of_payment"])

	def test_cancel_cancels_the_payment(self):
		r = self.bill(MODE)
		doc = frappe.get_doc("Quick Entry", r["name"])
		doc.cancel()
		self.assertEqual(frappe.db.get_value("Payment Entry", r["payment_entry"], "docstatus"), 2)
		self.assertEqual(frappe.db.get_value("Sales Order", r["sales_order"], "docstatus"), 2)

	def test_mode_without_account_is_refused(self):
		self.assertRaises(frappe.ValidationError, self.bill, NO_ACCOUNT_MODE)
