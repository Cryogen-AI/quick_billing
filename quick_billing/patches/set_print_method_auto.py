# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Print Method came in as "Print Screen" (the browser's print window, which
offers "Save as PDF" on Android): move every company to "Auto" -- RawBT on
Android, direct printing on PCs -- so bills print without that window."""

import frappe


def execute():
	doctype = "Quick Entry Settings"
	if not frappe.db.has_column(doctype, "print_method"):
		return
	frappe.db.sql(
		f"""update `tab{doctype}` set print_method = 'Auto'
		where coalesce(print_method, '') in ('', 'Print Screen')"""
	)
