# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Custom fields Quick Billing needs on ERPNext doctypes.

Other apps may define the same fields (Business Counter, the WhatsApp app),
so they are only created when missing -- never changed, never deleted on
uninstall: the data in them may belong to another app too.
"""

CUSTOM_FIELDS = {
	# Master data per company: an item group (and the items in it) belongs
	# to this company. Empty = shared by all companies.
	"Item Group": [
		{
			"fieldname": "company",
			"fieldtype": "Link",
			"options": "Company",
			"insert_after": "parent_item_group",
			"label": "Company",
			"in_standard_filter": 1,
			"in_list_view": 1,
			"search_index": 1,
			"description": "The company this item group and its items belong to. Empty = shared by all companies.",
		},
	],
	# The company a customer / supplier belongs to, to filter by. Empty =
	# shared by all companies (unless its Accounts table names companies).
	"Customer": [
		{
			"fieldname": "company",
			"fieldtype": "Link",
			"options": "Company",
			"insert_after": "customer_group",
			"label": "Company",
			"in_standard_filter": 1,
			"in_list_view": 1,
			"search_index": 1,
			"description": "The company this customer belongs to. Empty = shared by all companies.",
		},
		# The counter finds and creates customers by this number.
		{
			"fieldname": "whatsapp_number",
			"fieldtype": "Data",
			"options": "Phone",
			"insert_after": "customer_group",
			"label": "WhatsApp Number",
			"allow_in_quick_entry": 1,
			"search_index": 1,
		},
	],
	"Supplier": [
		{
			"fieldname": "company",
			"fieldtype": "Link",
			"options": "Company",
			"insert_after": "supplier_group",
			"label": "Company",
			"in_standard_filter": 1,
			"in_list_view": 1,
			"search_index": 1,
			"description": "The company this supplier belongs to. Empty = shared by all companies.",
		},
	],
}
