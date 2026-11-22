// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

// Quick Counter: a simple till screen on top of the Quick Entry doctype.
// Scan or search items, adjust qty / rate, press Submit. Billing makes a
// Sales Order (and can WhatsApp the bill); Stock Receipt makes a Material
// Receipt. Everything is validated and created by Quick Entry itself.
// Bills show their taxes (GST ...) as ERPNext works them out, and print on
// the counter's receipt format. Lists and pickers follow the user's User
// Permissions (Company, Customer, Item Group ...).

const QC_API = "quick_billing.quick_entry.doctype.quick_entry.quick_entry";

frappe.pages["quick-counter"].on_page_load = function (wrapper) {
	wrapper.quick_counter = new QuickCounter(wrapper);
};

frappe.pages["quick-counter"].on_page_show = function (wrapper) {
	const qc = wrapper.quick_counter;
	if (qc) setTimeout(() => qc.focus_search(), 200);
};

class QuickCounter {
	constructor(wrapper) {
		this.page = frappe.ui.make_app_page({
			parent: wrapper,
			title: __("Quick Counter"),
			single_column: true,
		});
		this.mode = "Billing";
		this.cart = [];
		this.defaults = {};
		this.busy = false;

		// No buttons in the page head (Bill / Submit, Clear, ⋯ menu): the page has its own.
		$(this.page.wrapper).find(".page-head .page-actions").addClass("hidden");

		this.render();
		this.make_controls();
		this.bind();
		this.set_mode("Billing");
		this.init_company();
	}

	// -----------------------------------------------------------------
	// Layout
	// -----------------------------------------------------------------

	render() {
		$(this.page.main).html(`
			<div class="qc">
				<div class="qc-bar">
					<div class="qc-mode" role="tablist">
						<button class="qc-mode-btn" data-mode="Billing" role="tab">
							${frappe.utils.icon("sell", "sm")} ${__("Billing")}
						</button>
						<button class="qc-mode-btn" data-mode="Stock Receipt" role="tab">
							${frappe.utils.icon("stock", "sm")} ${__("Stock Receipt")}
						</button>
						<button class="qc-mode-btn" data-mode="Stock" role="tab">
							${frappe.utils.icon("list", "sm")} ${__("Stock")}
						</button>
						<button class="qc-mode-btn" data-mode="Sales" role="tab">
							${frappe.utils.icon("chart", "sm")} ${__("Sales")}
						</button>
						<button class="qc-mode-btn qc-manager-only" data-mode="Manage" role="tab">
							${frappe.utils.icon("setting-gear", "sm")} ${__("Manage")}
						</button>
					</div>
					<div class="qc-company"></div>
				</div>

				<div class="qc-grid">
					<section class="qc-card qc-main">
						<div class="qc-edit-banner"></div>
						<div class="qc-search">
							<div class="qc-search-control"></div>
							<button class="btn btn-default qc-new-item">
								${frappe.utils.icon("add", "sm")}
								<span class="qc-new-item-text">${__("New Item")}</span>
							</button>
						</div>
						<div class="qc-table">
							<div class="qc-row qc-head">
								<span>${__("Item")}</span>
								<span class="qc-c">${__("Qty")}</span>
								<span class="qc-r qc-rate-label">${__("Rate")}</span>
								<span class="qc-r">${__("Amount")}</span>
								<span></span>
							</div>
							<div class="qc-lines"></div>
							<div class="qc-empty">
								<div class="qc-empty-icon">${frappe.utils.icon("search", "lg")}</div>
								<div>${__("Scan a barcode or search an item to start")}</div>
								<div class="qc-hint qc-new-item-hint">${__(
									"Not in the list? Use New Item — it's created when you submit."
								)}</div>
							</div>
						</div>
					</section>

					<aside class="qc-card qc-side">
						<div class="qc-side-fields">
							<div class="qc-billing-only">
								<div class="qc-label">${__("Customer")}</div>
								<div class="qc-customer-row">
									<div class="qc-customer"></div>
									<button class="btn btn-default qc-new-customer" title="${__("New Customer")}"
										aria-label="${__("New Customer")}">${frappe.utils.icon("add", "sm")}</button>
								</div>
								<div class="qc-label">${__("WhatsApp Number")}</div>
								<div class="qc-whatsapp"></div>
								<div class="qc-pay-wrap">
									<div class="qc-label">${__("Payment")}</div>
									<div class="qc-pay-modes" role="radiogroup" aria-label="${__("Mode of Payment")}"></div>
								</div>
							</div>
							<div class="qc-warehouse"></div>
						</div>

						<div class="qc-side-pay">
							<div class="qc-totals">
								<div><span>${__("Items")}</span><b class="qc-count">0</b></div>
								<div><span>${__("Total Qty")}</span><b class="qc-qty">0</b></div>
								<div class="qc-tax-lines"></div>
								<div class="qc-grand">
									<span class="qc-total-label">${__("Total")}</span>
									<b class="qc-total">0</b>
								</div>
								<div class="qc-hint qc-tax-hint"></div>
							</div>

							<button class="btn btn-primary btn-lg qc-submit qc-submit-main"></button>
							<button type="button" class="btn btn-default qc-clear-cart" title="${__("Remove everything from this bill")}">${frappe.utils.icon("close", "sm")}
								<span>${__("Clear")}</span></button>
							<div class="qc-hint qc-c qc-kbd-hint">${__("Ctrl + Enter to submit")}</div>

							<div class="qc-result"></div>
						</div>
					</aside>
				</div>

				<section class="qc-sales">
					<div class="qc-card qc-sales-filters">
						<div class="qc-sales-dates">
							<label>
								<span class="qc-label">${__("From")}</span>
								<input type="date" class="form-control qc-sales-from">
							</label>
							<label>
								<span class="qc-label">${__("To")}</span>
								<input type="date" class="form-control qc-sales-to">
							</label>
						</div>
						<div class="qc-sales-quick">
							${[
								["today", __("Today")],
								["yesterday", __("Yesterday")],
								["week", __("This Week")],
								["month", __("This Month")],
								["30", __("Last 30 Days")],
							]
								.map(([k, l]) => `<button class="btn btn-default btn-sm qc-range" data-range="${k}">${l}</button>`)
								.join("")}
						</div>
					</div>

					<div class="qc-sales-stats">
						<div class="qc-card qc-stat"><span>${__("Bills")}</span><b class="qc-s-bills">0</b></div>
						<div class="qc-card qc-stat"><span>${__("Items Sold")}</span><b class="qc-s-items">0</b></div>
						<div class="qc-card qc-stat"><span>${__("Total Qty")}</span><b class="qc-s-qty">0</b></div>
						<div class="qc-card qc-stat qc-stat-main">
							<span>${__("Sales Amount")}</span><b class="qc-s-amount">0</b>
							<small class="qc-hint qc-s-grand"></small>
						</div>
					</div>

					<div class="qc-sales-grid">
						<div class="qc-card qc-sales-card">
							<div class="qc-sales-title">${__("Sales by Date")}</div>
							<div class="qc-srow qc-shead qc-sdate-row">
								<span>${__("Date")}</span><span class="qc-r">${__("Bills")}</span>
								<span class="qc-r">${__("Qty")}</span><span class="qc-r">${__("Amount")}</span>
							</div>
							<div class="qc-sales-dates-list"></div>
						</div>
						<div class="qc-card qc-sales-card">
							<div class="qc-sales-title">${__("Items Sold")}</div>
							<div class="qc-srow qc-shead qc-sitem-row">
								<span>${__("Item")}</span><span class="qc-r">${__("Qty")}</span>
								<span class="qc-r">${__("Amount")}</span>
							</div>
							<div class="qc-sales-items-list"></div>
						</div>
					</div>
					<div class="qc-card qc-sales-card qc-sales-users">
						<div class="qc-sales-title">${__("Sales by Cashier")}</div>
						<div class="qc-srow qc-shead qc-suser-row">
							<span>${__("Cashier")}</span><span class="qc-r">${__("Bills")}</span>
							<span class="qc-r">${__("Qty")}</span><span class="qc-r">${__("Amount")}</span>
						</div>
						<div class="qc-sales-users-list"></div>
					</div>
					<div class="qc-hint qc-sales-note"></div>
				</section>

				<section class="qc-manage">
					<div class="qc-sub" role="tablist">
						<button class="qc-sub-btn active" data-sub="bills">${__("Bills")}</button>
						<button class="qc-sub-btn" data-sub="customers">${__("Customers")}</button>
						<button class="qc-sub-btn" data-sub="groups">${__("Item Groups")}</button>
					</div>

					<div class="qc-card qc-pane" data-pane="bills">
						<div class="qc-pane-tools">
							<input type="date" class="form-control qc-b-from" aria-label="${__("From")}">
							<input type="date" class="form-control qc-b-to" aria-label="${__("To")}">
							<select class="form-control qc-b-type">
								<option value="">${__("Bills & Receipts")}</option>
								<option value="Billing">${__("Bills")}</option>
								<option value="Stock Receipt">${__("Receipts")}</option>
							</select>
							<input type="search" class="form-control qc-b-search" placeholder="${__("Search no. / customer…")}">
						</div>
						<div class="qc-mrow qc-mhead qc-bill-row">
							<span>${__("Entry")}</span><span>${__("Customer")}</span><span>${__("By")}</span>
							<span class="qc-r">${__("Qty")}</span><span class="qc-r">${__("Amount")}</span>
						</div>
						<div class="qc-bills-list"></div>
						<div class="qc-c"><button class="btn btn-default btn-sm qc-more" data-more="bills">${__("Load more")}</button></div>
					</div>

					<div class="qc-card qc-pane" data-pane="customers">
						<div class="qc-pane-tools">
							<input type="search" class="form-control qc-c-search" placeholder="${__("Search name / number…")}">
							<button class="btn btn-primary btn-sm qc-new-customer qc-pane-new">
								${frappe.utils.icon("add", "sm")}<span>${__("New Customer")}</span>
							</button>
						</div>
						<div class="qc-mrow qc-mhead qc-cust-row">
							<span>${__("Customer")}</span><span>${__("WhatsApp")}</span><span>${__("Group")}</span>
						</div>
						<div class="qc-customers-list"></div>
						<div class="qc-c"><button class="btn btn-default btn-sm qc-more" data-more="customers">${__("Load more")}</button></div>
					</div>

					<div class="qc-card qc-pane" data-pane="groups">
						<div class="qc-pane-tools">
							<input type="search" class="form-control qc-g-search" placeholder="${__("Search item groups…")}">
							<button class="btn btn-primary btn-sm qc-new-group qc-pane-new">
								${frappe.utils.icon("add", "sm")}<span>${__("New Item Group")}</span>
							</button>
						</div>
						<div class="qc-mrow qc-mhead qc-group-row">
							<span>${__("Item Group")}</span><span>${__("Parent")}</span><span class="qc-r">${__("Items")}</span>
						</div>
						<div class="qc-groups-list"></div>
					</div>
				</section>

				<section class="qc-card qc-stock">
					<div class="qc-stock-head">
						<div class="qc-stock-title">
							<span>${__("Available Stock")}</span>
							<span class="qc-hint qc-stock-wh"></span>
						</div>
						<div class="qc-stock-tools">
							<input type="search" class="form-control qc-stock-search"
								placeholder="${__("Filter items…")}" aria-label="${__("Filter items")}">
							<label class="qc-check qc-stock-only">
								<input type="checkbox" class="qc-stock-instock">
								<span>${__("In stock only")}</span>
							</label>
							<button class="btn btn-default btn-sm qc-stock-refresh" title="${__("Refresh")}">
								${frappe.utils.icon("refresh", "sm")}
							</button>
							<button class="btn btn-primary btn-sm qc-stock-new">
								${frappe.utils.icon("add", "sm")}<span>${__("New Item")}</span>
							</button>
						</div>
					</div>
					<div class="qc-stock-row qc-stock-cols">
						<span>${__("Item")}</span>
						<span class="qc-r">${__("Available")}</span>
						<span class="qc-r qc-stock-rate-col">${__("Rate")}</span>
						<span></span>
					</div>
					<div class="qc-stock-list"></div>
					<div class="qc-c"><button class="btn btn-default btn-sm qc-stock-more">${__("Load more")}</button></div>
				</section>

				<section class="qc-card qc-recent">
					<div class="qc-recent-head">
						<span>${__("Recent")}</span>
						${can_open("Quick Entry") ? `<a class="qc-link" href="/app/quick-entry">${__("View all")}</a>` : ""}
					</div>
					<div class="qc-recent-list"></div>
				</section>

				<!-- Phones / tablets: total and submit always in reach. -->
				<div class="qc-mobile-bar">
					<div class="qc-mobile-total">
						<span class="qc-hint"><span class="qc-count">0</span> ${__("items")}</span>
						<b class="qc-total">0</b>
					</div>
					<button class="btn btn-primary qc-submit"></button>
				</div>
			</div>
		`);
		this.$ = (sel) => $(this.page.main).find(sel);
		this.is_manager = !!(frappe.boot.quick_counter_manager || can_open("Quick Entry"));
		this.$(".qc-manager-only").toggle(this.is_manager);
	}

