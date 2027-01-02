// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

// Quick Entry: bill a customer (Sales Order) or receive stock (Material
// Receipt) from one screen. Defaults come from the company's Quick Entry
// Settings; the documents are created on Submit.

const QE_API = "quick_billing.quick_entry.doctype.quick_entry.quick_entry";

frappe.ui.form.on("Quick Entry", {
	setup(frm) {
		frm.set_query("warehouse", () => ({
			filters: { company: frm.doc.company, is_group: 0 },
		}));
		frm.set_query("mode_of_payment", () => ({ filters: { enabled: 1 } }));
		frm.set_query("item_group", "items", () => ({ filters: { is_group: 0 } }));
		frm.set_query("item_tax_template", "items", () => ({
			filters: { company: frm.doc.company },
		}));
		frm.set_query("item_code", "items", () => ({
			query: `${QE_API}.search_items`,
			filters: {
				entry_type: frm.doc.entry_type,
				company: frm.doc.company,
				warehouse: frm.doc.warehouse,
			},
		}));
	},

	onload(frm) {
		if (frm.is_new() && !frm.doc.company) {
			frm.set_value("company", frappe.defaults.get_user_default("Company"));
		} else if (frm.is_new()) {
			frm.events.load_defaults(frm);
		}
	},

	refresh(frm) {
		frm.events.set_labels(frm);
		if (frm.doc.docstatus !== 1) return;

		if (frm.doc.sales_order) {
			frm.add_custom_button(__("Sales Order"), () =>
				frappe.set_route("Form", "Sales Order", frm.doc.sales_order)
			, __("View"));
		}
		if (frm.doc.stock_entry) {
			frm.add_custom_button(__("Stock Entry"), () =>
				frappe.set_route("Form", "Stock Entry", frm.doc.stock_entry)
			, __("View"));
		}
		if (frm.doc.sales_order || frm.doc.stock_entry) {
			frm.add_custom_button(__("Print Bill"), () =>
				window.open(
					`/api/method/${QE_API}.download_bill_pdf?name=${encodeURIComponent(frm.doc.name)}`,
					"_blank"
				)
			);
		}
		// Only when an app that sends bills (WhatsApp ...) is installed.
		if (frm.doc.sales_order && frm.doc.whatsapp_number && frappe.boot.quick_billing_can_send_bill) {
			frm.add_custom_button(__("Send on WhatsApp"), () =>
				frappe
					.call({ method: `${QE_API}.resend_whatsapp`, args: { name: frm.doc.name } })
					.then(() => {
						frappe.show_alert({ message: __("Queued for WhatsApp"), indicator: "green" });
						frm.reload_doc();
					})
			);
		}
		frm.add_custom_button(__("New Entry"), () => {
			frappe.new_doc("Quick Entry", {
				entry_type: frm.doc.entry_type,
				company: frm.doc.company,
			});
		});
	},

	company(frm) {
		frm.events.load_defaults(frm);
	},

	entry_type(frm) {
		frm.events.set_labels(frm);
		if (frm.doc.entry_type === "Billing" && !frm.doc.customer) {
			frm.events.load_defaults(frm);
		}
		// Rates mean selling price for a bill and cost for a receipt.
		(frm.doc.items || []).forEach((row) => {
			if (row.item_code) frm.events.fetch_item(frm, row.doctype, row.name);
		});
	},

	customer(frm) {
		if (!frm.doc.customer) return;
		frappe
			.call({
				method: `${QE_API}.get_customer_details`,
				args: { customer: frm.doc.customer, company: frm.doc.company },
			})
			.then(({ message }) => {
				frm.set_value("whatsapp_number", (message && message.whatsapp_number) || "");
			});
		// The customer may have prices of its own.
		(frm.doc.items || []).forEach((row) => {
			if (row.item_code) frm.events.fetch_item(frm, row.doctype, row.name);
		});
	},

	load_defaults(frm) {
		if (!frm.doc.company || frm.doc.docstatus !== 0) return;
		frappe
			.call({ method: `${QE_API}.get_defaults`, args: { company: frm.doc.company } })
			.then(({ message }) => {
				if (!message || !message.configured) {
					frm.dashboard.set_headline_alert(
						__("Quick Entry is not set up for {0}. {1}", [
							frm.doc.company.bold(),
							`<a href="/app/quick-entry-settings/new?company=${encodeURIComponent(
								frm.doc.company
							)}">${__("Create Quick Entry Settings")}</a>`,
						]),
						"orange"
					);
					return;
				}
				frm.dashboard.clear_headline();
				frm._qe_item_group = message.item_group;
				frm._qe_item_tax_template = message.item_tax_template;
				frm.set_value("warehouse", message.warehouse);
				if (frm.doc.entry_type === "Billing" && !frm.doc.customer && message.customer) {
					frm.set_value("customer", message.customer);
				}
				// The bill's tax template always comes from Quick Entry Settings.
				frm.set_value("taxes_and_charges", message.taxes_and_charges || "");
				if (frm.is_new()) frm.set_value("send_on_whatsapp", message.send_on_whatsapp);
			});
	},

	set_labels(frm) {
		const receipt = frm.doc.entry_type === "Stock Receipt";
		frm.fields_dict.items.grid.update_docfield_property(
			"rate",
			"label",
			receipt ? __("Cost Rate") : __("Selling Rate")
		);
		frm.toggle_display("whatsapp_number", !receipt);
		frm.toggle_display("send_on_whatsapp", !receipt && !!frappe.boot.quick_billing_can_send_bill);
		frm.fields_dict.items.grid.refresh();
	},

	fetch_item(frm, cdt, cdn) {
		const row = locals[cdt][cdn];
		if (!row.item_code) return;
		frappe
			.call({
				method: `${QE_API}.get_item_details`,
				args: {
					item_code: row.item_code,
					company: frm.doc.company,
					entry_type: frm.doc.entry_type,
					warehouse: frm.doc.warehouse,
					customer: frm.doc.entry_type === "Billing" ? frm.doc.customer : null,
				},
			})
			.then(({ message }) => {
				if (!message) return;
				frappe.model.set_value(cdt, cdn, {
					item_name: message.item_name,
					uom: message.uom,
					rate: message.rate,
				});
			});
	},

	calculate(frm) {
		let qty = 0;
		let total = 0;
		(frm.doc.items || []).forEach((row) => {
			row.amount = flt(row.qty) * flt(row.rate);
			qty += flt(row.qty);
			total += row.amount;
		});
		frm.refresh_field("items");
		frm.set_value({ total_qty: qty, total: total });
	},
});

frappe.ui.form.on("Quick Entry Item", {
	items_add(frm, cdt, cdn) {
		if (frm._qe_item_group) frappe.model.set_value(cdt, cdn, "item_group", frm._qe_item_group);
		if (frm._qe_item_tax_template) {
			frappe.model.set_value(cdt, cdn, "item_tax_template", frm._qe_item_tax_template);
		}
	},
	item_code(frm, cdt, cdn) {
		frm.events.fetch_item(frm, cdt, cdn);
	},
	qty(frm) {
		frm.events.calculate(frm);
	},
	rate(frm) {
		frm.events.calculate(frm);
	},
	items_remove(frm) {
		frm.events.calculate(frm);
	},
});
