# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Quick Counter: edit an item (name, group, price, barcode, tax, disabled).

bench --site <site> run-tests --module quick_billing.quick_entry.test_quick_counter_item_edit
"""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt

from quick_billing.quick_entry import setup
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe
from quick_billing.quick_entry.test_fixtures import make_fixtures, test_company
from quick_billing.quick_entry.test_quick_counter_company import make_item, other_company
from quick_billing.quick_entry.test_quick_counter_receipt_edit import counter_user

CASHIER = "qc-item-edit-cashier@example.com"
ITEM = "QCIE-ITEM"
OTHER_ITEM = "QCIE-THEIRS"


class TestQuickCounterItemEdit(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		setup.execute()
		cls.company = test_company()
		cls.main, _raw = make_fixtures(cls.company)
		counter_user(CASHIER, setup.COUNTER_PROFILE)
		frappe.db.commit()  # nosemgrep

	def setUp(self):
		frappe.set_user("Administrator")
		make_item(ITEM, self.company)
		make_item(OTHER_ITEM, other_company(self.company))
		frappe.set_user(CASHIER)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def save(self, **values):
		return qe.update_item({"company": self.company, "item_code": ITEM, "item_name": ITEM, **values})

	def selling_price(self):
		settings = frappe.get_cached_doc("Quick Entry Settings", self.company)
		price = qe._general_price(ITEM, qe.selling_price_list(settings))
		return flt(price.price_list_rate) if price else None

	def test_edit(self):
		it = qe.get_item(self.company, ITEM)
		self.assertEqual(it["item_name"], ITEM)

		self.save(item_name="QCIE Renamed", rate=42, barcode="QCIE-BC-1")
		frappe.set_user("Administrator")
		self.assertEqual(frappe.db.get_value("Item", ITEM, "item_name"), "QCIE Renamed")
		self.assertEqual(frappe.db.get_value("Item", ITEM, "modified_by"), CASHIER)
		self.assertEqual(frappe.db.get_value("Item Barcode", {"parent": ITEM}, "barcode"), "QCIE-BC-1")
		self.assertEqual(self.selling_price(), 42)

		frappe.set_user(CASHIER)
		self.save(rate=45, barcode="")
		frappe.set_user("Administrator")
		self.assertEqual(self.selling_price(), 45)
		self.assertFalse(frappe.db.exists("Item Barcode", {"parent": ITEM}))

	def test_disable(self):
		self.save(disabled=1)
		self.assertEqual(frappe.db.get_value("Item", ITEM, "disabled"), 1)
		self.assertRaises(
			frappe.ValidationError,
			qe.make_entry,
			{
				"entry_type": "Billing",
				"company": self.company,
				"items": [{"item_code": ITEM, "qty": 1, "rate": 5}],
			},
		)

	def test_checks(self):
		self.assertRaises(frappe.ValidationError, self.save, item_name="")
		self.assertRaises(
			frappe.ValidationError,
			qe.update_item,
			{"company": self.company, "item_code": OTHER_ITEM, "item_name": "X"},
		)
		frappe.set_user("Administrator")
		other = frappe.get_doc("Item", OTHER_ITEM)
		other.append("barcodes", {"barcode": "QCIE-TAKEN"})
		other.save(ignore_permissions=True)
		frappe.set_user(CASHIER)
		self.assertRaises(frappe.ValidationError, self.save, barcode="QCIE-TAKEN")
