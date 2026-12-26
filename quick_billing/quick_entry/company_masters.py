# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Master data per company, for Quick Counter and Business Counter.

Items, customers, suppliers and item groups are shared by all companies in
ERPNext. The counters show, pick and accept only the selected company's:
see company_condition. *Show Shared Items* (Quick Entry Settings) decides
whether records linked to no company at all are shared by every company.
"""

import frappe
from frappe import _
from frappe.utils import cint

SETTINGS = "Quick Entry Settings"


# A master record belongs to a company through these child tables (or a
# Company field some sites add to the doctype).
COMPANY_TABLES = {
	"Item": "Item Default",  # Item > Item Defaults
	"Item Group": "Item Default",  # Item Group > Item Group Defaults
	"Customer": "Party Account",  # Customer > Accounts
	"Supplier": "Party Account",  # Supplier > Accounts
}
COMPANY_TABLE_FIELDS = {
	"Item": "item_defaults",
	"Item Group": "item_group_defaults",
	"Customer": "accounts",
	"Supplier": "accounts",
}


def company_condition(doctype, company, alias):
	"""SQL ` and (...)` keeping only the records of `doctype` that belong to `company`.

	Items, customers, suppliers and item groups are shared by all companies
	in ERPNext. One belongs to a company when its company table has a row for
	it: Item > Item Defaults (ERPNext adds one for the default company to a
	new item; the counter adds the counter's company), Item Group > Item Group
	Defaults, Customer / Supplier > Accounts -- or, on sites that added a
	Company field to the doctype, when that field is the company.

	An item also belongs to the company of its Item Group (Item Group >
	Company).

	Records linked to no company at all are shared by every company, unless
	*Show Shared Items* is off in the company's Quick Entry Settings.
	"""
	value = frappe.db.escape(company)
	table = COMPANY_TABLES[doctype]
	rows = f"`tab{table}` ct where ct.parent = {alias}.name and ct.parenttype = {frappe.db.escape(doctype)}"
	cond = f"exists (select 1 from {rows} and ct.company = {value})"
	shared = f"not exists (select 1 from {rows} and coalesce(ct.company, '') != '')"
	df = frappe.get_meta(doctype).get_field("company")
	if df and df.fieldtype == "Link" and df.options == "Company":
		cond = f"{alias}.company = {value} or {cond}"
		shared = f"coalesce({alias}.company, '') = '' and {shared}"
	if doctype == "Item" and _is_company_link("Item Group"):
		# An item also belongs to the company of its Item Group.
		group = f"select 1 from `tabItem Group` ig_c where ig_c.name = {alias}.item_group"
		cond = f"{cond} or exists ({group} and ig_c.company = {value})"
		shared = f"{shared} and not exists ({group} and coalesce(ig_c.company, '') != '')"
	if cint(frappe.db.get_value(SETTINGS, company, "show_shared_items")):
		cond = f"{cond} or ({shared})"
	return f" and ({cond})"


def _is_company_link(doctype):
	df = frappe.get_meta(doctype).get_field("company")
	return bool(df and df.fieldtype == "Link" and df.options == "Company")


def company_items(company, alias="i"):
	return company_condition("Item", company, alias)


def belongs_to(doctype, name, company):
	return bool(
		frappe.db.sql(
			f"select 1 from `tab{doctype}` m where m.name = %(name)s {company_condition(doctype, company, 'm')}",
			{"name": name},
		)
	)


def in_company(item_code, company):
	return belongs_to("Item", item_code, company)


def check_company(doctype, name, company):
	if name and not belongs_to(doctype, name, company):
		frappe.throw(
			_("{0} {1} is not linked to {2}. Add {2} to its {3} table to use it here.").format(
				_(doctype),
				frappe.bold(name),
				frappe.bold(company),
				_(frappe.get_meta(doctype).get_label(COMPANY_TABLE_FIELDS[doctype])),
			),
			title=_("Not This Company's {0}").format(_(doctype)),
		)


def link_company(doc, company):
	"""Link a new master record to the company (its company table)."""
	field = COMPANY_TABLE_FIELDS[doc.doctype]
	if not any(r.company == company for r in doc.get(field) or []):
		doc.append(field, {"company": company})
	df = doc.meta.get_field("company")
	if df and df.fieldtype == "Link" and df.options == "Company" and not doc.get("company"):
		doc.company = company


def default_party(party_type, company):
	"""The company's walk-in customer / default supplier (always usable)."""
	field = "default_customer" if party_type == "Customer" else "default_supplier"
	# default_supplier is a field of the Business Counter app: not on every site.
	if not company or not frappe.get_meta(SETTINGS).has_field(field):
		return None
	return frappe.db.get_value(SETTINGS, company, field)


def check_party(party_type, party, company):
	"""A customer / supplier the company may use: its own, shared, or its default one."""
	if party and company and party != default_party(party_type, company):
		check_company(party_type, party, company)


def find_item_by_name(item_name, company=None):
	"""An enabled Item (of `company`, when given) whose name or code is exactly `item_name`."""
	cond = company_items(company) if company else ""
	rows = frappe.db.sql(
		f"""select i.name from `tabItem` i
		where i.disabled = 0 and (i.item_name = %(name)s or i.name = %(name)s) {cond}
		order by (i.item_name = %(name)s) desc, i.creation asc limit 1""",
		{"name": item_name},
	)
	return rows[0][0] if rows else None


def free_name(doctype, name, company):
	"""`name`, or `name - ABBR` when another company's record already has it."""
	if not frappe.db.exists(doctype, name):
		return name
	alt = f"{name} - {frappe.get_cached_value('Company', company, 'abbr')}"
	if frappe.db.exists(doctype, alt):
		frappe.throw(_("{0} {1} already exists.").format(_(doctype), frappe.bold(alt)))
	return alt