	make_controls() {
		const make = (parent, df) =>
			frappe.ui.form.make_control({ parent: this.$(parent), df, render_input: true });

		this.company_field = make(".qc-company", {
			fieldtype: "Link",
			options: "Company",
			placeholder: __("Company"),
			ignore_link_validation: 1,
			only_select: 1,
			get_query: () => ({ query: `${QC_API}.search_companies` }),
			change: () => this.load_defaults(),
		});

		this.item_field = make(".qc-search-control", {
			fieldtype: "Link",
			options: "Item",
			placeholder: __("Scan barcode or search item…"),
			ignore_link_validation: 1,
			only_select: 1,
			get_query: () => ({
				query: `${QC_API}.search_items`,
				filters: { entry_type: this.mode, warehouse: this.defaults.warehouse, company: this.company() },
			}),
			change: () => {
				const code = this.item_field.get_value();
				if (code) {
					this.add_item(code);
					this.item_field.set_value("");
				}
			},
		});

		this.customer_field = clear_on_empty(make(".qc-customer", {
			fieldtype: "Link",
			options: "Customer",
			placeholder: __("Walk-in"),
			ignore_link_validation: 1,
			only_select: 1,
			get_query: () => ({ query: `${QC_API}.search_customers`, filters: { company: this.company() } }),
			change: () => {
				// Frappe sends "change" again on blur with the same value: only act on a real switch.
				const customer = this.customer_field.get_value() || "";
				if (customer === this.last_customer) return;
				this.last_customer = customer;
				this.load_customer();
				this.reprice(); // the customer's own prices
				this.refresh(); // the customer's address can change the GST (In-state / Out-state)
			},
		}));

		this.whatsapp_field = make(".qc-whatsapp", {
			fieldtype: "Data",
			options: "Phone",
			placeholder: "91XXXXXXXXXX",
		});
	}

