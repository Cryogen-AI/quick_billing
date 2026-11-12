# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_field

from quick_billing.custom_fields import CUSTOM_FIELDS

APP = "quick_billing"


def before_install():
	take_over_modules()
	before_migrate()


def before_migrate():
	# Roles first, so the Quick Entry permissions that name them are valid
	# when the doctypes are synced.
	from quick_billing.quick_entry.setup import make_roles

	_step("roles", make_roles)


def after_migrate():
	_step("custom fields", make_custom_fields)
	make_roles_and_profiles()


def _step(label, fn):
	"""Run one of this app's install / migrate steps; on failure print the
	full traceback to the migrate output (Frappe Cloud's job log shows only
	that), log it, and raise -- so the cause is visible, not just "failed"."""
	try:
		fn()
	except Exception:
		traceback = frappe.get_traceback()
		print(f"\nERROR ({APP}): {label} failed:\n{traceback}", flush=True)
		frappe.log_error(title=f"{APP}: {label} failed during migrate", message=traceback)
		raise


def take_over_modules():
	"""The Quick Entry module used to ship inside another app (cryogen_whatsapp).

	Its Module Def still names that app, and installing this app would fail
	on the duplicate. Drop the row; Frappe makes it again for this app right
	after before_install. The DocTypes, their data and the pages stay as they
	are: the same files now come from this app.
	"""
	for module in frappe.get_module_list(APP):
		owner = frappe.db.get_value("Module Def", module, "app_name")
		if owner and owner != APP:
			print(f"{APP}: taking over module {module} from {owner}", flush=True)
			frappe.db.delete("Module Def", {"name": module})
	frappe.clear_cache()


def make_roles_and_profiles():
	from quick_billing.quick_entry import setup

	try:
		setup.execute()
	except Exception:
		# Don't fail the whole migrate over roles, but say so on the console
		# (with the reason): an Error Log alone goes unnoticed.
		traceback = frappe.get_traceback()
		frappe.log_error(title="Quick Billing: could not create roles", message=traceback)
		print(
			f"\nWARNING ({APP}): roles / role profiles / Customer permissions were not set up. "
			f"See Error Log 'Quick Billing: could not create roles'.\n{traceback}",
			flush=True,
		)


def make_custom_fields():
	"""Create the fields this app needs that no app has made yet (see custom_fields.py)."""
	for doctype, fields in CUSTOM_FIELDS.items():
		if not frappe.db.exists("DocType", doctype):
			continue
		meta = frappe.get_meta(doctype)
		for df in fields:
			if meta.has_field(df["fieldname"]) or frappe.db.exists(
				"Custom Field", {"dt": doctype, "fieldname": df["fieldname"]}
			):
				continue
			create_custom_field(doctype, df, ignore_validate=True)
		frappe.clear_cache(doctype=doctype)
