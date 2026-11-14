// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

// One Quick Entry Settings per company (the record is named after it).

frappe.ui.form.on("Quick Entry Settings", {
	setup(frm) {
		const by_company = (extra) => () => ({
			filters: Object.assign({ company: frm.doc.company }, extra || {}),
		});
		frm.set_query("warehouse", by_company({ is_group: 0 }));
		frm.set_query("difference_account", by_company({ is_group: 0 }));
		frm.set_query("taxes_and_charges", by_company());
		frm.set_query("item_tax_template", by_company());
		frm.set_query("default_mode_of_payment", () => ({ filters: { enabled: 1 } }));
		frm.set_query("price_list", () => ({ filters: { selling: 1, enabled: 1 } }));
		frm.set_query("customer_group", () => ({ filters: { is_group: 0 } }));
		frm.set_query("territory", () => ({ filters: { is_group: 0 } }));
		frm.set_query("counter_print_format", () => ({
			filters: { doc_type: "Sales Order", disabled: 0 },
		}));
	},

	refresh(frm) {
		frm.toggle_enable("company", frm.is_new());
		if (!frm.is_new()) {
			frm.add_custom_button(__("New Quick Entry"), () =>
				frappe.new_doc("Quick Entry", { company: frm.doc.company })
			);
		}
	},
});