	bind() {
		const $main = $(this.page.main);
		$main.on("click", ".qc-mode-btn", (e) => this.set_mode($(e.currentTarget).data("mode")));
		$main.on("click", ".qc-new-item", () => this.new_item_dialog());
		$main.on("click", ".qc-submit", () => this.submit());
		$main.on("click", ".qc-pay-mode", (e) => {
			this.pay_mode = $(e.currentTarget).data("mode") || "";
			this.render_pay_modes();
		});

		$main.on("click", ".qc-step", (e) => {
			const $b = $(e.currentTarget);
			const row = this.cart[$b.closest(".qc-line").data("idx")];
			row.qty = Math.max(0, flt(row.qty) + flt($b.data("step")));
			if (!row.qty) this.cart.splice(this.cart.indexOf(row), 1);
			this.refresh();
		});
		$main.on("change", ".qc-in-qty, .qc-in-rate", (e) => {
			const $i = $(e.currentTarget);
			const row = this.cart[$i.closest(".qc-line").data("idx")];
			if ($i.hasClass("qc-in-qty")) {
				row.qty = Math.max(0, flt($i.val()));
			} else {
				row.rate = Math.max(0, flt($i.val()));
				row.auto_rate = false;
				row.customer_rate = 0;
			}
			this.refresh();
		});
		$main.on("focus", ".qc-in-qty, .qc-in-rate", (e) => e.currentTarget.select());
		$main.on("click", ".qc-remove", (e) => {
			this.cart.splice($(e.currentTarget).closest(".qc-line").data("idx"), 1);
			this.refresh();
		});

		let stock_timer;
		$main.on("input", ".qc-stock-search", () => {
			clearTimeout(stock_timer);
			stock_timer = setTimeout(() => this.load_stock(), 300);
		});
		$main.on("change", ".qc-stock-instock", () => this.load_stock());
		$main.on("click", ".qc-stock-refresh", () => this.load_stock());
		$main.on("click", ".qc-stock-more", () => this.load_stock(true));
		$main.on("click", ".qc-stock-add", (e) => {
			const $b = $(e.currentTarget);
			this.set_mode($b.data("mode"));
			this.add_item($b.data("item"));
			frappe.show_alert({
				message: $b.data("mode") === "Billing" ? __("Added to bill") : __("Added to stock receipt"),
				indicator: "green",
			});
		});
		$main.on("click", ".qc-stock-new", () => this.create_item_dialog());
		$main.on("click", ".qc-item-edit", (e) => {
			e.stopPropagation();
			this.edit_item_dialog($(e.currentTarget).data("item"));
		});
		$main.on("click", ".qc-new-customer", () => this.create_customer_dialog());
		$main.on("click", ".qc-sub-btn", (e) => this.set_sub($(e.currentTarget).data("sub")));
		$main.on("click", ".qc-new-group", () => this.create_group_dialog());
		$main.on("click", ".qc-more", (e) => this.load_pane($(e.currentTarget).data("more"), true));
		$main.on("click", ".qc-open-bill", (e) => this.show_bill($(e.currentTarget).data("name")));
		$main.on("click", ".qc-print", (e) => this.print_entry($(e.currentTarget).data("name")));
		$main.on("click", ".qc-edit-entry", (e) => this.edit_entry($(e.currentTarget).data("name")));
		$main.on("click", ".qc-cancel-entry", (e) => this.cancel_entry($(e.currentTarget).data("name")));
		$main.on("click", ".qc-edit-discard", () => this.clear());
		$main.on("click", ".qc-clear-cart", () => this.confirm_clear());
		let pane_timer;
		$main.on("input change", ".qc-pane-tools input, .qc-pane-tools select", () => {
			clearTimeout(pane_timer);
			pane_timer = setTimeout(() => this.load_pane(this.sub), 300);
		});
		$main.on("change", ".qc-sales-from, .qc-sales-to", () => {
			this.$(".qc-range").removeClass("active");
			this.load_sales();
		});
		$main.on("click", ".qc-range", (e) => this.set_sales_range($(e.currentTarget).data("range")));

		$main.on("keydown", (e) => {
			if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
				e.preventDefault();
				this.submit();
			}
		});
	}

	// -----------------------------------------------------------------
	// State
	// -----------------------------------------------------------------

	company() {
		return this.company_field.get_value();
	}

	set_mode(mode) {
		this.mode = mode;
		const stock = mode === "Stock";
		const sales = mode === "Sales";
		const manage = mode === "Manage";
		const view_only = stock || sales || manage;
		this.$(".qc-mode-btn").each((_, b) => $(b).toggleClass("active", $(b).data("mode") === mode));
		this.$(".qc")
			.toggleClass("qc-stockmode", stock)
			.toggleClass("qc-salesmode", sales)
			.toggleClass("qc-managemode", manage);
		if (manage) {
			this.set_sub(this.sub || "bills");
			return;
		}
		if (stock) {
			this.load_stock();
			setTimeout(() => this.$(".qc-stock-search").trigger("focus"), 50);
			return;
		}
		if (sales) {
			if (!this.$(".qc-sales-from").val()) this.set_sales_range("today");
			else this.load_sales();
			return;
		}
		if (this.editing && mode !== "Stock Receipt") {
			// The cart holds the receipt being edited: it can't become a bill.
			this.editing = null;
			this.cart = [];
		}
		const rerate = this.cart_mode && this.cart_mode !== mode;
		this.cart_mode = mode;
		const billing = mode === "Billing";
		this.$(".qc").toggleClass("qc-receipt", !billing);
		this.$(".qc-billing-only, .qc-tax-hint, .qc-tax-lines").toggle(billing);
		// Bills use existing items only; new items come in through a receipt or the Stock tab.
		this.$(".qc-new-item, .qc-new-item-hint").toggle(!billing);
		this.$(".qc-rate-label").text(billing ? __("Rate") : __("Cost"));
		this.$(".qc-total-label").text(billing ? __("Total") : __("Stock Value"));
		this.render_edit_banner();
		// Rates mean selling price for a bill and cost for a receipt.
		if (rerate) this.cart.filter((r) => r.item_code).forEach((r) => this.fetch_rate(r));
		this.refresh();
		this.focus_search();
	}

	// The companies come from Quick Entry Settings and the user's User
	// Permissions on Company: start with their default one, or the first.
	init_company() {
		frappe.call({ method: `${QC_API}.get_counter_companies` }).then(({ message }) => {
			const { companies = [], default: first } = message || {};
			const current = this.company();
			if (current && companies.includes(current)) {
				this.load_defaults();
			} else if (first) {
				this.company_field.set_value(first); // its change loads the defaults
			} else {
				this.$(".qc-warehouse").html(
					`<div class="qc-warn">${__(
						"There is no company you can use Quick Counter for. Ask your administrator to set up Quick Entry Settings or your User Permissions."
					)}</div>`
				);
			}
		});
	}

	load_defaults() {
		const company = this.company();
		if (!company) return;
		// Items and customers belong to a company: another company's can't stay on the bill.
		if (this.loaded_company && this.loaded_company !== company) this.clear();
		this.loaded_company = company;
		this.preview = null;
		frappe.call({ method: `${QC_API}.get_defaults`, args: { company } }).then(({ message }) => {
			this.defaults = message || {};
			const $wh = this.$(".qc-warehouse");
			if (!this.defaults.configured) {
				$wh.html(`<div class="qc-warn">${__("Quick Entry is not set up for {0}.", [
					frappe.utils.escape_html(company),
				])} <a href="/app/quick-entry-settings/new?company=${encodeURIComponent(company)}">${__(
					"Set it up"
				)}</a></div>`);
				return;
			}
			const wh = frappe.utils.escape_html(this.defaults.warehouse);
			$wh.html(
				`<span class="qc-wh-icon">${frappe.utils.icon("organization", "sm")}</span>
				<span class="qc-wh-label">${__("Warehouse")}</span>
				<b class="qc-wh-name" title="${wh}">${wh}</b>`
			);
			this.customer_field.df.placeholder = this.defaults.customer || __("Customer");
			this.customer_field.refresh();
			this.pay_mode = this.defaults.default_mode_of_payment || "";
			this.render_pay_modes();
			this.load_recent();
			this.load_stock();
			this.refresh();
			// Lists and reports of the newly picked company.
			if (this.mode === "Manage") this.load_pane(this.sub);
			if (this.mode === "Sales") this.load_sales();
		});
	}

	load_customer() {
		const customer = this.customer_field.get_value();
		if (!customer) {
			this.whatsapp_field.set_value("");
			return;
		}
		frappe
			.call({
				method: `${QC_API}.get_customer_details`,
				args: { customer, company: this.company() },
			})
			.then(({ message }) => this.whatsapp_field.set_value((message && message.whatsapp_number) || ""));
	}

	add_item(item_code) {
		const existing = this.cart.find((r) => r.item_code === item_code);
		if (existing) {
			existing.qty = flt(existing.qty) + 1;
			this.refresh(existing);
			return;
		}
		const row = { item_code, item_name: item_code, qty: 1, rate: 0, loading: true };
		this.cart.push(row);
		this.refresh(row);
		this.fetch_rate(row);
	}

	fetch_rate(row) {
		const customer = this.mode === "Billing" ? this.customer_field.get_value() || null : null;
		return frappe
			.call({
				method: `${QC_API}.get_item_details`,
				args: {
					item_code: row.item_code,
					company: this.company(),
					entry_type: this.mode,
					warehouse: this.defaults.warehouse,
					customer,
				},
			})
			.then(({ message }) => {
				const m = Object.assign({}, message || {});
				const rate = m.rate;
				delete m.rate;
				delete m.customer_rate;
				Object.assign(row, m, { loading: false });
				// A rate typed by hand stays; a looked-up rate follows the customer.
				const current =
					this.mode !== "Billing" || (this.customer_field.get_value() || null) === customer;
				if (current && !row.keep_rate && (!flt(row.rate) || row.auto_rate !== false)) {
					row.rate = flt(rate);
					row.auto_rate = true;
					row.customer_rate = (message || {}).customer_rate || 0;
				}
				this.refresh();
			});
	}

	// Customer changed: look the bill's rates up again for that customer.
	reprice() {
		if (this.mode !== "Billing") return;
		this.cart.filter((r) => !r.is_new && (r.auto_rate || !flt(r.rate))).forEach((r) => this.fetch_rate(r));
	}

	new_item_dialog() {
		const billing = this.mode === "Billing";
		const d = new frappe.ui.Dialog({
			title: __("New Item"),
			fields: [
				{ fieldname: "item_name", fieldtype: "Data", label: __("Item Name"), reqd: 1 },
				{
					fieldname: "item_group",
					fieldtype: "Link",
					options: "Item Group",
					label: __("Item Group"),
					reqd: 1,
					default: this.defaults.item_group,
					ignore_link_validation: 1,
					only_select: 1,
					get_query: () => ({ query: `${QC_API}.search_item_groups`, filters: { company: this.company() } }),
				},
				...this.hsn_fields(),
				...this.item_tax_fields(),
				{ fieldtype: "Column Break" },
				{ fieldname: "qty", fieldtype: "Float", label: __("Qty"), default: 1, reqd: 1 },
				{
					fieldname: "rate",
					fieldtype: "Currency",
					label: billing ? __("Selling Rate") : __("Cost Rate"),
					reqd: billing ? 1 : 0,
				},
			],
			primary_action_label: __("Add"),
			primary_action: (v) => {
				this.cart.push({
					item_code: null,
					item_name: v.item_name.trim(),
					item_group: v.item_group,
					gst_hsn_code: v.gst_hsn_code,
					item_tax_template: v.item_tax_template || null,
					qty: v.qty,
					rate: v.rate,
					is_new: 1,
				});
				d.hide();
				this.refresh();
				this.focus_search();
			},
		});
		d.show();
	}

	// GST sites (India Compliance): HSN/SAC for a new item. Mandatory only when
	// GST Settings > "Validate HSN/SAC Code" is on; optional otherwise.
	hsn_fields() {
		if (!this.defaults.hsn_field) return [];
		const required = cint(this.defaults.hsn_required);
		return [
			{
				fieldname: "gst_hsn_code",
				fieldtype: "Link",
				options: "GST HSN Code",
				label: __("HSN/SAC"),
				reqd: required,
				description: required ? "" : __("Optional"),
				ignore_link_validation: 1,
				only_select: 1,
				get_query: () => ({ query: `${QC_API}.search_hsn_codes` }),
			},
		];
	}

	// Item-level tax (GST 5% / 18% ...): saved on the new item's Taxes table,
	// so every bill charges the item at its own rate.
	item_tax_fields() {
		return [
			{
				fieldname: "item_tax_template",
				fieldtype: "Link",
				options: "Item Tax Template",
				label: __("Item Tax"),
				description: __("Optional. The item's GST rate (e.g. GST 18%)."),
				default: this.defaults.item_tax_template || "",
				ignore_link_validation: 1,
				only_select: 1,
				get_query: () => ({
					query: `${QC_API}.search_item_tax_templates`,
					filters: { company: this.company() },
				}),
			},
		];
	}

	// Clear button: ask first when the bill has items (they'd be lost).
	confirm_clear() {
		const n = this.cart.length;
		if (!n) {
			this.clear();
			return;
		}
		frappe.confirm(
			n === 1
				? __("Clear this bill? Its 1 item will be removed.")
				: __("Clear this bill? Its {0} items will be removed.", [n]),
			() => this.clear()
		);
	}

	clear() {
		this.cart = [];
		if (this.editing) {
			this.editing = null;
			this.render_edit_banner();
		}
		this.customer_field.set_value("");
		this.whatsapp_field.set_value("");
		this.pay_mode = (this.defaults && this.defaults.default_mode_of_payment) || "";
		this.render_pay_modes();
		this.$(".qc-result").empty();
		this.refresh();
		this.focus_search();
	}

	// Mode of Payment of the bill: one chip per mode that has an account for the
	// company, plus "Pay Later" (no payment recorded; the bill stays unpaid).
	render_pay_modes() {
		const esc = frappe.utils.escape_html;
		const modes = (this.defaults && this.defaults.payment_modes) || [];
		this.$(".qc-pay-wrap").toggle(modes.length > 0);
		if (this.pay_mode && !modes.includes(this.pay_mode)) this.pay_mode = "";
		const chip = (mode, label) =>
			`<button type="button" class="qc-pay-mode ${mode === (this.pay_mode || "") ? "active" : ""}"
				role="radio" aria-checked="${mode === (this.pay_mode || "")}" data-mode="${esc(mode)}">${esc(label)}</button>`;
		this.$(".qc-pay-modes").html(
			modes.map((m) => chip(m, m)).join("") + chip("", __("Pay Later"))
		);
	}

	focus_search() {
		this.item_field && this.item_field.$input && this.item_field.$input.focus();
	}

	// -----------------------------------------------------------------
	// Rendering
	// -----------------------------------------------------------------

	money(value) {
		return format_currency(value, this.defaults.currency || frappe.defaults.get_default("currency"));
	}

	refresh(highlight) {
		const esc = frappe.utils.escape_html;
		const $lines = this.$(".qc-lines").empty();
		let qty = 0;
		let total = 0;

		this.cart.forEach((row, idx) => {
			const amount = flt(row.qty) * flt(row.rate);
			qty += flt(row.qty);
			total += amount;
			const tag = row.is_new ? `<span class="qc-tag">${__("New")}</span>` : "";
			const code = row.item_code && row.item_code !== row.item_name ? esc(row.item_code) : "";
			$lines.append(`
				<div class="qc-row qc-line ${row === highlight ? "qc-flash" : ""}" data-idx="${idx}">
					<div class="qc-item">
						<div class="qc-item-name">${esc(row.item_name || "")} ${tag}${
							row.item_code && !row.is_new
								? `<button class="qc-item-edit qc-line-edit" data-item="${esc(row.item_code)}"
									title="${__("Edit item")}" aria-label="${__("Edit item")}">${frappe.utils.icon("edit", "xs")}</button>`
								: ""
						}</div>
						<div class="qc-item-code">${
							row.is_new
								? esc([row.item_group, row.item_tax_template].filter(Boolean).join(" · "))
								: `${code}${row.uom ? ` · ${esc(row.uom)}` : ""}`
						}${this.stock_chip(row)}${
							row.customer_rate && this.mode === "Billing"
								? ` <span class="qc-stock-chip ok" title="${__("This customer's own price")}">${__(
										"Customer rate"
								  )}</span>`
								: ""
						}</div>
					</div>
					<div class="qc-qty-box qc-c">
						<button class="qc-step" data-step="-1" aria-label="${__("Less")}">−</button>
						<input class="qc-in-qty" type="number" min="0" step="any" value="${flt(row.qty)}">
						<button class="qc-step" data-step="1" aria-label="${__("More")}">+</button>
					</div>
					<div class="qc-r">
						<input class="qc-in-rate" type="number" min="0" step="any"
							value="${row.loading ? "" : flt(row.rate)}" placeholder="${row.loading ? "…" : "0"}">
					</div>
					<div class="qc-r qc-amount">${this.money(amount)}</div>
					<button class="qc-remove" title="${__("Remove")}">${frappe.utils.icon("close", "sm")}</button>
				</div>
			`);
		});

		this.$(".qc-empty").toggle(!this.cart.length);
		this.$(".qc-head").toggle(!!this.cart.length);
		this.$(".qc-count").text(this.cart.length);
		this.$(".qc-qty").text(format_number(qty, null, 2).replace(/\.00$/, ""));
		this.local_total = total;
		this.render_totals();
		this.schedule_preview();
		this.$(".qc-submit").prop("disabled", !this.cart.length || this.busy);
		// Nothing to clear: no items and no bill being edited.
		this.$(".qc-clear-cart").prop("disabled", !this.cart.length && !this.editing);
	}

	// -----------------------------------------------------------------
	// Taxes: ERPNext works them out on a Sales Order that isn't saved
	// -----------------------------------------------------------------

	preview_items() {
		return this.cart.filter((r) => r.item_code && !r.loading && flt(r.qty) > 0);
	}

	preview_key() {
		return JSON.stringify([
			this.company(),
			this.customer_field.get_value() || "",
			this.preview_items().map((r) => [r.item_code, flt(r.qty), flt(r.rate)]),
		]);
	}

	preview_ok() {
		return !!this.preview && this.preview_for === this.preview_key();
	}

	schedule_preview() {
		if (this.cart_mode !== "Billing" || !this.defaults.configured) return;
		const key = this.preview_key();
		if (key === this.preview_asked) return;
		this.preview_asked = key;
		clearTimeout(this.preview_timer);
		if (!this.preview_items().length) {
			this.preview = null;
			this.render_totals();
			return;
		}
		this.preview_timer = setTimeout(() => {
			frappe.call({ method: `${QC_API}.preview_bill`, args: { data: this.bill_data() } }).then(({ message }) => {
				if (this.preview_asked !== key) return; // the cart changed meanwhile
				this.preview = message || null;
				this.preview_for = key;
				this.render_totals();
			});
		}, 350);
		this.render_totals();
	}

	render_totals() {
		const esc = frappe.utils.escape_html;
		const billing = this.cart_mode === "Billing";
		const p = billing && this.preview_ok() ? this.preview : null;
		const waiting = billing && !p && this.preview_items().length > 0;
		let lines = "";
		if (p && p.taxes && p.taxes.length) {
			lines += `<div><span>${__("Taxable Value")}</span><b>${this.money(p.net_total)}</b></div>`;
			lines += p.taxes
				.map(
					(t) => `<div class="qc-tax-line"><span>${esc(t.description)}</span>
						<b>${this.money(t.tax_amount)}</b></div>`
				)
				.join("");
			if (flt(p.rounded_total) && flt(p.rounded_total) !== flt(p.grand_total)) {
				lines += `<div class="qc-tax-line"><span>${__("Round Off")}</span>
					<b>${this.money(flt(p.rounded_total) - flt(p.grand_total))}</b></div>`;
			}
		}
		this.$(".qc-tax-lines").html(lines).toggle(!!lines);
		const total = p ? flt(p.rounded_total) || flt(p.grand_total) : flt(this.local_total);
		this.$(".qc-total").text(this.money(total)).toggleClass("qc-pending", waiting);

		let hint = "";
		if (p && p.error) hint = `<span class="qc-warn">${esc(p.error)}</span>`;
		else if (waiting) hint = __("Working out taxes…");
		else if (p && p.taxes && p.taxes.length && p.rates_include_tax) hint = __("Rates include tax.");
		else if (p && p.taxes && !p.taxes.length) hint = __("No tax on this bill.");
		this.$(".qc-tax-hint").html(hint);
	}

	bill_data() {
		const billing = this.mode === "Billing";
		const data = {
			entry_type: this.mode,
			company: this.company(),
			customer: billing ? this.customer_field.get_value() : null,
			whatsapp_number: billing ? this.whatsapp_field.get_value() : null,
			send_on_whatsapp: 0,
			mode_of_payment: billing ? this.pay_mode || null : null,
			items: this.cart.map((r) => ({
				item_code: r.item_code,
				item_name: r.item_name,
				uom: r.is_new ? null : r.uom,
				item_group: r.is_new ? r.item_group : null,
				gst_hsn_code: r.is_new ? r.gst_hsn_code : null,
				item_tax_template: r.is_new ? r.item_tax_template : null,
				qty: r.qty,
				rate: r.rate,
			})),
		};
		// No tax template here: the bill always takes the one in Quick Entry Settings.
		return data;
	}

	// -----------------------------------------------------------------
	// Printing (as the system: a cashier has no Sales Order print access)
	// -----------------------------------------------------------------

	// Print Method (Quick Entry Settings): Print Screen, Direct (PC) -- the same
	// print, sent straight to the default printer by Chrome / Edge started with
	// --kiosk-printing --, RawBT (Android) -- receipt text to the RawBT app, which
	// prints at once on its Bluetooth / USB printer --, or Auto (RawBT on
	// Android, Direct elsewhere). After billing nothing waits for the printer.
	print_entry(name, after_billing) {
		if (!name) return;
		const html = () =>
			frappe
				.call({
					method: `${QC_API}.get_print_html`,
					args: { name },
					freeze: !after_billing,
					freeze_message: __("Preparing print…"),
				})
				.then(({ message }) =>
					message && print_html(message.html, () => after_billing && this.focus_search())
				);
		if (counter_print_method(this.defaults) !== "RawBT (Android)") return html();
		frappe.call({ method: `${QC_API}.get_receipt_text`, args: { name } }).then(({ message }) => {
			if (message && message.text) print_rawbt(message.text);
			else html(); // a Stock Receipt: the normal print
		});
	}

	show_result(r) {
		const doc = r.sales_order
			? link_to("Sales Order", r.sales_order)
			: r.stock_entry
			? link_to("Stock Entry", r.stock_entry)
			: "";
		const wa = r.whatsapp_status
			? `<div class="qc-hint">${frappe.utils.icon("message", "xs")} WhatsApp: ${frappe.utils.escape_html(
					r.whatsapp_status
			  )}</div>`
			: "";
		const total = flt(r.rounded_total) || flt(r.grand_total) || flt(r.total);
		const name = frappe.utils.escape_html(r.name);
		const paid =
			r.entry_type === "Billing"
				? `<div class="qc-hint">${frappe.utils.icon("check", "xs")} ${
						r.mode_of_payment
							? __("Paid by {0}", [frappe.utils.escape_html(r.mode_of_payment)])
							: __("Pay Later")
				  }</div>`
				: "";
		this.$(".qc-result").html(`
			<div class="qc-done">
				<div class="qc-done-title">${frappe.utils.icon("check", "sm")}
					${
						r.entry_type === "Billing"
							? __("Bill saved")
							: r.amended_from
							? __("Stock receipt updated")
							: __("Stock received")
					}
					· ${this.money(total)}</div>
				<div>${link_to("Quick Entry", r.name)} → ${doc}</div>
				${
					r.amended_from
						? `<div class="qc-hint">${__("Replaces {0} (cancelled)", [frappe.utils.escape_html(r.amended_from)])}</div>`
						: ""
				}
				${
					flt(r.total_taxes_and_charges)
						? `<div class="qc-hint">${__("Taxes")}: ${this.money(r.total_taxes_and_charges)}</div>`
						: ""
				}
				${paid}
				${wa}
				<div class="qc-done-actions">
					<button class="btn btn-default btn-xs qc-print" data-name="${name}">
						${frappe.utils.icon("printer", "xs")} ${__("Print")}</button>
					<a class="btn btn-default btn-xs" href="${pdf_url(r.name)}" target="_blank" rel="noopener">
						${frappe.utils.icon("file", "xs")} PDF</a>
					${
						r.entry_type === "Stock Receipt"
							? `<button class="btn btn-default btn-xs qc-edit-entry" data-name="${name}">
								${frappe.utils.icon("edit", "xs")} ${__("Edit")}</button>
							<button class="btn btn-default btn-xs qc-cancel-entry text-danger" data-name="${name}">
								${frappe.utils.icon("close", "xs")} ${__("Cancel")}</button>`
							: ""
					}
				</div>
			</div>
		`);
	}

	// -----------------------------------------------------------------
	// Manage tab (Quick Counter Manager)
	// -----------------------------------------------------------------

	set_sub(sub) {
		this.sub = sub;
		this.$(".qc-sub-btn").each((_, b) => $(b).toggleClass("active", $(b).data("sub") === sub));
		this.$(".qc-pane").each((_, p) => $(p).toggle($(p).data("pane") === sub));
		if (sub === "bills" && !this.$(".qc-b-from").val()) {
			const today = frappe.datetime.get_today();
			this.$(".qc-b-from").val(frappe.datetime.add_days(today, -6));
			this.$(".qc-b-to").val(today);
		}
		this.load_pane(sub);
	}

	load_pane(sub, more) {
		const esc = frappe.utils.escape_html;
		const key = `${sub}_start`;
		this[key] = more ? (this[key] || 0) + 50 : 0;
		const $list = this.$(`.qc-${sub}-list`);
		const done = (html, has_more) => {
			if (more) $list.append(html);
			else $list.html(html || `<div class="qc-hint qc-sales-empty">${__("Nothing found.")}</div>`);
			this.$(`.qc-more[data-more="${sub}"]`).toggle(!!has_more);
		};

		if (sub === "bills") {
			frappe
				.call({
					method: `${QC_API}.list_bills`,
					args: {
						company: this.company(),
						from_date: this.$(".qc-b-from").val(),
						to_date: this.$(".qc-b-to").val(),
						entry_type: this.$(".qc-b-type").val(),
						txt: this.$(".qc-b-search").val(),
						start: this[key],
					},
				})
				.then(({ message }) =>
					done(
						message.rows
							.map(
								(r) => `
						<div class="qc-mrow qc-bill-row qc-open-bill ${r.docstatus === 2 ? "qc-cancelled" : ""}"
							data-name="${esc(r.name)}" role="button" tabindex="0">
							<span>
								<span class="indicator-pill ${r.entry_type === "Billing" ? "green" : "blue"}">
									${r.entry_type === "Billing" ? __("Bill") : __("Receipt")}</span>
								<b>${esc(r.name)}</b>
								<span class="qc-item-code">${esc(frappe.datetime.str_to_user(r.posting_date))}${
									r.docstatus === 2 ? ` · ${__("Cancelled")}` : ""
								}</span>
							</span>
							<span class="qc-ellipsis">${esc(r.customer_name || "—")}</span>
							<span class="qc-ellipsis qc-item-code">${esc(r.by)}</span>
							<span class="qc-r">${qty_text(r.total_qty)}</span>
							<b class="qc-r">${format_currency(bill_total(r), r.currency)}</b>
						</div>`
							)
							.join(""),
						message.more
					)
				);
		}

		if (sub === "customers") {
			frappe
				.call({
					method: `${QC_API}.list_customers`,
					args: { txt: this.$(".qc-c-search").val(), start: this[key], company: this.company() },
				})
				.then(({ message }) =>
					done(
						message.rows
							.map(
								(c) => `
						<div class="qc-mrow qc-cust-row">
							<span class="qc-item">
								<span class="qc-item-name">${esc(c.customer_name)}</span>
								<span class="qc-item-code">${esc(c.customer_type || "")}</span>
							</span>
							<span class="qc-ellipsis">${esc(c.whatsapp_number || "—")}</span>
							<span class="qc-ellipsis qc-item-code">${esc(c.customer_group || "")}${
								c.company ? ` · ${esc(c.company)}` : ""
							}</span>
						</div>`
							)
							.join(""),
						message.more
					)
				);
		}

		if (sub === "groups") {
			frappe
				.call({
					method: `${QC_API}.list_item_groups`,
					args: { txt: this.$(".qc-g-search").val(), company: this.company() },
				})
				.then(({ message }) =>
					done(
						(message || [])
							.map(
								(g) => `
						<div class="qc-mrow qc-group-row">
							<span class="qc-item-name">${g.is_group ? frappe.utils.icon("folder-normal", "sm") : ""} ${esc(
									g.name
								)}</span>
							<span class="qc-ellipsis qc-item-code">${esc(g.parent_item_group || "")}</span>
							<span class="qc-r">${g.items}</span>
						</div>`
							)
							.join(""),
						false
					)
				);
		}
	}

	create_group_dialog() {
		const d = new frappe.ui.Dialog({
			title: __("New Item Group"),
			fields: [
				{ fieldname: "item_group_name", fieldtype: "Data", label: __("Item Group Name"), reqd: 1 },
				{
					fieldname: "parent_item_group",
					fieldtype: "Link",
					options: "Item Group",
					label: __("Parent Group"),
					description: __("Leave empty for the top level."),
					ignore_link_validation: 1,
					only_select: 1,
					get_query: () => ({
						query: `${QC_API}.search_parent_item_groups`,
						filters: { company: this.company() },
					}),
				},
				{
					fieldname: "is_group",
					fieldtype: "Check",
					label: __("Is a group (holds other groups, not items)"),
				},
			],
			primary_action_label: __("Create"),
			primary_action: (v) =>
				frappe
					.call({
						method: `${QC_API}.create_item_group`,
						args: { data: Object.assign({ company: this.company() }, v) },
						freeze: true,
					})
					.then(({ message }) => {
						d.hide();
						frappe.show_alert({ message: __("Item Group {0} created", [message.name]), indicator: "green" });
						if (this.mode === "Manage") this.load_pane("groups");
					}),
		});
		d.show();
	}

	show_bill(name) {
		const esc = frappe.utils.escape_html;
		frappe.call({ method: `${QC_API}.get_bill`, args: { name } }).then(({ message: b }) => {
			const money = (v) => format_currency(v, b.currency);
			const lines = b.items
				.map(
					(i) => `<tr><td>${esc(i.item_name)}<div class="qc-item-code">${esc(i.item_code || "")}</div></td>
						<td class="qc-r">${qty_text(i.qty)} ${esc(i.uom || "")}</td>
						<td class="qc-r">${money(i.rate)}</td><td class="qc-r"><b>${money(i.amount)}</b></td></tr>`
				)
				.join("");
			const doc = b.sales_order || b.stock_entry;
			const printable = !!doc && b.docstatus === 1;
			const d = new frappe.ui.Dialog({
				title: `${b.entry_type === "Billing" ? __("Bill") : __("Stock Receipt")} ${b.name}`,
				size: "large",
				primary_action_label: printable ? __("Print") : null,
				primary_action: printable ? () => this.print_entry(b.name) : null,
				secondary_action_label: printable ? __("PDF") : null,
				secondary_action: printable ? () => window.open(pdf_url(b.name), "_blank") : null,
			});
			const taxes = b.taxes || [];
			const tax_rows = taxes.length
				? `<tr><td colspan="3">${__("Taxable Value")}</td><td class="qc-r">${money(b.net_total)}</td></tr>` +
				  taxes
						.map(
							(t) =>
								`<tr><td colspan="3">${esc(t.description)}${
									t.included ? ` <span class="qc-hint">(${__("incl.")})</span>` : ""
								}</td><td class="qc-r">${money(t.tax_amount)}</td></tr>`
						)
						.join("")
				: "";
			const payable = flt(b.rounded_total) || flt(b.grand_total);
			d.$body.html(`
				<div class="qc-bill-view">
					<div class="qc-bill-meta">
						<div><span>${__("Date")}</span><b>${esc(frappe.datetime.str_to_user(b.posting_date))}</b></div>
						${b.customer_name ? `<div><span>${__("Customer")}</span><b>${esc(b.customer_name)}</b></div>` : ""}
						${
							b.entry_type === "Billing"
								? `<div><span>${__("Payment")}</span><b>${
										b.mode_of_payment ? esc(b.mode_of_payment) : __("Pay Later")
								  }</b></div>`
								: ""
						}
						<div><span>${__("By")}</span><b>${esc(b.by)}</b></div>
						<div><span>${b.sales_order ? __("Sales Order") : __("Stock Entry")}</span>${link_to(
							b.sales_order ? "Sales Order" : "Stock Entry",
							doc || ""
						)}</div>
						${b.docstatus === 2 ? `<div><span>${__("Status")}</span><b class="text-danger">${__("Cancelled")}</b></div>` : ""}
						${b.amended_from ? `<div><span>${__("Replaces")}</span><b>${esc(b.amended_from)}</b></div>` : ""}
						${b.amended_to ? `<div><span>${__("Edited as")}</span><b>${esc(b.amended_to)}</b></div>` : ""}
					</div>
					${
						b.can_change
							? `<div class="qc-bill-actions">
								<button class="btn btn-default btn-sm qc-dlg-edit">
									${frappe.utils.icon("edit", "sm")} ${__("Edit Receipt")}</button>
								<button class="btn btn-default btn-sm qc-dlg-cancel text-danger">
									${frappe.utils.icon("close", "sm")} ${__("Cancel Receipt")}</button>
								<span class="qc-hint">${__(
									"Edit cancels this receipt and saves a corrected copy; Cancel reverses its stock."
								)}</span>
							</div>`
							: ""
					}
					<table class="qc-bill-table">
						<thead><tr><th>${__("Item")}</th><th class="qc-r">${__("Qty")}</th>
							<th class="qc-r">${__("Rate")}</th><th class="qc-r">${__("Amount")}</th></tr></thead>
						<tbody>${lines}</tbody>
						<tfoot><tr><td>${__("Total")}</td><td class="qc-r">${qty_text(b.total_qty)}</td><td></td>
							<td class="qc-r"><b>${money(b.total)}</b></td></tr>
						${tax_rows}
						${
							payable && (taxes.length || payable !== flt(b.total))
								? `<tr class="qc-bill-grand"><td colspan="3">${__("Grand Total")}</td>
									<td class="qc-r"><b>${money(payable)}</b></td></tr>`
								: ""
						}</tfoot>
					</table>
				</div>`);
			d.$body.on("click", ".qc-dlg-edit", () => {
				d.hide();
				this.edit_entry(b.name, b);
			});
			d.$body.on("click", ".qc-dlg-cancel", () => this.cancel_entry(b.name, () => d.hide()));
			d.show();
		});
	}

	// -----------------------------------------------------------------
	// Edit / cancel a Stock Receipt
	// -----------------------------------------------------------------

	edit_entry(name, bill) {
		if (!name) return;
		const load = bill
			? Promise.resolve(bill)
			: frappe.call({ method: `${QC_API}.get_bill`, args: { name } }).then(({ message }) => message);
		load.then((b) => {
			if (!b) return;
			if (!b.can_change) {
				frappe.msgprint(__("{0} can't be edited (only a submitted Stock Receipt can).", [b.name]));
				return;
			}
			const start = () => {
				this.cart = [];
				this.$(".qc-result").empty();
				this.editing = { name: b.name, posting_date: b.posting_date, remarks: b.remarks };
				this.set_mode("Stock Receipt");
				this.cart = b.items.map((i) => ({
					item_code: i.item_code,
					item_name: i.item_name || i.item_code,
					uom: i.uom,
					qty: flt(i.qty),
					rate: flt(i.rate),
					auto_rate: false,
					keep_rate: true, // the receipt's own cost, even when it was 0
					loading: false,
				}));
				this.cart.forEach((r) => this.fetch_rate(r)); // stock figures for the chips
				this.render_edit_banner();
				this.refresh();
				this.focus_search();
			};
			// Don't silently throw away what's on the counter.
			if (this.cart.length && !this.editing) {
				frappe.confirm(__("Clear the items on the counter and edit {0}?", [b.name]), start);
			} else {
				start();
			}
		});
	}

	render_edit_banner() {
		const e = this.mode === "Stock Receipt" ? this.editing : null;
		const billing = this.cart_mode === "Billing";
		this.$(".qc").toggleClass("qc-editing", !!e);
		this.$(".qc-edit-banner").html(
			e
				? `<div class="qc-edit-note">
					${frappe.utils.icon("edit", "sm")}
					<span>${__("Editing Stock Receipt {0} of {1}. Saving cancels it and receives this list instead.", [
						`<b>${frappe.utils.escape_html(e.name)}</b>`,
						frappe.utils.escape_html(frappe.datetime.str_to_user(e.posting_date)),
					])}</span>
					<button class="btn btn-default btn-xs qc-edit-discard">${__("Discard")}</button>
				</div>`
				: ""
		);
		this.$(".qc-submit").html(
			`${frappe.utils.icon(billing ? "sell" : "stock", "md")}<span>${
				billing ? __("Submit Bill") : e ? __("Update Receipt") : __("Receive Stock")
			}</span>`
		);
	}

	cancel_entry(name, after) {
		if (!name) return;
		frappe.confirm(
			__("Cancel Stock Receipt {0}? Its Stock Entry is cancelled and the stock taken back out.", [
				frappe.utils.escape_html(name),
			]),
			() =>
				frappe
					.call({
						method: `${QC_API}.cancel_entry`,
						args: { name },
						freeze: true,
						freeze_message: __("Cancelling…"),
					})
					.then(() => {
						frappe.show_alert({ message: __("{0} cancelled", [name]), indicator: "orange" });
						after && after();
						if (this.editing && this.editing.name === name) this.clear();
						// The result card of this receipt has nothing left to act on.
						this.$(`.qc-result .qc-cancel-entry[data-name="${CSS.escape(name)}"]`)
							.closest(".qc-done")
							.addClass("qc-cancelled")
							.find(".qc-done-actions")
							.html(`<span class="text-danger qc-done-cancelled">${__("Cancelled")}</span>`);
						this.load_recent();
						this.load_stock();
						if (this.mode === "Manage") this.load_pane("bills");
					})
		);
	}

	create_customer_dialog() {
		const d = new frappe.ui.Dialog({
			title: __("New Customer"),
			fields: [
				{ fieldname: "customer_name", fieldtype: "Data", label: __("Customer Name"), reqd: 1 },
				{
					fieldname: "whatsapp_number",
					fieldtype: "Data",
					options: "Phone",
					label: __("WhatsApp Number"),
					reqd: 1,
					description: __("Country code + number, e.g. 919876543210"),
				},
			],
			primary_action_label: __("Create Customer"),
			primary_action: (v) => {
				frappe
					.call({
						method: `${QC_API}.create_customer`,
						args: { data: Object.assign({ company: this.company() }, v) },
						freeze: true,
					})
					.then(({ message }) => {
						d.hide();
						frappe.show_alert({
							message: message.existing
								? __("{0} already has this number — selected", [message.customer_name])
								: __("Customer {0} created", [message.customer_name]),
							indicator: message.existing ? "orange" : "green",
						});
						if (this.mode === "Manage") {
							this.load_pane("customers");
							return;
						}
						this.customer_field.set_value(message.customer);
						this.whatsapp_field.set_value(message.whatsapp_number);
						this.focus_search();
					});
			},
		});
		d.show();
	}

	create_item_dialog() {
		const d = new frappe.ui.Dialog({
			title: __("New Item"),
			fields: [
				{ fieldname: "item_name", fieldtype: "Data", label: __("Item Name"), reqd: 1 },
				{
					fieldname: "item_group",
					fieldtype: "Link",
					options: "Item Group",
					label: __("Item Group"),
					reqd: 1,
					default: this.defaults.item_group,
					ignore_link_validation: 1,
					only_select: 1,
					get_query: () => ({ query: `${QC_API}.search_item_groups`, filters: { company: this.company() } }),
				},
				...this.hsn_fields(),
				...this.item_tax_fields(),
				{
					fieldname: "uom",
					fieldtype: "Link",
					options: "UOM",
					label: __("Unit"),
					default: this.defaults.stock_uom,
					ignore_link_validation: 1,
					only_select: 1,
					get_query: () => ({ query: `${QC_API}.search_uoms` }),
				},
				{ fieldtype: "Column Break" },
				{ fieldname: "rate", fieldtype: "Currency", label: __("Selling Rate") },
				{ fieldname: "barcode", fieldtype: "Data", label: __("Barcode"), description: __("Optional") },
				{ fieldtype: "Section Break", label: __("Opening Stock (optional)") },
				{ fieldname: "opening_qty", fieldtype: "Float", label: __("Qty") },
				{ fieldtype: "Column Break" },
				{ fieldname: "cost", fieldtype: "Currency", label: __("Cost Rate") },
			],
			primary_action_label: __("Create Item"),
			primary_action: (v) => {
				frappe
					.call({
						method: `${QC_API}.create_item`,
						args: { data: Object.assign({ company: this.company() }, v) },
						freeze: true,
						freeze_message: __("Creating item…"),
					})
					.then(({ message }) => {
						d.hide();
						frappe.show_alert({
							message: message.receipt
								? __("{0} created with {1} in stock", [message.item_name, v.opening_qty])
								: __("{0} created", [message.item_name]),
							indicator: "green",
						});
						this.$(".qc-stock-search").val(message.item_name);
						this.load_stock();
						this.load_recent();
					});
			},
		});
		d.show();
	}

	// Edit an existing item: name, group, unit, selling price, barcode, HSN, tax.
	edit_item_dialog(item_code) {
		if (!item_code) return;
		frappe
			.call({ method: `${QC_API}.get_item`, args: { company: this.company(), item_code }, freeze: true })
			.then(({ message: it }) => {
				if (!it) return;
				const d = new frappe.ui.Dialog({
					title: __("Edit {0}", [it.item_name]),
					fields: [
						{ fieldname: "item_name", fieldtype: "Data", label: __("Item Name"), reqd: 1 },
						{
							fieldname: "item_group",
							fieldtype: "Link",
							options: "Item Group",
							label: __("Item Group"),
							reqd: 1,
							ignore_link_validation: 1,
							only_select: 1,
							get_query: () => ({
								query: `${QC_API}.search_item_groups`,
								filters: { company: this.company() },
							}),
						},
						{
							fieldname: "uom",
							fieldtype: "Link",
							options: "UOM",
							label: __("Unit"),
							read_only: it.has_transactions ? 1 : 0,
							description: it.has_transactions
								? __("Can't change: the item already has stock transactions.")
								: "",
							ignore_link_validation: 1,
							only_select: 1,
							get_query: () => ({ query: `${QC_API}.search_uoms` }),
						},
						...this.hsn_fields(),
						...this.item_tax_fields(),
						{ fieldtype: "Column Break" },
						{
							fieldname: "rate",
							fieldtype: "Currency",
							label: __("Selling Rate"),
							description: __("The general price; customers' own prices stay as they are."),
						},
						{ fieldname: "barcode", fieldtype: "Data", label: __("Barcode") },
						{
							fieldname: "disabled",
							fieldtype: "Check",
							label: __("Disabled"),
							description: __("A disabled item can't be billed or received."),
						},
					],
					primary_action_label: __("Save"),
					primary_action: (v) =>
						frappe
							.call({
								method: `${QC_API}.update_item`,
								args: {
									data: Object.assign({}, v, {
										company: this.company(),
										item_code: it.item_code,
										barcode: v.barcode || "",
										item_tax_template: v.item_tax_template || "",
										gst_hsn_code: v.gst_hsn_code || "",
									}),
								},
								freeze: true,
								freeze_message: __("Saving…"),
							})
							.then(({ message: m }) => {
								d.hide();
								frappe.show_alert({ message: __("{0} saved", [m.item_name]), indicator: "green" });
								this.after_item_edit(m);
							}),
				});
				const values = Object.assign({}, it);
				if (values.rate === null) delete values.rate;
				d.set_values(values);
				d.show();
			});
	}

	// The saved item on the counter: its name, and its looked-up price.
	after_item_edit(m) {
		const rows = this.cart.filter((r) => r.item_code === m.item_code);
		if (m.disabled && rows.length) {
			frappe.show_alert({
				message: __("{0} is disabled: remove it before submitting.", [m.item_name]),
				indicator: "orange",
			});
		}
		rows.forEach((r) => {
			r.item_name = m.item_name;
			this.fetch_rate(r); // a typed rate stays; a looked-up one takes the new price
		});
		this.preview_asked = null; // item tax may have changed
		this.refresh();
		if (this.mode === "Stock" || this.stock_rows) this.load_stock();
	}

	set_sales_range(range) {
		range = String(range); // jQuery .data() turns "30" into 30
		const today = frappe.datetime.get_today();
		const add = (d, n) => frappe.datetime.add_days(d, n);
		let from = today;
		let to = today;
		if (range === "yesterday") from = to = add(today, -1);
		if (range === "week") from = frappe.datetime.week_start ? frappe.datetime.week_start() : add(today, -6);
		if (range === "month") from = frappe.datetime.month_start();
		if (range === "30") from = add(today, -29);
		this.$(".qc-sales-from").val(from);
		this.$(".qc-sales-to").val(to);
		this.$(".qc-range").each((_, b) => $(b).toggleClass("active", String($(b).data("range")) === String(range)));
		this.load_sales();
	}

	load_sales() {
		const company = this.company();
		if (!company) return;
		frappe
			.call({
				method: `${QC_API}.get_sales_summary`,
				args: {
					company,
					from_date: this.$(".qc-sales-from").val(),
					to_date: this.$(".qc-sales-to").val(),
				},
			})
			.then(({ message }) => message && this.render_sales(message));
	}

	render_sales(r) {
		const esc = frappe.utils.escape_html;
		const money = (v) => format_currency(v, r.currency);
		const t = r.totals || {};
		this.$(".qc-s-bills").text(t.bills || 0);
		this.$(".qc-s-items").text(t.items || 0);
		this.$(".qc-s-qty").text(qty_text(t.qty));
		this.$(".qc-s-amount").text(money(t.amount));
		this.$(".qc-s-grand").text(
			flt(t.grand_total) && flt(t.grand_total) !== flt(t.amount)
				? __("{0} incl. taxes", [money(t.grand_total)])
				: ""
		);

		const max = Math.max(1, ...r.by_date.map((d) => flt(d.amount)));
		this.$(".qc-sales-dates-list").html(
			r.by_date.length
				? r.by_date
						.map(
							(d) => `
					<div class="qc-srow qc-sdate-row">
						<span>${esc(frappe.datetime.str_to_user(d.date))}
							<i class="qc-sbar" style="width:${Math.round((flt(d.amount) / max) * 100)}%"></i></span>
						<span class="qc-r">${d.bills}</span>
						<span class="qc-r">${qty_text(d.qty)}</span>
						<b class="qc-r">${money(d.amount)}</b>
					</div>`
						)
						.join("")
				: `<div class="qc-hint qc-sales-empty">${__("No sales in this period.")}</div>`
		);

		this.$(".qc-sales-items-list").html(
			r.by_item.length
				? r.by_item
						.map(
							(i) => `
					<div class="qc-srow qc-sitem-row">
						<span class="qc-item">
							<span class="qc-item-name">${esc(i.item_name || i.item_code)}</span>
							<span class="qc-item-code">${esc(i.item_code)}${i.uom ? ` · ${esc(i.uom)}` : ""}</span>
						</span>
						<span class="qc-r">${qty_text(i.qty)}</span>
						<b class="qc-r">${money(i.amount)}</b>
					</div>`
						)
						.join("")
				: `<div class="qc-hint qc-sales-empty">${__("No items sold in this period.")}</div>`
		);
		const users = r.by_user || [];
		this.$(".qc-sales-users").toggle(!r.own_only);
		this.$(".qc-sales-users-list").html(
			users.length
				? users
						.map(
							(u) => `
					<div class="qc-srow qc-suser-row">
						<span class="qc-item-name">${esc(u.full_name || u.user)}</span>
						<span class="qc-r">${u.bills}</span>
						<span class="qc-r">${qty_text(u.qty)}</span>
						<b class="qc-r">${money(u.amount)}</b>
					</div>`
						)
						.join("")
				: `<div class="qc-hint qc-sales-empty">${__("No sales in this period.")}</div>`
		);
		this.$(".qc-sales-note").text(
			(r.own_only ? __("Showing your own bills.") + " " : "") +
				__("Amounts are taxable values (before tax); cancelled bills are not counted.")
		);
	}

	stock_chip(row) {
		if (row.is_new || !row.is_stock_item || row.available_qty === undefined) return "";
		const avail = flt(row.available_qty);
		const billing = this.mode === "Billing";
		let cls = "ok";
		let text = __("{0} in stock", [qty_text(avail)]);
		if (billing && flt(row.qty) > avail) {
			cls = "out";
			text = avail > 0 ? __("Only {0} in stock", [qty_text(avail)]) : __("Out of stock");
		} else if (avail <= flt(this.low_stock_qty)) {
			cls = avail > 0 ? "low" : "out";
			if (avail <= 0) text = __("Out of stock");
		}
		if (!billing) {
			const after = avail + flt(row.qty);
			text = __("{0} in stock → {1}", [qty_text(avail), qty_text(after)]);
			cls = "ok";
		}
		return ` <span class="qc-stock-chip ${cls}">${text}</span>`;
	}

	load_stock(more) {
		const company = this.company();
		if (!company || !this.defaults.configured) return;
		this.stock_start = more ? (this.stock_start || 0) + 30 : 0;
		frappe
			.call({
				method: `${QC_API}.get_stock_list`,
				args: {
					company,
					txt: this.$(".qc-stock-search").val(),
					in_stock_only: this.$(".qc-stock-instock").prop("checked") ? 1 : 0,
					start: this.stock_start,
					page_len: 30,
				},
			})
			.then(({ message }) => {
				if (!message) return;
				this.low_stock_qty = message.low_stock_qty;
				this.stock_rows = more ? (this.stock_rows || []).concat(message.rows) : message.rows;
				this.$(".qc-stock-wh").text(message.warehouse);
				this.$(".qc-stock-more").toggle(!!message.more);
				this.render_stock();
				this.refresh();
			});
	}

	render_stock() {
		const esc = frappe.utils.escape_html;
		const rows = this.stock_rows || [];
		const low = flt(this.low_stock_qty);
		this.$(".qc-stock-cols").toggle(!!rows.length);
		this.$(".qc-stock-list").html(
			rows.length
				? rows
						.map((r) => {
							const avail = flt(r.available_qty);
							const cls = avail <= 0 ? "out" : avail <= low ? "low" : "ok";
							const held = flt(r.reserved_qty)
								? `<div class="qc-hint">${__("{0} on hand · {1} on orders", [
										qty_text(r.actual_qty),
										qty_text(r.reserved_qty),
								  ])}</div>`
								: "";
							return `
						<div class="qc-stock-row">
							<div class="qc-item">
								<div class="qc-item-name">${esc(r.item_name)}</div>
								<div class="qc-item-code">${esc(r.item_code)} · ${esc(r.stock_uom)}</div>
							</div>
							<div class="qc-r">
								<span class="qc-stock-qty ${cls}">${qty_text(avail)}</span>
								${held}
							</div>
							<div class="qc-r qc-stock-rate-col">${r.rate ? this.money(r.rate) : "—"}</div>
							<div class="qc-stock-actions">
								<button class="btn btn-default btn-xs qc-stock-add qc-stock-bill" data-mode="Billing"
									data-item="${esc(r.item_code)}" title="${__("Add to bill")}">${__("Bill")}</button>
								<button class="btn btn-default btn-xs qc-stock-add qc-stock-recv" data-mode="Stock Receipt"
									data-item="${esc(r.item_code)}" title="${__("Receive stock")}">${__("Receive")}</button>
								<button class="btn btn-default btn-xs qc-item-edit" data-item="${esc(r.item_code)}"
									title="${__("Edit item")}" aria-label="${__("Edit item")}">${frappe.utils.icon("edit", "xs")}</button>
							</div>
						</div>`;
						})
						.join("")
				: `<div class="qc-hint qc-stock-empty">${__("No items found.")}</div>`
		);
	}

	load_recent() {
		frappe
			.call({ method: `${QC_API}.recent_entries`, args: { company: this.company(), limit: 6 } })
			.then(({ message }) => {
				const esc = frappe.utils.escape_html;
				const rows = message || [];
				this.$(".qc-recent-list").html(
					rows.length
						? rows
								.map(
									(r) => `
							<a class="qc-recent-row ${can_open("Quick Entry") ? "" : "qc-open-bill"}" data-name="${esc(r.name)}" ${
								can_open("Quick Entry") ? `href="/app/quick-entry/${encodeURIComponent(r.name)}"` : ""
							}>
								<span class="indicator-pill ${r.entry_type === "Billing" ? "green" : "blue"}">
									${r.entry_type === "Billing" ? __("Bill") : __("Receipt")}</span>
								<span class="qc-recent-name">${esc(r.customer_name || r.stock_entry || r.name)}</span>
								<span class="qc-recent-meta">${esc(r.name)} · ${frappe.datetime.comment_when(r.creation, true)}</span>
								<b>${format_currency(bill_total(r), r.currency)}</b>
							</a>`
								)
								.join("")
						: `<div class="qc-hint">${__("No entries yet.")}</div>`
				);
			});
	}

	// -----------------------------------------------------------------
	// Submit
	// -----------------------------------------------------------------

	submit() {
		if (!["Billing", "Stock Receipt"].includes(this.mode) || this.busy || !this.cart.length) return;
		if (this.cart.some((r) => r.loading)) {
			frappe.show_alert({ message: __("Fetching rates, try again in a moment."), indicator: "orange" });
			return;
		}
		const billing = this.mode === "Billing";
		const data = this.bill_data();
		const editing = !billing && this.editing;
		if (editing) data.remarks = editing.remarks || null;

		this.busy = true;
		this.refresh();
		frappe
			.call({
				method: editing ? `${QC_API}.amend_entry` : `${QC_API}.make_entry`,
				args: editing ? { name: editing.name, data } : { data },
				freeze: true,
				freeze_message: billing
					? __("Saving bill…")
					: editing
					? __("Updating receipt…")
					: __("Receiving stock…"),
			})
			.then(({ message }) => {
				frappe.show_alert({ message: __("{0} saved", [message.name]), indicator: "green" });
				const result = message;
				this.clear();
				this.show_result(result);
				this.focus_search(); // ready for the next bill at once; printing runs on its own
				if (result.auto_print && result.entry_type === "Billing") this.print_entry(result.name, true);
				this.load_recent();
				this.load_stock();
				if (editing && this.mode === "Manage") this.load_pane("bills");
			})
			.always(() => {
				this.busy = false;
				this.refresh();
			});
	}
}

