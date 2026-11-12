# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Fill the new Company field of existing Item Groups.

- one company in the group's Item Group Defaults: that company;
- a site with a single company: that company for every group still empty.

The top-level group (All Item Groups) stays shared. Groups linked to several
companies stay empty. Nothing already filled in is changed.
"""

import frappe


def execute():
	from quick_billing.install import make_custom_fields

	make_custom_fields()
	if not frappe.db.has_column("Item Group", "company"):
		return
	for name, company in frappe.db.sql(
		"""
		select parent, min(company) from `tabItem Default`
		where parenttype = 'Item Group' and coalesce(company, '') != ''
		group by parent having count(distinct company) = 1
		"""
	):
		frappe.db.sql(
			"""update `tabItem Group` set company = %s
			where name = %s and coalesce(company, '') = '' and lft > 1""",
			(company, name),
		)
	companies = frappe.get_all("Company", pluck="name")
	if len(companies) == 1:
		frappe.db.sql(
			"""update `tabItem Group` g set g.company = %s
			where coalesce(g.company, '') = '' and g.lft > 1
			and not exists (select 1 from `tabItem Default` d
				where d.parent = g.name and d.parenttype = 'Item Group' and coalesce(d.company, '') != '')""",
			companies[0],
		)
