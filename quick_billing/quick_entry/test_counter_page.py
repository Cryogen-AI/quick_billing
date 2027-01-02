# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Quick Counter page: item list, dashboard, Sales tab, settings, supplier on receipts.

bench --site <site> run-tests --module quick_billing.quick_entry.test_counter_page
"""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import add_days, flt, getdate, nowdate

from quick_billing.quick_entry import counter_page as page
from quick_billing.quick_entry import setup
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import make_fixtures, test_company
from quick_billing.quick_entry.test_quick_counter_company import make_item

ITEM = "QCPAGE-ITEM"
BARCODE = "QCPAGE-8901"


class TestCounterPage(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		setup.execute()
		cls.company = test_company()
		make_fixtures(cls.company)
		make_item(ITEM, cls.company)
		if not frappe.db.exists("Item Barcode", {"barcode": BARCODE}):
			item = frappe.get_doc("Item", ITEM)
			item.append("barcodes", {"barcode": BARCODE})
			item.save(ignore_permissions=True)
		frappe.db.commit()  # nosemgrep

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def entry(self, entry_type="Billing", qty=2, rate=50, **more):
		return qe.make_entry(
			{
				"entry_type": entry_type,
				"company": self.company,
				"items": [{"item_code": ITEM, "qty": qty, "rate": rate}],
				**more,
			}
		)

	def supplier(self):
		group = frappe.db.get_value("Supplier Group", {"is_group": 0}, "name")
		return (
			frappe.get_doc({"doctype": "Supplier", "supplier_name": "QCPAGE Farm", "supplier_group": group})
			.insert(ignore_permissions=True)
			.name
		)

	def test_catalog_finds_by_name_and_barcode(self):
		by_name = page.get_catalog(self.company, "Billing", ITEM)
		self.assertIn(ITEM, [r.item_code for r in by_name["rows"]])
		self.assertFalse(by_name["exact"])
		by_code = page.get_catalog(self.company, "Billing", BARCODE)
		self.assertEqual([r.item_code for r in by_code["rows"]], [ITEM])
		self.assertTrue(by_code["exact"])

	def test_receipt_keeps_supplier_and_adds_stock(self):
		before = page.get_catalog(self.company, "Stock Receipt", BARCODE)["rows"][0].available_qty
		supplier = self.supplier()
		r = self.entry("Stock Receipt", 7, 30, supplier=supplier, supplier_invoice_no="INV-9")
		bill = qe.get_bill(r["name"])
		self.assertEqual((bill["supplier"], bill["supplier_invoice_no"]), (supplier, "INV-9"))
		self.assertIn("INV-9", frappe.db.get_value("Stock Entry", r["stock_entry"], "remarks"))
		after = page.get_catalog(self.company, "Stock Receipt", BARCODE)["rows"][0].available_qty
		self.assertEqual(flt(after - before), 7)

	def test_future_receipt_is_refused(self):
		with self.assertRaises(frappe.ValidationError):
			self.entry("Stock Receipt", 1, 30, posting_date=add_days(nowdate(), 1))

	def test_dashboard_and_sales_agree(self):
		today = nowdate()
		before = qe.get_sales_summary(self.company, today, today)["totals"]
		self.entry()
		totals = qe.get_sales_summary(self.company, today, today)["totals"]
		self.assertEqual(totals["bills"], before["bills"] + 1)
		self.assertEqual(flt(totals["amount"] - before["amount"], 2), 100)
		for period in ("today", "week", "month", "last_month", "year"):
			d = page.get_dashboard(self.company, period)
			s = qe.get_sales_summary(self.company, d["from_date"], d["to_date"])["totals"]
			self.assertEqual(d["totals"]["bills"], s["bills"])
			self.assertAlmostEqual(d["totals"]["amount"], flt(s["amount"]), 2)
			self.assertAlmostEqual(sum(p["amount"] for p in d["series"]), flt(s["amount"]), 2)
			self.assertAlmostEqual(sum(m.amount for m in d["payment_modes"]), flt(s["grand_total"]), 2)

	def test_periods_compare_equal_days(self):
		dates = [str(d) for d in page.dashboard_period("month", getdate("2026-03-31"))]
		self.assertEqual(dates, ["2026-03-01", "2026-03-31", "2026-02-01", "2026-02-28"])
		dates = [str(d) for d in page.dashboard_period("last_month", getdate("2026-01-15"))]
		self.assertEqual(dates, ["2025-12-01", "2025-12-31", "2025-11-01", "2025-11-30"])

	def test_sales_filters_and_export(self):
		name = self.entry()["name"]
		rows = page.list_sales(self.company, item_code=ITEM, mode_of_payment="Pay Later")["rows"]
		self.assertIn(name, [r.name for r in rows])
		page.export_sales(self.company, item_code=ITEM)
		self.assertIn(name, frappe.local.response.filecontent)

	def test_settings_are_checked(self):
		saved = page.save_counter_settings(self.company, {"low_stock_qty": 3, "receipt_width": "58 mm"})
		self.assertEqual((saved["low_stock_qty"], saved["receipt_width"]), (3, "58 mm"))
		for bad in ({"low_stock_qty": -1}, {"print_method": "Fax"}):
			with self.assertRaises(frappe.ValidationError):
				page.save_counter_settings(self.company, bad)
