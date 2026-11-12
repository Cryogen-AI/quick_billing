// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

frappe.listview_settings["Quick Entry"] = {
	add_fields: ["entry_type", "docstatus", "whatsapp_status"],
	get_indicator(doc) {
		if (doc.docstatus === 2) return [__("Cancelled"), "red", "docstatus,=,2"];
		if (doc.docstatus === 0) return [__("Draft"), "gray", "docstatus,=,0"];
		if (doc.entry_type === "Stock Receipt") return [__("Received"), "blue", "entry_type,=,Stock Receipt"];
		return [__("Billed"), "green", "entry_type,=,Billing"];
	},
};
