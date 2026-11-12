# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Fill the new Company field of existing Customers and Suppliers.

- one company in the record's Accounts table: that company;
- a site with a single company: that company for every record still empty.

Records linked to several companies stay empty (the counters then go by
their Accounts table). Nothing already filled in is changed.
"""

import frappe


def execute():
	# Custom fields are made in after_migrate, after the patches: make them now.
	from quick_billing.install import make_custom_fields

	make_custom_fields()
	companies = frappe.get_all("Company", pluck="name")
	for party_type in ("Customer", "Supplier"):
		if not frappe.db.has_column(party_type, "company"):
			continue
		for name, company in frappe.db.sql(
			"""
			select parent, min(company) from `tabParty Account`
			where parenttype = %s and coalesce(company, '') != ''
			group by parent having count(distinct company) = 1
			""",
			party_type,
		):
			frappe.db.sql(
				f"update `tab{party_type}` set company = %s where name = %s and coalesce(company, '') = ''",
				(company, name),
			)
		if len(companies) == 1:
			frappe.db.sql(
				f"""update `tab{party_type}` p set p.company = %s
				where coalesce(p.company, '') = ''
				and not exists (select 1 from `tabParty Account` pa
					where pa.parent = p.name and pa.parenttype = %s and coalesce(pa.company, '') != '')""",
				(companies[0], party_type),
			)
