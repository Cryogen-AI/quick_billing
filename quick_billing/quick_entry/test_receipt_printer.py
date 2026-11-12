# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Receipt text for RawBT printing (Print Method)."""

import frappe
from frappe.tests.utils import FrappeTestCase

from quick_billing import receipt_printer as rp


def _company():
	return frappe.db.get_value("Company", {}, "name", order_by="creation asc")


class TestReceiptPrinter(FrappeTestCase):
	def _check_width(self, text, width):
		big = False
		for line in text.split("\n"):
			lead = line[: len(line) - len(line.lstrip("\x1b\x1d@aE!\x00\x01\x11"))]
			if rp.BIG_OFF in lead:
				big = False
			if rp.BIG in line:
				big = True
			shown = rp.visible(line)
			self.assertLessEqual(len(shown), width // 2 if big and shown else width, shown)

	def test_sales_receipt(self):
		doc = frappe.get_doc(
			{
				"doctype": "Sales Invoice",
				"name": "TEST-RECEIPT-1",
				"company": _company(),
				"customer": "Walk-in",
				"customer_name": "Walk-in",
				"creation": frappe.utils.now(),
				"items": [
					{"item_name": "Basmati Rice 5kg with a long name that wraps", "qty": 2, "uom": "Nos", "rate": 520, "amount": 1040},
					{"item_name": "Paper Bag", "qty": 3, "uom": "Nos", "rate": 5, "amount": 15},
				],
				"total": 1055,
				"net_total": 1055,
				"grand_total": 1055,
				"rounded_total": 1055,
				"outstanding_amount": 55,
			}
		)
		for i, row in enumerate(doc.items, 1):
			row.idx = i
		for width in (32, 48):
			text = rp.sales_receipt(doc, width)
			self.assertTrue(text.startswith(rp.INIT))
			self.assertTrue(text.endswith(rp.CUT))
			shown = rp.visible(text)
			self.assertIn("TEST-RECEIPT-1", shown)
			self.assertIn("1,055.00", shown)
			self.assertIn("Balance Due", shown)
			self.assertIn("2 Nos x 520.00", shown)
			self.assertNotIn("\n\n\n" + "-", shown)  # no stray empty lines from commands
			self._check_width(text, width)
		self.assertIsNone(rp.receipt_for(frappe._dict(doctype="Stock Entry")))

	def test_payment_receipt(self):
		doc = frappe.get_doc(
			{
				"doctype": "Payment Entry",
				"name": "TEST-PAY-1",
				"company": _company(),
				"payment_type": "Receive",
				"party_type": "Customer",
				"party": "Walk-in",
				"party_name": "Walk-in",
				"mode_of_payment": "Cash",
				"paid_amount": 500,
				"creation": frappe.utils.now(),
				"references": [{"reference_doctype": "Sales Invoice", "reference_name": "SINV-1", "allocated_amount": 500}],
			}
		)
		text = rp.receipt_for(doc, 32)
		shown = rp.visible(text)
		self.assertIn("RECEIPT", shown)
		self.assertIn("SINV-1", shown)
		self.assertIn("500.00", shown)
		self._check_width(text, 32)

	def test_print_defaults(self):
		self.assertEqual(rp.print_defaults(None), {"print_method": "Print Screen", "receipt_width": "80 mm"})
		self.assertEqual(rp.print_defaults(frappe._dict(print_method="Bogus"))["print_method"], "Print Screen")
		self.assertEqual(rp.columns(frappe._dict(receipt_width="58 mm")), 32)
