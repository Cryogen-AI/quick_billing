# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Shared fixtures of the Quick Counter tests (a company, its warehouses, items
and Quick Entry Settings)."""

import frappe

GROUP = "BC Dairy"
SUPPLIER_GROUP = "BC Suppliers"


def test_company():
	return frappe.db.get_value("Company", {}, "name", order_by="creation asc")


def _leaf_warehouse(company, name):
	abbr = frappe.db.get_value("Company", company, "abbr")
	full = f"{name} - {abbr}"
	if not frappe.db.exists("Warehouse", full):
		frappe.get_doc(
			{
				"doctype": "Warehouse",
				"warehouse_name": name,
				"company": company,
				"parent_warehouse": f"All Warehouses - {abbr}",
			}
		).insert(ignore_permissions=True)
	return full


def _item(code, name, uom="Nos", serial=None, sales=0, purchase=1, rate=0):
	if frappe.db.exists("Item", code):
		return code
	doc = frappe.get_doc(
		{
			"doctype": "Item",
			"item_code": code,
			"item_name": name,
			"item_group": GROUP,
			"stock_uom": uom,
			"is_stock_item": 1,
			"is_sales_item": sales,
			"is_purchase_item": purchase,
			"has_serial_no": 1 if serial else 0,
			"serial_no_series": serial or None,
			"valuation_rate": rate,
		}
	)
	doc.insert(ignore_permissions=True)
	return code


def make_fixtures(company):
	# ERPNext v16: serial numbers must be activated in Stock Settings.
	if frappe.get_meta("Stock Settings").has_field("enable_serial_and_batch_no_for_item"):
		frappe.db.set_single_value("Stock Settings", "enable_serial_and_batch_no_for_item", 1)
	for doctype, name, parent in (
		("Item Group", GROUP, "All Item Groups"),
		("Supplier Group", SUPPLIER_GROUP, "All Supplier Groups"),
	):
		if not frappe.db.exists(doctype, name):
			field = frappe.scrub(doctype)
			frappe.get_doc(
				{"doctype": doctype, f"{field}_name": name, f"parent_{field}": parent, "is_group": 0}
			).insert(ignore_permissions=True)
	# The test group is shared by both companies (a migrate patch may have given it one).
	if frappe.db.get_value("Item Group", GROUP, "company"):
		frappe.db.set_value("Item Group", GROUP, "company", None)
	main = _leaf_warehouse(company, "BC Counter")
	raw = _leaf_warehouse(company, "BC Raw")
	if not frappe.db.exists("Customer", "BC Walk-in"):
		frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": "BC Walk-in",
				"customer_group": frappe.db.get_value("Customer Group", {"is_group": 0}, "name"),
				"whatsapp_number": "919800000001",
			}
		).insert(ignore_permissions=True)
	_item("BC-MILK", "BC Milk Can", serial="BCMILK-.####", rate=1000)
	_item("BC-BOTTLE", "BC Bottle 500ml", serial="BCBTL-.#####", rate=5)
	_item("BC-CULTURE", "BC Curd Culture", uom="Kg", rate=200)
	_item("BC-CURD", "BC Curd 500ml", serial="BCCURD-.#####", sales=1, purchase=0)
	for code, rate in (("BC-CURD", 60),):
		if not frappe.db.exists("Item Price", {"item_code": code, "price_list": "Standard Selling"}):
			frappe.get_doc(
				{
					"doctype": "Item Price",
					"item_code": code,
					"price_list": "Standard Selling",
					"price_list_rate": rate,
				}
			).insert(ignore_permissions=True)

	if frappe.db.exists("Quick Entry Settings", company):
		settings = frappe.get_doc("Quick Entry Settings", company)
	else:
		settings = frappe.new_doc("Quick Entry Settings")
		settings.company = company
	settings.update(
		{
			"warehouse": main,
			"default_customer": "BC Walk-in",
			"price_list": "Standard Selling",
			"customer_group": frappe.db.get_value("Customer Group", {"is_group": 0}, "name"),
			"territory": frappe.db.get_value("Territory", {"is_group": 0}, "name"),
			"stock_uom": "Nos",
			"save_item_price": 1,
		}
	)
	settings.save(ignore_permissions=True)
	frappe.clear_document_cache("Quick Entry Settings", company)
	return main, raw