function can_open(doctype) {
	try {
		return frappe.model.can_read(doctype);
	} catch (e) {
		return false;
	}
}

// A link when the user may open the document, plain text otherwise.
function link_to(doctype, name) {
	const label = frappe.utils.escape_html(name);
	if (!can_open(doctype)) return `<span>${label}</span>`;
	return `<a href="/app/${frappe.router.slug(doctype)}/${encodeURIComponent(name)}">${label}</a>`;
}

function bill_total(r) {
	return flt(r.rounded_total) || flt(r.grand_total) || flt(r.total);
}

function pdf_url(name) {
	return `/api/method/${QC_API}.download_bill_pdf?name=${encodeURIComponent(name)}`;
}

// Print without leaving the counter: the bill goes into a hidden frame and
// the browser's print dialog opens (pick the receipt printer once; Chrome
// remembers it).
// "Auto" -> RawBT on Android, Direct elsewhere.
function counter_print_method(defaults) {
	const method = (defaults && defaults.print_method) || "Auto";
	if (method !== "Auto") return method;
	return /Android/i.test(navigator.userAgent || "") ? "RawBT (Android)" : "Direct (PC)";
}

// Receipt text to the RawBT app (Android): it prints at once on the printer set
// up in RawBT, with no print window. Without RawBT, Android offers to install it.
function print_rawbt(text) {
	const a = document.createElement("a");
	a.href = `intent:${encodeURIComponent(text)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
	a.style.display = "none";
	document.body.appendChild(a);
	a.click();
	setTimeout(() => a.remove(), 1000);
}

function print_html(html, done) {
	const old = document.getElementById("qc-print-frame");
	if (old) old.remove();
	const frame = document.createElement("iframe");
	frame.id = "qc-print-frame";
	frame.setAttribute("aria-hidden", "true");
	frame.tabIndex = -1;
	Object.assign(frame.style, {
		position: "fixed",
		right: "0",
		bottom: "0",
		width: "0",
		height: "0",
		border: "0",
		visibility: "hidden",
	});
	let printed = false;
	frame.onload = () => {
		if (printed) return;
		printed = true;
		// Let fonts and images (logo) settle first.
		setTimeout(() => {
			frame.contentWindow.focus();
			frame.contentWindow.print(); // returns once printed (or the window is closed)
			if (done) setTimeout(done, 0);
		}, 250);
	};
	// The print view's own "Print / Get PDF" bar must never reach the paper.
	frame.srcdoc = String(html || "").replace(
		"</head>",
		"<style>.print-hide, .action-banner { display: none !important; }</style></head>"
	);
	document.body.appendChild(frame);
}

function qty_text(value) {
	const v = flt(value);
	return Number.isInteger(v) ? String(v) : format_number(v, null, 2);
}

// Frappe doesn't send "change" when a Link box is emptied by hand: do it on blur,
// so clearing the customer goes back to walk-in (and its prices).
function clear_on_empty(field) {
	field.$input.on("blur", () => {
		setTimeout(() => {
			if (!field.$input.val() && field.value) field.set_value("");
		}, 300);
	});
	return field;
}
