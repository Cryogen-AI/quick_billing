// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

// Quick Counter: a simple till screen on top of the Quick Entry doctype.
//   Dashboard      the period at a glance (counter_page.get_dashboard)
//   Billing        tap or scan items, pick how it is paid, submit: a Sales Order
//                  (and its Payment Entry; the bill can go out on WhatsApp)
//   Stock Receipt  the same list, received from a supplier: a Material Receipt
//   Stock          what the warehouse has; new items, edit items
//   Sales          bills of a period, by item / date / cashier, CSV
//   Manage         bills, customers, item groups and settings (managers)
// Everything is validated and created by Quick Entry itself. Lists follow the
// user's User Permissions (Company, Customer, Item Group ...).
// The page fills the screen and brings its own messages, forms and pick lists
// (QC_UI, QCPick); light and dark follow the desk until the user picks one.

const QC_API = "quick_billing.quick_entry.doctype.quick_entry.quick_entry";
const QC_PAGE = "quick_billing.quick_entry.counter_page";

// ---------------------------------------------------------------------
// Icons (inline SVG: nothing to load, coloured by the CSS)
// ---------------------------------------------------------------------

const QC_ICONS = {
	home: '<path d="M4 11 12 4l8 7v8a1.500 1.500 0 0 1-1.500 1.500H15v-6H9v6H5.500A1.500 1.500 0 0 1 4 19z"/>',
	cart: '<path d="M3 4h2.200l2.300 11h10.300l2.200-8H6.200"/><circle cx="9" cy="19" r="1.500"/><circle cx="16.500" cy="19" r="1.500"/>',
	receive: '<path d="M4 8.500 12 4l8 4.500v7L12 20l-8-4.500z"/><path d="M12 9v6M9.500 12.500 12 15l2.500-2.500"/>',
	box: '<path d="M4 8 12 3.500 20 8v8l-8 4.500L4 16z"/><path d="M4 8l8 4.500L20 8M12 12.500v8"/>',
	chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
	gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v2.500M12 18v2.500M3.500 12H6M18 12h2.500M6 6l1.800 1.800M16.200 16.200 18 18M18 6l-1.800 1.800M7.800 16.200 6 18"/>',
	sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
	grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
	list: '<path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
	search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4 4"/>',
	scan: '<path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M8 9v6M12 9v6M16 9v6"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	bell: '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4S6 15 6 10z"/><path d="M10 20a2.200 2.200 0 0 0 4 0"/>',
	sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
	moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
	down: '<path d="m6.500 9.500 5.500 5.500 5.500-5.500"/>',
	arrow: '<path d="M5 12h14M13.500 6.500 19 12l-5.500 5.500"/>',
	check: '<path d="m6.500 12.500 3.700 3.700 7.300-8"/>',
	alert: '<path d="M12 6.500v7M12 17.500h.01" stroke-width="2.600"/>',
	question: '<path d="M9 9.200a3 3 0 1 1 4.400 2.700c-1 .5-1.400 1-1.400 2.100M12 17.600h.01" stroke-width="2.300"/>',
	info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.600h.01"/>',
	image: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600"/><path d="m4 17 5-4 3.500 2.800L16 12l4.500 4.500"/>',
	edit: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z"/><path d="m13.500 7 3.500 3.500"/>',
	trash: '<path d="M5 7h14M9.500 7V4.500h5V7M7 7l.800 12.500h8.400L17 7M10.500 10.500v6M13.500 10.500v6"/>',
	refresh: '<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M19.800 3.500v4.300h-4.300"/>',
	print: '<path d="M7 9V4h10v5M7 17H5a1.500 1.500 0 0 1-1.500-1.500v-5A1.500 1.500 0 0 1 5 9h14a1.500 1.500 0 0 1 1.500 1.500v5A1.500 1.500 0 0 1 19 17h-2"/><path d="M7 14h10v6H7z"/>',
	file: '<path d="M6 3.500h8l4 4v13H6z"/><path d="M14 3.500v4h4M9 12h6M9 15.500h6"/>',
	download: '<path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 20h14"/>',
	user: '<circle cx="12" cy="8.500" r="3.500"/><path d="M5 20c.6-3.800 3.300-5.500 7-5.500s6.400 1.700 7 5.500"/>',
	users: '<circle cx="9" cy="9" r="3"/><path d="M3.500 19c.4-3.300 2.500-4.800 5.500-4.800s5.100 1.500 5.500 4.800M15.500 6.300a3 3 0 0 1 0 5.400M17 14.600c2 .6 3.200 2 3.500 4.400"/>',
	phone: '<path d="M4.500 19.500 5.700 16a7.500 7.500 0 1 1 2.600 2.500z"/><path d="M9.500 9.500c0 3 2 5 5 5"/>',
	cash: '<rect x="2.500" y="6" width="19" height="12" rx="2.500"/><circle cx="12" cy="12" r="2.600"/><path d="M6 12h.01M18 12h.01" stroke-width="2.400"/>',
	clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
	calendar: '<rect x="4" y="5" width="16" height="15.500" rx="2.500"/><path d="M4 9.500h16M8.500 3v4M15.500 3v4"/>',
	bills: '<path d="M5.500 3.500h13v17l-2.200-1.500-2.150 1.500L12 19l-2.150 1.500L7.700 19l-2.200 1.500z"/><path d="M9 8h6M9 11.500h6M9 15h3.500"/>',
	trend: '<path d="M4 17 9.500 11l3.500 3.500L20 7M15 7h5v5"/>',
	trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.500H4.500c0 3 1.500 4.500 3.700 4.800M16 5.500h3.500c0 3-1.500 4.500-3.700 4.800M12 13v3.500M8.500 20h7M10 16.500h4V20h-4z"/>',
	folder: '<path d="M4 6.500A1.500 1.500 0 0 1 5.500 5H10l2 2.500h6.500A1.500 1.500 0 0 1 20 9v8.500a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500z"/>',
	store: '<path d="M4 9.500 5.500 4h13L20 9.500M5 11v9h14v-9M4 9.500a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0 2.700 2.700 0 0 0 5.300 0M10 20v-5h4v5"/>',
	desk: '<rect x="4" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1.500"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1.500"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1.500"/>',
	logout: '<path d="M10 4H6.500A1.500 1.500 0 0 0 5 5.500v13A1.500 1.500 0 0 0 6.500 20H10M14.500 8l4 4-4 4M18 12H9.500"/>',
	close: '<path d="m6.500 6.500 11 11M17.500 6.500l-11 11"/>',
};

function qc_icon(name) {
	return `<svg class="qc-ico qc-ico-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
		QC_ICONS[name] || ""
	}</svg>`;
}

const qc_esc = (text) => frappe.utils.escape_html(text === undefined || text === null ? "" : String(text));

// The rows of a Frappe link search ([name, title, note]) as a pick list shows them.
function qc_search(method, filters) {
	return (txt) =>
		frappe
			.xcall(`${QC_API}.${method}`, {
				doctype: "",
				txt: txt || "",
				searchfield: "name",
				start: 0,
				page_len: 20,
				filters: (typeof filters === "function" ? filters() : filters) || {},
			})
			.then((rows) =>
				(rows || []).map((r) => ({
					value: r[0],
					label: r[1] || r[0],
					sub: [r[1] && r[1] !== r[0] ? r[0] : "", r[2]].filter(Boolean).join(" · "),
				}))
			);
}

// ---------------------------------------------------------------------
// Pick list: type to search, arrows + Enter or a tap to pick, empty to clear.
// ---------------------------------------------------------------------

class QCPick {
	constructor($host, { search, placeholder, value, label, on_change, id, name }) {
		this.search = search;
		this.on_change = on_change;
		this.value = value || "";
		this.label = label || value || "";
		this.rows = [];
		this.at = -1;
		this.asked = 0;
		this.$el = $(`<div class="qc-pick">
			<input type="text" class="form-control qc-input" autocomplete="off" role="combobox" aria-expanded="false"
				${id ? `id="${id}"` : ""} ${name ? `data-pick="${name}"` : ""} placeholder="${qc_esc(placeholder || "")}">
			<button type="button" class="qc-pick-x" tabindex="-1" aria-label="${__("Clear")}">${qc_icon("close")}</button>
			${qc_icon("down")}
			<div class="qc-pick-list hidden" role="listbox"></div>
		</div>`).appendTo($host.empty());
		this.$input = this.$el.find("input").val(this.label);
		this.$list = this.$el.find(".qc-pick-list");
		this.$input.on("focus", () => {
			this.$input.trigger("select");
			this.load("");
		});
		this.$input.on("input", () => {
			clearTimeout(this.timer);
			this.timer = setTimeout(() => this.load(this.$input.val()), 200);
		});
		this.$input.on("keydown", (e) => this.key(e));
		this.$input.on("blur", () => this.leave());
		this.$list.on("mousedown", (e) => e.preventDefault()); // keep the focus
		this.$list.on("click", ".qc-pick-row", (e) => this.pick(this.rows[$(e.currentTarget).data("idx")]));
		this.$el.find(".qc-pick-x").on("mousedown", (e) => {
			e.preventDefault();
			this.pick({ value: "", label: "" });
		});
		this.paint();
	}

	load(txt) {
		const asked = ++this.asked;
		return this.search(txt).then((rows) => {
			if (asked !== this.asked || !this.$input.is(":focus")) return;
			this.rows = rows;
			this.at = txt && rows.length ? 0 : rows.findIndex((r) => r.value === this.value);
			this.$list
				.html(
					rows.length
						? rows
								.map(
									(r, i) => `<div class="qc-pick-row" role="option" data-idx="${i}">
										<span>${qc_esc(r.label)}</span>${r.sub ? `<small>${qc_esc(r.sub)}</small>` : ""}</div>`
								)
								.join("")
						: `<div class="qc-pick-none">${__("Nothing found")}</div>`
				)
				.removeClass("hidden");
			this.$input.attr("aria-expanded", "true");
			this.mark();
		}, () => {});
	}

	mark() {
		const $rows = this.$list.find(".qc-pick-row").removeClass("active");
		const el = $rows.eq(this.at).addClass("active").get(0);
		if (this.at >= 0 && el) el.scrollIntoView({ block: "nearest" });
	}

	is_open() {
		return !this.$list.hasClass("hidden");
	}

	key(e) {
		if (e.key === "Escape" && this.is_open()) {
			e.preventDefault();
			e.stopPropagation();
			this.$input.val(this.label);
			return this.hide();
		}
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (!this.is_open()) return this.load("");
			const n = this.rows.length;
			if (n) this.at = (this.at + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
			return this.mark();
		}
		if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && this.is_open()) {
			e.preventDefault();
			e.stopPropagation(); // picks; doesn't save the form around it
			if (this.rows[this.at]) this.pick(this.rows[this.at]);
		}
	}

	// Left without picking: empty clears, anything else goes back to what was picked.
	leave() {
		clearTimeout(this.timer);
		this.asked++;
		if (!this.$input.val().trim() && this.value) this.pick({ value: "", label: "" });
		else this.$input.val(this.label);
		this.hide();
	}

	hide() {
		this.$list.addClass("hidden");
		this.$input.attr("aria-expanded", "false");
	}

	pick(row) {
		if (!row) return;
		const changed = row.value !== this.value;
		this.set(row.value, row.label);
		this.hide();
		if (changed && this.on_change) this.on_change(this.value);
	}

	set(value, label) {
		this.value = value || "";
		this.label = label || value || "";
		this.$input.val(this.label);
		this.paint();
	}

	paint() {
		this.$el.toggleClass("qc-picked", !!this.value);
	}
}

// ---------------------------------------------------------------------
// Messages, questions, forms and the busy screen, in the page's own design
// ---------------------------------------------------------------------

const QC_UI = {
	$root: null, // .qc-wrap: gives the colours
	open: [], // boxes on the screen, the last on top
	busy_count: 0,
	saved: null,

	is_open() {
		return QC_UI.open.length > 0;
	},

	clean(html) {
		const text = html === undefined || html === null ? "" : String(html);
		return frappe.dom && frappe.dom.remove_script_and_style ? frappe.dom.remove_script_and_style(text) : text;
	},

	kind(indicator) {
		return { green: "ok", red: "error", orange: "warn", yellow: "warn" }[indicator] || "info";
	},

	icon(kind) {
		return qc_icon({ ok: "check", error: "alert", warn: "alert", ask: "question" }[kind] || "info");
	},

	// message: text, or {message, subtitle, indicator} as frappe.show_alert takes it
	toast(message, seconds) {
		const m = typeof message === "string" ? { message } : message || {};
		const kind = QC_UI.kind(m.indicator);
		let $box = QC_UI.$root.children(".qc-toasts");
		if (!$box.length) $box = $('<div class="qc-toasts" role="status" aria-live="polite"></div>').appendTo(QC_UI.$root);
		const html = QC_UI.clean(m.message || m.title);
		// The same message again: not a second copy.
		$box.children().filter((i, el) => $(el).data("html") === html).remove();
		$box.children(".qc-is-warn, .qc-is-error").remove(); // answered, or the newer one counts
		while ($box.children().length > 1) $box.children().first().remove();
		const $toast = $(`
			<div class="qc-toast qc-is-${kind}">
				<span class="qc-toast-icon">${QC_UI.icon(kind)}</span>
				<div class="qc-toast-text"><div>${html}</div>${m.subtitle ? `<small>${QC_UI.clean(m.subtitle)}</small>` : ""}</div>
				<button type="button" class="qc-x" aria-label="${__("Close")}">&times;</button>
			</div>`)
			.data("html", html)
			.appendTo($box);
		const close = () => $toast.remove();
		$toast.find(".qc-x").on("click", close);
		setTimeout(close, 1000 * (seconds || (kind === "ok" || kind === "info" ? 3.5 : 5)));
		return $toast;
	},

	// The box all questions, messages and forms share.
	// buttons: [{label, primary, danger, action(box)}]; the box closes unless the action returns false.
	box({ title, kind, body, buttons, on_close, cls }) {
		const last_focus = document.activeElement;
		const id = `qc-box-title-${Date.now()}`;
		const $layer = $(`
			<div class="qc-layer">
				<div class="qc-box ${cls || ""} qc-is-${kind || "info"}" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1">
					<button type="button" class="qc-x" aria-label="${__("Close")}">&times;</button>
					<div class="qc-box-head">
						<span class="qc-box-icon">${QC_UI.icon(kind)}</span>
						<h2 id="${id}"></h2>
					</div>
					<div class="qc-box-body"></div>
					<div class="qc-box-foot"></div>
				</div>
			</div>`);
		$layer.find("h2").text(title);
		$layer.find(".qc-box-body").append(body);
		const box = {
			$layer,
			$body: $layer.find(".qc-box-body"),
			closed: false,
			close(done) {
				if (box.closed) return;
				box.closed = true;
				QC_UI.open = QC_UI.open.filter((b) => b !== box);
				$layer.remove();
				if (last_focus && last_focus.isConnected && last_focus.focus) last_focus.focus({ preventScroll: true });
				on_close && on_close(!!done);
			},
		};
		const run = (b) => {
			if (b.action && b.action(box) === false) return;
			box.close(true);
		};
		(buttons || []).forEach((b) =>
			$('<button type="button" class="btn qc-box-btn"></button>')
				.addClass(b.primary ? "qc-box-yes" : "qc-box-no")
				.toggleClass("qc-box-danger", !!b.danger)
				.text(b.label)
				.on("click", () => (b.primary ? run(b) : b.keep ? b.action(box) : box.close()))
				.appendTo($layer.find(".qc-box-foot"))
		);
		$layer.find(".qc-x").on("click", () => box.close());
		$layer.on("mousedown", (e) => e.target === $layer.get(0) && box.close());
		$layer.on("keydown", (e) => {
			e.stopPropagation(); // not for the counter, nor the desk's shortcuts
			if (e.key === "Escape") {
				e.preventDefault();
				return box.close();
			}
			if (e.key === "Enter" && $(e.target).is("input, select")) {
				e.preventDefault();
				return $layer.find(".qc-box-yes").trigger("click");
			}
			if (e.key !== "Tab") return;
			const $all = $layer.find("button, input, select, textarea, summary").filter(":visible:not(:disabled)");
			const at = $all.index(document.activeElement);
			if (e.shiftKey ? at <= 0 : at === $all.length - 1) {
				e.preventDefault();
				$all.eq(e.shiftKey ? $all.length - 1 : 0).trigger("focus");
			}
		});
		$layer.appendTo(QC_UI.$root);
		QC_UI.open.push(box);
		const $first = $layer.find(".qc-box-body input, .qc-box-body select").filter(":visible").first();
		($first.length ? $first : $layer.find(".qc-box-yes").first()).trigger("focus");
		return box;
	},

	confirm({ title, message, yes, no, danger, action, reject }) {
		return QC_UI.box({
			title: title || __("Please confirm"),
			kind: danger ? "error" : "ask",
			body: `<div class="qc-box-text">${QC_UI.clean(message)}</div>`,
			buttons: [
				{ label: no || __("No") },
				{ label: yes || __("Yes"), primary: true, danger, action: () => void 0 },
			],
			on_close: (done) => (done ? action && action() : reject && reject()),
		});
	},

	// A message to read. Several at once (a refused bill) share one box.
	message(data, title) {
		if (Array.isArray(data)) data = { message: data };
		else if (typeof data === "string") {
			let parsed = null;
			if (data.charAt(0) === "{") {
				try {
					parsed = JSON.parse(data);
				} catch (e) {
					parsed = null;
				}
			}
			data = parsed || { message: data, title };
		}
		data = data || {};
		if (data.as_list && Array.isArray(data.message)) {
			data = { ...data, message: `<ul>${data.message.map((m) => `<li>${m}</li>`).join("")}</ul>`, as_list: 0 };
		} else if (data.as_table && Array.isArray(data.message)) {
			const rows = data.message.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("");
			data = { ...data, message: `<table>${rows}</table>`, as_table: 0 };
		}
		if (Array.isArray(data.message)) {
			let list = data.message.map((m) => {
				if (typeof m !== "string") return m;
				try {
					return JSON.parse(m);
				} catch (e) {
					return { message: m };
				}
			});
			const refused = list.filter((m) => m && m.raise_exception);
			if (refused.length) list = refused;
			list.forEach((m) => QC_UI.message(m));
			return;
		}
		if (data.alert || data.toast) return QC_UI.toast(data);
		const html = `<div class="qc-box-text">${QC_UI.clean(data.message)}</div>`;
		const shown = QC_UI.open.find((b) => b.is_message);
		if (shown) {
			if (!shown.$body.html().includes(html)) shown.$body.append(html);
			return shown;
		}
		const refused = data.raise_exception || data.indicator === "red";
		const own_title = data.title && data.title !== __("Message") && data.title !== "Message" ? data.title : "";
		const box = QC_UI.box({
			title: own_title || (refused ? __("Please check") : __("Message")),
			kind: refused ? "warn" : QC_UI.kind(data.indicator),
			body: html,
			buttons: [{ label: __("OK"), primary: true }],
		});
		box.is_message = true;
		return box;
	},

	// The server failed (not a refusal): what happened, the details folded away.
	server_error(xhr) {
		let detail = "";
		try {
			const exc = JSON.parse(xhr.responseText).exc;
			const text = exc ? JSON.parse(exc).join("\n") : "";
			detail = text.trim().split("\n").pop();
		} catch (e) {
			detail = "";
		}
		const esc = frappe.utils.escape_html;
		QC_UI.message({
			title: __("Something went wrong"),
			indicator: "red",
			message:
				__("The server could not finish this. Try again, and tell your administrator if it happens again.") +
				(detail ? `<details><summary>${__("Details")}</summary><code>${esc(detail)}</code></details>` : ""),
		});
	},

	busy(message) {
		QC_UI.busy_count++;
		let $busy = QC_UI.$root.children(".qc-busy");
		if (!$busy.length) {
			$busy = $(
				'<div class="qc-busy" role="status"><div><span class="qc-spin"></span><span class="qc-busy-text"></span></div></div>'
			).appendTo(QC_UI.$root);
		}
		$busy.find(".qc-busy-text").text(typeof message === "string" && message ? message : __("Please wait..."));
	},

	idle() {
		QC_UI.busy_count = Math.max(0, QC_UI.busy_count - 1);
		if (!QC_UI.busy_count) QC_UI.$root.children(".qc-busy").remove();
	},

	// Form in a box. fields: [{name, label, type, value, value_label, options, search, optional, prefix, placeholder,
	// help, half, read_only, show(values), check(value, values)}]; type: text (default), money, number, select, check,
	// pick, heading. save(values) returns a promise; a refusal of the server opens above and the form stays as typed.
	form({ title, intro, note, fields, yes, no, save, on_close, wide }) {
		const picks = {};
		const input = (f) => {
			const attrs = `class="form-control qc-input" name="${f.name}" id="qc-f-${f.name}" ${f.read_only ? "readonly" : ""}`;
			if (f.type === "pick") return `<div class="qc-f-pick" data-name="${f.name}"></div>`;
			if (f.type === "select")
				return `<select ${attrs}>${f.options
					.map((o) => (Array.isArray(o) ? o : [o, o]))
					.map(([v, l]) => `<option value="${qc_esc(v)}">${qc_esc(l)}</option>`)
					.join("")}</select>`;
			if (f.type === "money")
				return `<div class="qc-f-money"><span>${qc_esc(f.prefix || "")}</span><input type="number" min="0" step="any"
					inputmode="decimal" ${attrs} placeholder="0"></div>`;
			if (f.type === "number")
				return `<input type="number" min="0" step="any" inputmode="decimal" ${attrs} placeholder="0">`;
			return `<input type="${f.type === "tel" ? "tel" : "text"}" maxlength="140" autocomplete="off" ${attrs} placeholder="${qc_esc(
				f.placeholder || ""
			)}">`;
		};
		const row = (f) => {
			if (f.type === "heading") return `<div class="qc-f qc-f-heading" data-name="${f.name}">${f.label}</div>`;
			if (f.type === "check")
				return `<div class="qc-f" data-name="${f.name}"><label class="qc-switch-row"><span>${f.label}${
					f.help ? `<small>${f.help}</small>` : ""
				}</span>${qc_switch(f.name)}</label><div class="qc-f-error"></div></div>`;
			return `<div class="qc-f ${f.half ? "qc-f-half" : ""}" data-name="${f.name}">
				<label class="qc-label" for="qc-f-${f.name}">${f.label}${
				f.optional ? ` <span class="qc-optional">(${__("Optional")})</span>` : ""
			}</label>${input(f)}${f.help ? `<div class="qc-f-help">${f.help}</div>` : ""}<div class="qc-f-error" role="alert"></div></div>`;
		};
		const $form = $(`<div class="qc-form">
			${intro ? `<p class="qc-form-intro">${intro}</p>` : ""}
			<div class="qc-f-grid">${fields.map(row).join("")}</div>
			${note ? `<p class="qc-form-note">${note}</p>` : ""}
		</div>`);
		const cell = (name) => $form.find(`.qc-f[data-name="${name}"]`);
		const el = (name) => cell(name).find("input, select").first();
		const values = () => {
			const out = {};
			fields.forEach((f) => {
				if (f.type === "heading") return;
				if (f.type === "pick") out[f.name] = picks[f.name].value;
				else if (f.type === "check") out[f.name] = el(f.name).prop("checked") ? 1 : 0;
				else out[f.name] = String(el(f.name).val() || "").trim();
			});
			return out;
		};
		const refresh = () => {
			const v = values();
			fields.forEach((f) => f.show && cell(f.name).toggleClass("hidden", !f.show(v)));
		};
		const error = (name, text) => {
			cell(name).toggleClass("qc-f-bad", !!text).find(".qc-f-error").text(text || "");
			if (text) el(name).trigger("focus");
		};
		fields.forEach((f) => {
			if (f.type === "pick") {
				picks[f.name] = new QCPick($form.find(`.qc-f-pick[data-name="${f.name}"]`), {
					search: f.search,
					placeholder: f.placeholder,
					value: f.value,
					label: f.value_label,
					id: `qc-f-${f.name}`,
					on_change: () => {
						error(f.name, "");
						refresh();
					},
				});
			} else if (f.type === "check") el(f.name).prop("checked", !!f.value);
			else if (f.value !== undefined && f.value !== null) el(f.name).val(f.value);
		});
		$form.on("input change", ":input", function () {
			const name = $(this).closest(".qc-f").data("name");
			if (!picks[name]) error(name, "");
			refresh();
		});
		refresh();
		let saving = false;
		const box = QC_UI.box({
			title,
			kind: "form",
			cls: `qc-box-form ${wide ? "qc-box-wide" : ""}`,
			body: $form,
			on_close,
			buttons: [
				{ label: no || __("Cancel") },
				{
					label: yes || __("Save"),
					primary: true,
					action: () => {
						if (saving) return false;
						const v = values();
						for (const f of fields) {
							if (f.show && !f.show(v)) continue;
							const problem = f.check && f.check(v[f.name], v);
							if (problem) {
								error(f.name, problem);
								return false;
							}
						}
						saving = true;
						const $yes = box.$layer.find(".qc-box-yes").prop("disabled", true).addClass("qc-saving");
						Promise.resolve(save(v))
							.then(() => box.close(true))
							.catch(() => {})
							.finally(() => {
								saving = false;
								$yes.prop("disabled", false).removeClass("qc-saving");
							});
						return false;
					},
				},
			],
		});
		return box;
	},

	// ---- in the place of Frappe's popups, only while the counter is open ----

	install() {
		if (QC_UI.saved || !QC_UI.$root) return;
		const put = (owner, name, fn) => {
			if (!owner) return;
			QC_UI.saved.push([owner, name, owner[name], fn]);
			owner[name] = fn;
		};
		QC_UI.saved = [];
		const ask = (message, action, reject, yes, no) => QC_UI.confirm({ message, action, reject, yes, no });
		put(frappe, "msgprint", QC_UI.message);
		put(window, "msgprint", QC_UI.message);
		put(frappe, "show_alert", QC_UI.toast);
		put(frappe, "toast", QC_UI.toast);
		put(frappe, "confirm", ask);
		put(frappe.dom, "freeze", QC_UI.busy);
		// Frappe froze the screen itself while it opened the page: that one is
		// still Frappe's to take away.
		const unfreeze = frappe.dom.unfreeze;
		put(frappe.dom, "unfreeze", () => (QC_UI.busy_count ? QC_UI.idle() : unfreeze.call(frappe.dom)));
		put(frappe.request, "report_error", QC_UI.server_error);
		// Newer Frappe (v16) has its toasts here too.
		if (frappe.ui && typeof frappe.ui.toast === "function") put(frappe.ui, "toast", QC_UI.toast);
	},

	uninstall() {
		(QC_UI.saved || []).forEach(([owner, name, original, mine]) => {
			if (owner[name] === mine) owner[name] = original;
		});
		QC_UI.saved = null;
		QC_UI.open.slice().forEach((b) => b.close());
		QC_UI.busy_count = 0;
		QC_UI.$root && QC_UI.$root.children(".qc-toasts, .qc-busy").remove();
	},
};

const qc_switch = (name, attrs) =>
	`<span class="qc-switch"><input type="checkbox" name="${name}" id="qc-f-${name}" ${attrs || ""}><i></i></span>`;

frappe.pages["quick-counter"].on_page_load = function (wrapper) {
	wrapper.quick_counter = new QuickCounter(wrapper);
	$(wrapper).on("hide", () => {
		document.documentElement.classList.remove("qc-full-screen");
		QC_UI.uninstall();
	});
};

frappe.pages["quick-counter"].on_page_show = function (wrapper) {
	document.documentElement.classList.add("qc-full-screen");
	QC_UI.install();
	const qc = wrapper.quick_counter;
	if (qc) setTimeout(() => qc.focus_search(), 200);
};

const QC_VIEWS = {
	Dashboard: { icon: "home", label: () => __("Dashboard"), short: () => __("Home"), sub: () => __("Your business at a glance") },
	Billing: { icon: "cart", label: () => __("Quick Billing"), short: () => __("Bill"), sub: () => __("Fast. Simple. Smart.") },
	"Stock Receipt": { icon: "receive", label: () => __("Stock Receipt"), short: () => __("Receive"), sub: () => __("Record new stock") },
	Stock: { icon: "box", label: () => __("Stock"), short: () => __("Stock"), sub: () => __("Manage your inventory") },
	Sales: { icon: "chart", label: () => __("Sales"), short: () => __("Sales"), sub: () => __("Track your sales and performance") },
	Manage: { icon: "gear", label: () => __("Manage"), short: () => __("Manage"), sub: () => __("Configure your counter") },
};
const QC_PERIODS = [
	["today", () => __("Today")],
	["week", () => __("Last 7 Days")],
	["month", () => __("This Month")],
	["last_month", () => __("Last Month")],
	["year", () => __("This Year")],
];
const QC_PAY_LATER = "Pay Later";

class QuickCounter {
	constructor(wrapper) {
		this.page = frappe.ui.make_app_page({ parent: wrapper, title: __("Quick Counter"), single_column: true });
		// The bill and the receipt each keep their own lines.
		this.carts = { Billing: [], "Stock Receipt": [] };
		this.mode = "Billing";
		this.view = "Billing";
		this.defaults = {};
		this.catalog = [];
		this.busy = false;
		this.is_manager = !!(frappe.boot.quick_counter_manager || qc_can_open("Quick Entry"));
		$(this.page.wrapper).find(".page-head .page-actions").addClass("hidden");
		this.render();
		// What others put in the page's menu ("Install App") goes in ours: Frappe's isn't seen.
		this.page.add_menu_item = (label, action) => {
			const $item = $(`<button type="button" role="menuitem">${qc_icon("download")}<span></span></button>`);
			$item.find("span").text(label);
			$item.insertBefore(this.$(".qc-user-menu [data-go=profile]")).on("click", () => {
				this.toggle_menu(false);
				action();
			});
			return $item;
		};
		this.make_controls();
		this.bind();
		this.set_view("Billing");
		this.init_company();
	}

	get cart() {
		return this.carts[this.mode];
	}

	set cart(rows) {
		this.carts[this.mode] = rows;
	}

	billing() {
		return this.mode === "Billing";
	}

	company() {
		return this._company || "";
	}

	// -----------------------------------------------------------------
	// Layout
	// -----------------------------------------------------------------

	render() {
		const desk = !this.counter_only();
		const settings = desk && qc_can_write("Quick Entry Settings");
		const nav = Object.entries(QC_VIEWS)
			.map(
				([view, v]) => `<button type="button" class="qc-nav-btn ${view === "Manage" ? "qc-manager-only" : ""}" data-view="${view}"
					role="tab">${qc_icon(v.icon)}<span class="qc-nav-long">${v.label()}</span><span class="qc-nav-short">${v.short()}</span></button>`
			)
			.join("");
		const logo = `<img class="qc-logo" src="/assets/quick_billing/images/pwa/logo.png" alt="">`;
		const stat = (key, icon, label, tone) => `<div class="qc-card qc-stat qc-tone-${tone}" data-stat="${key}">
			<span class="qc-stat-icon">${qc_icon(icon)}</span><div><span class="qc-stat-label">${label}</span>
			<b class="qc-stat-value">–</b><small class="qc-stat-note"></small></div></div>`;
		const empty = (icon, text) => `<div class="qc-none">${qc_icon(icon)}<span>${text}</span></div>`;

		this.$body = $(`
		<div class="qc-wrap">
			<aside class="qc-side">
				<div class="qc-side-brand">${logo}<b>Cryogen.Ai</b></div>
				<nav class="qc-nav" role="tablist">${nav}</nav>
				<button type="button" class="qc-nav-btn qc-side-settings qc-manager-only" data-go-settings="1">${qc_icon("sliders")}<span>${__(
					"Settings"
				)}</span></button>
			</aside>

			<header class="qc-top">
				${logo}
				<span class="qc-title-icon"></span>
				<div class="qc-title"><h1></h1><p></p></div>
				<select class="form-control qc-input qc-company hidden" aria-label="${__("Company")}"></select>
				<div class="qc-now">${qc_icon("calendar")}<span></span></div>
				<button type="button" class="qc-round qc-theme-btn" aria-label="${__("Light or dark")}" title="${__("Light or dark")}"></button>
				${desk ? `<button type="button" class="qc-round qc-bell" title="${__("Notifications")}" aria-label="${__("Notifications")}">${qc_icon("bell")}</button>` : ""}
				<div class="qc-user">
					<button type="button" class="qc-avatar" aria-haspopup="true" aria-expanded="false" aria-label="${__("User Menu")}">${qc_esc(
						this.user_initials()
					)}</button>
					<div class="qc-user-menu hidden" role="menu">
						<div class="qc-user-name">${qc_esc(this.user_name())}</div>
						${desk ? `<button type="button" role="menuitem" data-go="desk">${qc_icon("desk")}${__("Go to Desk")}</button>` : ""}
						${settings ? `<button type="button" role="menuitem" data-go="settings">${qc_icon("gear")}${__("All Settings")}</button>` : ""}
						<button type="button" role="menuitem" data-go="profile">${qc_icon("user")}${__("My Profile")}</button>
						<button type="button" role="menuitem" data-go="logout">${qc_icon("logout")}${__("Log out")}</button>
					</div>
				</div>
			</header>

			<main class="qc-content">
				<div class="qc-setup hidden"></div>

				<section class="qc-view qc-counter" data-views="Billing|Stock Receipt">
					<div class="qc-card qc-catalog">
						<div class="qc-search">
							<label class="qc-search-box">${qc_icon("search")}
								<input type="search" class="form-control qc-item-search" autocomplete="off" enterkeyhint="done"
									placeholder="${__("Scan barcode or search item…")}" aria-label="${__("Scan barcode or search item")}">
								<button type="button" class="qc-scan" title="${__("Scan with the camera")}" aria-label="${__(
									"Scan with the camera"
								)}">${qc_icon("scan")}</button>
							</label>
							<div class="qc-look" role="group" aria-label="${__("Item view")}">
								<button type="button" data-look="grid" title="${__("Grid")}" aria-label="${__("Grid")}">${qc_icon("grid")}</button>
								<button type="button" data-look="list" title="${__("List")}" aria-label="${__("List")}">${qc_icon("list")}</button>
							</div>
							<button type="button" class="btn qc-btn qc-recent-btn" title="${__("Recent Transactions")}">${qc_icon("clock")}<span>${__(
								"Recent"
							)}</span></button>
							<button type="button" class="btn qc-btn qc-new-item">${qc_icon("plus")}<span>${__("New Item")}</span></button>
						</div>
						<div class="qc-groups" role="group" aria-label="${__("Item Group")}"></div>
						<div class="qc-items-box">
							<div class="qc-items"></div>
							<button type="button" class="btn qc-btn qc-btn-sm qc-items-more hidden">${__("Load more")}</button>
						</div>
					</div>

					<div class="qc-card qc-order">
						<div class="qc-order-head"><h2><span class="qc-lines-title"></span><i class="qc-count">0</i></h2>
							<button type="button" class="btn qc-btn qc-btn-sm qc-clear-cart">${qc_icon("trash")}<span>${__("Clear")}</span></button></div>
						<div class="qc-edit-banner"></div>
						<div class="qc-for-billing qc-party">
							<div class="qc-customer"></div>
							<button type="button" class="btn qc-btn qc-new-customer" title="${__("New Customer")}" aria-label="${__("New Customer")}">${qc_icon(
								"plus"
							)}</button>
							<div class="qc-with-icon">${qc_icon("phone")}<input type="tel" id="qc-whatsapp" class="form-control qc-input qc-whatsapp"
								maxlength="20" autocomplete="off" placeholder="${__("WhatsApp")}" title="${__("WhatsApp Number")}" aria-label="${__("WhatsApp Number")}"></div>
						</div>
						<div class="qc-for-receipt qc-party">
							<div class="qc-supplier"></div>
							<input type="text" id="qc-invoice" class="form-control qc-input qc-invoice" maxlength="140" autocomplete="off"
								placeholder="${__("Invoice Number")}" aria-label="${__("Invoice Number")}">
							<input type="date" id="qc-date" class="form-control qc-input qc-date" aria-label="${__("Date")}">
						</div>
						<div class="qc-lines-box"><div class="qc-result"></div><div class="qc-lines"></div></div>
						<div class="qc-pay-card">
							<div class="qc-totals">
								<div><span>${__("Total Qty")}</span><b class="qc-qty">0</b></div>
								<div class="qc-tax-lines"></div>
								<div class="qc-grand"><span class="qc-total-label"></span><b class="qc-total">0</b></div>
							</div>
							<div class="qc-hint qc-tax-hint"></div>
							<div class="qc-for-billing"><label class="qc-switch-row qc-send hidden"><span>${__("Send the bill on WhatsApp")}</span>${qc_switch("send")}</label>
							<div class="qc-pay-wrap">
								<div class="qc-pay-modes" role="radiogroup" aria-label="${__("Payment Mode")}"></div>
							</div></div>
							<button type="button" class="btn qc-btn qc-btn-main qc-submit"></button>
							<div class="qc-hint qc-keys">${__("Ctrl + Enter submits")} · <span class="qc-warehouse"></span></div>
						</div>
					</div>
				</section>

				<section class="qc-view qc-dash" data-views="Dashboard">
					<div class="qc-bar"><span class="qc-hint qc-d-range"></span>
						<select class="form-control qc-input qc-d-period" aria-label="${__("Period")}">${QC_PERIODS.map(
							([v, l]) => `<option value="${v}">${l()}</option>`
						).join("")}</select></div>
					<div class="qc-stats">
						${stat("amount", "cart", __("Total Sales"), "green")}${stat("qty", "box", __("Items Sold"), "blue")}
						${stat("bills", "bills", __("Total Bills"), "violet")}${
							this.is_manager
								? stat("profit", "trend", __("Gross Profit"), "orange")
								: stat("average", "trend", __("Average Bill"), "orange")
						}
					</div>
					<div class="qc-split qc-split-wide">
						<div class="qc-card"><div class="qc-card-head"><h2>${__("Sales Overview")}</h2>
							<div class="qc-legend"><span><i class="qc-k-now"></i>${__("This period")}</span><span><i class="qc-k-before"></i>${__(
								"The one before"
							)}</span></div></div><div class="qc-chart"></div></div>
						<div class="qc-card"><div class="qc-card-head"><h2>${__("Payment Mode")}</h2></div><div class="qc-donut"></div></div>
					</div>
					<div class="qc-split">
						<div class="qc-card"><div class="qc-card-head"><h2>${qc_icon("trophy")}${__("Top Selling Items")}</h2></div><div class="qc-top-items"></div></div>
						<div class="qc-card"><div class="qc-card-head"><h2>${qc_icon("clock")}${__("Recent Activity")}</h2></div><div class="qc-activity"></div></div>
					</div>
				</section>

				<section class="qc-view qc-stock" data-views="Stock">
					<div class="qc-bar">
						<label class="qc-search-box">${qc_icon("search")}<input type="search" class="form-control qc-stock-search"
							placeholder="${__("Search item…")}" aria-label="${__("Search item")}"></label>
						<label class="qc-switch-row"><span>${__("In stock only")}</span>${qc_switch("instock")}</label>
						<button type="button" class="qc-round qc-stock-refresh" title="${__("Refresh")}" aria-label="${__("Refresh")}">${qc_icon("refresh")}</button>
						<button type="button" class="btn qc-btn qc-btn-main qc-stock-new">${qc_icon("plus")}<span>${__("Add Item")}</span></button>
					</div>
					<div class="qc-card qc-table-card"><div class="qc-stock-list"></div>
						<div class="qc-foot"><span class="qc-hint qc-stock-note"></span>
							<button type="button" class="btn qc-btn qc-btn-sm qc-stock-more hidden">${__("Load more")}</button></div></div>
				</section>

				<section class="qc-view qc-sales" data-views="Sales">
					<div class="qc-bar qc-sales-bar">
						<select class="form-control qc-input qc-s-range" aria-label="${__("Period")}">
							<option value="today">${__("Today")}</option><option value="yesterday">${__("Yesterday")}</option>
							<option value="week">${__("Last 7 Days")}</option><option value="month">${__("This Month")}</option>
							<option value="30">${__("Last 30 Days")}</option><option value="custom">${__("Custom dates")}</option></select>
						<div class="qc-dates"><input type="date" class="form-control qc-input qc-s-from" aria-label="${__("From")}"><span>–</span>
							<input type="date" class="form-control qc-input qc-s-to" aria-label="${__("To")}"></div>
						<div class="qc-s-item"></div>
						<select class="form-control qc-input qc-s-mode" aria-label="${__("Payment Mode")}"></select>
						<button type="button" class="btn qc-btn qc-btn-main qc-export">${qc_icon("download")}<span>${__("Export")}</span></button>
					</div>
					<div class="qc-stats">
						${stat("s_amount", "cart", __("Total Sales"), "violet")}${stat("s_bills", "bills", __("Total Bills"), "blue")}
						${stat("s_average", "trend", __("Average Bill"), "green")}${stat("s_growth", "chart", __("Growth"), "orange")}
					</div>
					<div class="qc-card qc-table-card"><div class="qc-card-head"><h2>${__("Bills")}</h2></div><div class="qc-s-list"></div>
						<div class="qc-foot"><span class="qc-hint qc-s-note"></span>
							<button type="button" class="btn qc-btn qc-btn-sm qc-s-more hidden">${__("Load more")}</button></div></div>
					<div class="qc-split">
						<div class="qc-card qc-table-card"><div class="qc-card-head"><h2>${__("Items Sold")}</h2></div><div class="qc-s-items"></div></div>
						<div><div class="qc-card qc-table-card"><div class="qc-card-head"><h2>${__("Sales by Date")}</h2></div><div class="qc-s-dates"></div></div>
							<div class="qc-card qc-table-card qc-s-users-card"><div class="qc-card-head"><h2>${__("Sales by Cashier")}</h2></div><div class="qc-s-users"></div></div></div>
					</div>
				</section>

				<section class="qc-view qc-manage" data-views="Manage">
					<div class="qc-subs" role="tablist">
						${[
							["bills", "bills", __("Bills")],
							["customers", "users", __("Customers")],
							["groups", "folder", __("Item Groups")],
							["settings", "sliders", __("Settings")],
						]
							.map(
								([k, icon, l]) => `<button type="button" class="qc-sub-btn" data-sub="${k}" role="tab">${qc_icon(icon)}<span>${l}</span></button>`
							)
							.join("")}
					</div>
					<div class="qc-pane" data-pane="bills">
						<div class="qc-bar">
							<label class="qc-search-box">${qc_icon("search")}<input type="search" class="form-control qc-b-search" placeholder="${__(
								"Number, customer, supplier…"
							)}" aria-label="${__("Search")}"></label>
							<div class="qc-dates"><input type="date" class="form-control qc-input qc-b-from" aria-label="${__("From")}"><span>–</span>
								<input type="date" class="form-control qc-input qc-b-to" aria-label="${__("To")}"></div>
							<select class="form-control qc-input qc-b-type" aria-label="${__("Type")}"><option value="">${__("Bills & receipts")}</option>
								<option value="Billing">${__("Bills")}</option><option value="Stock Receipt">${__("Receipts")}</option></select>
						</div>
						<div class="qc-card qc-table-card"><div class="qc-bills-list"></div>
							<div class="qc-foot"><button type="button" class="btn qc-btn qc-btn-sm qc-more hidden" data-more="bills">${__("Load more")}</button></div></div>
					</div>
					<div class="qc-pane" data-pane="customers">
						<div class="qc-bar"><label class="qc-search-box">${qc_icon("search")}<input type="search" class="form-control qc-c-search"
							placeholder="${__("Name or number…")}" aria-label="${__("Search")}"></label>
							<button type="button" class="btn qc-btn qc-btn-main qc-new-customer">${qc_icon("plus")}<span>${__("New Customer")}</span></button></div>
						<div class="qc-card qc-table-card"><div class="qc-customers-list"></div>
							<div class="qc-foot"><button type="button" class="btn qc-btn qc-btn-sm qc-more hidden" data-more="customers">${__("Load more")}</button></div></div>
					</div>
					<div class="qc-pane" data-pane="groups">
						<div class="qc-bar"><label class="qc-search-box">${qc_icon("search")}<input type="search" class="form-control qc-g-search"
							placeholder="${__("Search item groups…")}" aria-label="${__("Search")}"></label>
							<button type="button" class="btn qc-btn qc-btn-main qc-new-group">${qc_icon("plus")}<span>${__("New Item Group")}</span></button></div>
						<div class="qc-card qc-table-card"><div class="qc-groups-list"></div></div>
					</div>
					<div class="qc-pane" data-pane="settings"><div class="qc-settings"></div></div>
				</section>
			</main>

			<div class="qc-mobile-bar"><button type="button" class="qc-back-items">${qc_icon("arrow")}<span>${__("Items")}</span></button>
				<div><span class="qc-hint">${__("Items")}: <b class="qc-count">0</b></span><b class="qc-total">0</b></div>
				<button type="button" class="btn qc-btn qc-btn-main qc-open-order"><span>${__("View Bill")}</span>${qc_icon("arrow")}</button>
				<button type="button" class="btn qc-btn qc-btn-main qc-submit"></button></div>
		</div>`).appendTo(this.page.main);

		this.$ = (sel) => this.$body.find(sel);
		this.empty = empty;
		this.$(".qc-manager-only").toggleClass("hidden", !this.is_manager);
		this.$(".qc-scan").toggleClass("hidden", !(window.BarcodeDetector && navigator.mediaDevices));
		QC_UI.$root = this.$body;
		QC_UI.install();
		this.set_theme(this.saved("qc-theme"));
		this.set_look();
		this.tick();
		setInterval(() => this.tick(), 10000);
	}

	make_controls() {
		const by_company = () => ({ company: this.company() });
		this.customer = new QCPick(this.$(".qc-customer"), {
			placeholder: __("Walk-in Customer"),
			search: qc_search("search_customers", by_company),
			on_change: () => {
				this.load_customer();
				this.reprice(); // the customer's own prices
				this.refresh(); // the customer's address can change the GST (In-state / Out-state)
			},
		});
		this.supplier = new QCPick(this.$(".qc-supplier"), {
			placeholder: __("Select supplier"),
			search: qc_search("search_suppliers", by_company),
		});
		this.sales_item = new QCPick(this.$(".qc-s-item"), {
			placeholder: __("All Items"),
			search: qc_search("search_items", () => ({ company: this.company(), entry_type: "Billing" })),
			on_change: () => this.load_sales(),
		});
	}

	bind() {
		const me = this;
		const on = (event, sel, fn) => this.$body.on(event, sel, fn);
		const later = (fn, ms) => {
			let timer;
			return () => {
				clearTimeout(timer);
				timer = setTimeout(fn, ms);
			};
		};

		// Frame
		on("click", "[data-view]", (e) => this.set_view($(e.currentTarget).data("view")));
		on("click", "[data-go-settings]", () => {
			this.sub = "settings";
			this.set_view("Manage");
		});
		on("change", ".qc-company", (e) => this.switch_company(e.currentTarget.value));
		on("click", ".qc-theme-btn", () => {
			const theme = this.theme() === "dark" ? "light" : "dark";
			this.save("qc-theme", theme);
			this.set_theme(theme);
		});
		on("click", ".qc-bell", () => frappe.set_route("List", "Notification Log"));
		on("click", ".qc-avatar", (e) => {
			e.stopPropagation();
			this.toggle_menu();
		});
		on("click", ".qc-user-menu [data-go]", function () {
			me.go($(this).data("go"));
		});
		$(document).on("click.quick_counter", (e) => {
			if (!$(e.target).closest(".qc-user").length) this.toggle_menu(false);
		});

		// Item list
		on("input", ".qc-item-search", later(() => this.load_catalog(), 220));
		on("keydown", ".qc-item-search", (e) => {
			if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
				e.preventDefault();
				this.enter_item();
			} else if (e.key === "Escape") {
				this.$(".qc-item-search").val("");
				this.load_catalog();
			}
		});
		on("click", ".qc-scan", (e) => {
			e.preventDefault();
			this.scan();
		});
		on("click", ".qc-items-more", () => this.load_catalog(true));
		on("click", "[data-look]", (e) => {
			this.save("qc-look", $(e.currentTarget).data("look"));
			this.set_look();
		});
		on("click", "[data-group]", (e) => {
			this.group = String($(e.currentTarget).data("group"));
			this.render_groups();
			this.$(".qc-item-search").val("");
			this.$(".qc-items-box").scrollTop(0);
			this.load_catalog();
		});
		on("click", ".qc-recent-btn", () => this.show_recent());
		// Phones: the items and the bill are two screens.
		on("click", ".qc-open-order", () => this.show_order(true));
		on("click", ".qc-back-items", () => this.show_order(false));
		// A tile is one big button.
		on("click", ".qc-tile", (e) => {
			if (!$(e.target).closest(".qc-stepper").length) this.add_item(String($(e.currentTarget).data("item")));
		});
		on("click", ".qc-item-add", (e) => this.add_item(String($(e.currentTarget).data("item"))));
		on("click", ".qc-new-item", () => this.new_item_dialog());

		// Lines
		on("click", ".qc-step", (e) => {
			const $b = $(e.currentTarget);
			const row = $b.data("item")
				? this.cart.find((r) => r.item_code === String($b.data("item")))
				: this.cart[$b.closest(".qc-line").data("idx")];
			if (!row) return;
			row.qty = Math.max(0, flt(flt(row.qty) + flt($b.data("step")), 3));
			if (!row.qty) this.cart = this.cart.filter((r) => r !== row);
			this.refresh();
		});
		on("change", ".qc-in-qty, .qc-in-rate", (e) => {
			const $i = $(e.currentTarget);
			const row = this.cart[$i.closest(".qc-line").data("idx")];
			if (!row) return;
			if ($i.hasClass("qc-in-qty")) row.qty = Math.max(0, flt($i.val()));
			else {
				row.rate = Math.max(0, flt($i.val()));
				row.auto_rate = false;
				row.customer_rate = 0;
			}
			setTimeout(() => this.refresh(), 0); // after the focus moved on, so it is kept
		});
		on("focus", ".qc-in-qty, .qc-in-rate", (e) => e.currentTarget.select());
		on("keydown", ".qc-in-qty, .qc-in-rate", (e) => {
			if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) this.focus_search(true);
		});
		on("click", ".qc-remove", (e) => {
			this.cart.splice($(e.currentTarget).closest(".qc-line").data("idx"), 1);
			this.refresh();
		});
		on("click", ".qc-clear-cart", () => this.confirm_clear());
		on("click", ".qc-edit-discard", () => this.clear());
		on("click", ".qc-item-edit", (e) => this.edit_item_dialog(String($(e.currentTarget).data("item"))));

		// Pay and submit
		on("click", ".qc-pay-mode", (e) => {
			this.pay_mode = $(e.currentTarget).data("mode") || "";
			this.render_pay_modes();
		});
		on("click", ".qc-submit", () => this.submit());
		on("click", ".qc-new-customer", () => this.create_customer_dialog());
		on("click", ".qc-open-bill", (e) => {
			this.recent_box && this.recent_box.close();
			this.show_bill($(e.currentTarget).data("name"));
		});
		on("keydown", ".qc-open-bill", (e) => {
			if (e.key === "Enter") $(e.currentTarget).trigger("click");
		});
		on("click", ".qc-print", (e) => this.print_entry($(e.currentTarget).data("name")));
		on("click", ".qc-edit-entry", (e) => this.edit_entry($(e.currentTarget).data("name")));
		on("click", ".qc-cancel-entry", (e) => this.cancel_entry($(e.currentTarget).data("name")));

		// Dashboard
		on("change", ".qc-d-period", () => this.load_dashboard());
		window.addEventListener("resize", later(() => this.view === "Dashboard" && this.dash && this.draw_chart(this.dash), 150));

		// Stock
		on("input", ".qc-stock-search", later(() => this.load_stock(), 300));
		on("change", "[name=instock]", () => this.load_stock());
		on("click", ".qc-stock-refresh", () => this.load_stock());
		on("click", ".qc-stock-more", () => this.load_stock(true));
		on("click", ".qc-stock-new", () => this.create_item_dialog());
		on("click", ".qc-stock-add", (e) => {
			const mode = $(e.currentTarget).data("mode");
			this.set_view(mode);
			this.add_item(String($(e.currentTarget).data("item")));
			QC_UI.toast({ message: mode === "Billing" ? __("Added to the bill") : __("Added to the receipt"), indicator: "green" });
		});

		// Sales
		on("change", ".qc-s-range", (e) => this.set_sales_range(e.currentTarget.value));
		on("change", ".qc-s-from, .qc-s-to", () => {
			this.$(".qc-s-range").val("custom");
			this.load_sales();
		});
		on("change", ".qc-s-mode", () => this.load_sales());
		on("click", ".qc-s-more", () => this.load_sales_list(true));
		on("click", ".qc-export", () => {
			window.open(`/api/method/${QC_PAGE}.export_sales?${new URLSearchParams(this.sales_args())}`, "_blank");
		});

		// Manage
		on("click", ".qc-sub-btn", (e) => this.set_sub($(e.currentTarget).data("sub")));
		on("click", ".qc-new-group", () => this.create_group_dialog());
		on("click", ".qc-more", (e) => this.load_pane($(e.currentTarget).data("more"), true));
		on("input change", ".qc-pane .qc-bar input, .qc-pane .qc-bar select", later(() => this.load_pane(this.sub), 300));
		on("click", ".qc-save-settings", () => this.save_settings());

		$(document).on("keydown.quick_counter", (e) => {
			if (frappe.get_route_str() !== "quick-counter" || QC_UI.is_open() || QC_UI.busy_count) return;
			if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && this.on_counter()) {
				e.preventDefault();
				// A box being typed in counts as typed.
				if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
				setTimeout(() => this.submit(), 0);
			}
		});
	}

	// -----------------------------------------------------------------
	// Header, theme, user menu
	// -----------------------------------------------------------------

	saved(key) {
		try {
			return window.localStorage.getItem(key);
		} catch (e) {
			return null;
		}
	}

	save(key, value) {
		try {
			window.localStorage.setItem(key, value);
		} catch (e) {
			// private mode: for this visit only
		}
	}

	theme() {
		return this.$body.attr("data-qc-theme");
	}

	// The one picked here, else the desk's.
	set_theme(theme) {
		const desk = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
		theme = theme === "dark" || theme === "light" ? theme : desk;
		this.$body.attr("data-qc-theme", theme);
		this.$(".qc-theme-btn").html(qc_icon(theme === "dark" ? "sun" : "moon"));
		if (this.view === "Dashboard" && this.dash) this.draw_chart(this.dash);
	}

	tick() {
		this.$(".qc-now span").text(moment().format("MMM D, YYYY · h:mm A"));
	}

	// Users kept on the counter (qb_counter_lock.bundle.js): no way to the desk.
	counter_only() {
		const boot = frappe.boot || {};
		return !boot.counter_full_access && !!(boot.counter_pages || []).length;
	}

	user_name() {
		return (frappe.session && (frappe.session.user_fullname || frappe.session.user)) || "";
	}

	user_initials() {
		const words = this.user_name().trim().split(/\s+/).filter(Boolean);
		return ((words[0] || "?").charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : "")).toUpperCase();
	}

	toggle_menu(open) {
		const $menu = this.$(".qc-user-menu");
		if (open === undefined) open = $menu.hasClass("hidden");
		$menu.toggleClass("hidden", !open);
		this.$(".qc-avatar").attr("aria-expanded", open ? "true" : "false");
	}

	go(where) {
		this.toggle_menu(false);
		if (where === "desk") frappe.set_route("");
		else if (where === "settings") frappe.set_route("Form", "Quick Entry Settings", this.company());
		else if (where === "profile") frappe.set_route("Form", "User", frappe.session.user);
		else if (where === "logout") frappe.app.logout();
	}

	// -----------------------------------------------------------------
	// Views and company
	// -----------------------------------------------------------------

	on_counter() {
		return this.view === "Billing" || this.view === "Stock Receipt";
	}

	set_view(view) {
		if (!QC_VIEWS[view] || (view === "Manage" && !this.is_manager)) view = "Billing";
		this.view = view;
		const v = QC_VIEWS[view];
		this.$body.attr("data-view", view);
		this.$(".qc-title h1").text(v.label());
		this.$(".qc-title p").text(v.sub());
		this.$(".qc-title-icon").html(qc_icon(v.icon));
		this.$(".qc-nav-btn").each((_, b) => {
			const on = $(b).data("view") === view && !(view === "Manage" && this.sub === "settings" && $(b).data("go-settings"));
			$(b).toggleClass("active", on).attr("aria-selected", on ? "true" : "false");
		});
		this.$(".qc-view").each((_, el) => $(el).toggleClass("hidden", !$(el).data("views").split("|").includes(view)));
		this.$(".qc-content").scrollTop(0);
		if (this.on_counter()) {
			const changed = this.mode !== view;
			this.mode = view;
			this.show_order(false);
			this.apply_mode();
			if (changed) {
				this.$(".qc-item-search").val("");
				this.$(".qc-result").empty();
				this.catalog = [];
				this.group = "";
				this.load_groups();
				this.load_catalog();
			}
			this.focus_search();
		}
		if (!this.defaults.configured) return;
		if (view === "Dashboard") this.load_dashboard();
		if (view === "Stock") this.load_stock();
		if (view === "Sales") {
			if (!this.$(".qc-s-from").val()) this.set_sales_range("today");
			else this.load_sales();
		}
		if (view === "Manage") this.set_sub(this.sub || "bills");
	}

	// Labels and boxes of a bill or a receipt.
	apply_mode() {
		const billing = this.billing();
		this.$body.toggleClass("qc-receiving", !billing);
		this.$(".qc-for-billing, .qc-tax-hint").toggleClass("hidden", !billing);
		this.$(".qc-for-receipt").toggleClass("hidden", billing);
		// Bills use existing items only; new items come in through a receipt or the Stock tab.
		this.$(".qc-new-item").toggleClass("hidden", billing);
		this.$(".qc-lines-title").text(billing ? __("Current Bill") : __("Items Received"));
		this.$(".qc-total-label").text(billing ? __("Total") : __("Total Amount"));
		this.render_edit_banner();
		this.refresh();
	}

	// The companies come from Quick Entry Settings and the user's User
	// Permissions on Company: start with their default one, or the first.
	init_company() {
		frappe.xcall(`${QC_API}.get_counter_companies`).then((message) => {
			const { companies = [], default: first } = message || {};
			this.companies = companies;
			this.$(".qc-company")
				.html(companies.map((c) => `<option value="${qc_esc(c)}">${qc_esc(c)}</option>`).join(""))
				.toggleClass("hidden", companies.length < 2);
			if (!first) {
				return this.show_setup(
					__("There is no company you can use Quick Counter for."),
					__("Ask your administrator to set up Quick Entry Settings, or your User Permissions.")
				);
			}
			this.$(".qc-company").val(first);
			this.load_defaults(first);
		});
	}

	show_setup(title, note) {
		const can = qc_can_create("Quick Entry Settings") && !this.counter_only();
		this.$(".qc-view").addClass("hidden");
		this.$body.addClass("qc-not-ready");
		this.$(".qc-setup")
			.removeClass("hidden")
			.html(
				`<div class="qc-card qc-setup-card">${qc_icon("store")}<h2>${title}</h2><p>${note}</p>${
					can ? `<button type="button" class="btn qc-btn qc-btn-main qc-setup-btn">${__("Set it up")}</button>` : ""
				}</div>`
			)
			.find(".qc-setup-btn")
			.on("click", () => frappe.new_doc("Quick Entry Settings"));
	}

	switch_company(company) {
		if (!company || company === this.company()) return;
		const lines = this.carts.Billing.length + this.carts["Stock Receipt"].length;
		if (!lines) return this.load_defaults(company);
		QC_UI.confirm({
			title: __("Change company?"),
			message: __("Items and customers belong to a company: the lines on the counter are cleared."),
			yes: __("Change"),
			no: __("Stay"),
			action: () => this.load_defaults(company),
			reject: () => this.$(".qc-company").val(this.company()),
		});
	}

	load_defaults(company) {
		this._company = company;
		this.preview = null;
		return frappe.xcall(`${QC_API}.get_defaults`, { company }).then((message) => {
			this.defaults = message || {};
			if (!this.defaults.configured) {
				return this.show_setup(
					__("Quick Counter is not set up for {0} yet.", [qc_esc(company)]),
					__("Create its Quick Entry Settings first.")
				);
			}
			this.$body.removeClass("qc-not-ready");
			this.$(".qc-setup").addClass("hidden");
			this.$(".qc-warehouse").text(this.defaults.warehouse);
			this.customer.$input.attr("placeholder", this.defaults.customer || __("Select customer"));
			this.$(".qc-send").toggleClass("hidden", !this.defaults.can_send_bill);
			this.$(".qc-s-mode").html(
				[["", __("All Payment Modes")], ...(this.defaults.payment_modes || []).map((m) => [m, m]), [QC_PAY_LATER, __("Pay Later")]]
					.map(([v, l]) => `<option value="${qc_esc(v)}">${qc_esc(l)}</option>`)
					.join("")
			);
			this.sales_item.set("");
			this.carts = { Billing: [], "Stock Receipt": [] };
			this.editing = null;
			this.reset_bill();
			this.reset_receipt();
			this.catalog = [];
			this.$(".qc-result").empty();
			this.group = "";
			this.load_groups();
			this.load_catalog();
			this.set_view(this.view);
		});
	}

	reset_bill() {
		this.customer.set("");
		this.$(".qc-whatsapp").val("");
		this.$("[name=send]").prop("checked", !!(this.defaults.can_send_bill && this.defaults.send_on_whatsapp));
		this.pay_mode = this.defaults.default_mode_of_payment || "";
		this.render_pay_modes();
	}

	reset_receipt() {
		this.supplier.set("");
		this.$(".qc-invoice").val("");
		const today = frappe.datetime.get_today();
		this.$(".qc-date").val(today).attr("max", today).prop("disabled", false);
	}

	load_customer() {
		const customer = this.customer.value;
		if (!customer) return this.$(".qc-whatsapp").val("");
		frappe
			.xcall(`${QC_API}.get_customer_details`, { customer, company: this.company() })
			.then((m) => customer === this.customer.value && this.$(".qc-whatsapp").val((m && m.whatsapp_number) || ""));
	}

	// -----------------------------------------------------------------
	// Item list: tap, type or scan
	// -----------------------------------------------------------------

	fetch_catalog(txt, start, every_group) {
		return frappe.xcall(`${QC_PAGE}.get_catalog`, {
			company: this.company(),
			entry_type: this.mode,
			txt,
			start: start || 0,
			page_len: 40,
			item_group: every_group ? null : this.group || null,
		});
	}

	// Phones: the bill over the items, and back.
	show_order(on) {
		this.$body.toggleClass("qc-on-order", !!on);
	}

	look() {
		return this.saved("qc-look") === "list" ? "list" : "grid";
	}

	set_look() {
		const look = this.look();
		this.$("[data-look]").each((_, b) => $(b).attr("aria-pressed", $(b).data("look") === look ? "true" : "false"));
		this.render_catalog();
	}

	// Item Groups as buttons above the items.
	load_groups() {
		if (!this.company() || !this.defaults.configured) return;
		const mode = this.mode;
		frappe
			.xcall(`${QC_PAGE}.get_catalog_groups`, { company: this.company(), entry_type: mode })
			.then((rows) => {
				if (mode !== this.mode) return;
				this.groups = rows || [];
				if (this.group && !this.groups.some((g) => g.name === this.group)) {
					this.group = "";
					this.load_catalog();
				}
				this.render_groups();
			})
			.catch(() => {});
	}

	render_groups() {
		const groups = this.groups || [];
		const all = groups.reduce((sum, g) => sum + cint(g.items), 0);
		const button = (name, label, n) =>
			`<button type="button" data-group="${qc_esc(name)}" aria-pressed="${name === (this.group || "")}">${qc_esc(label)}<small>${n}</small></button>`;
		this.$(".qc-groups")
			.toggleClass("hidden", groups.length < 2)
			.html(button("", __("All Items"), all) + groups.map((g) => button(g.name, g.name, g.items)).join(""));
	}

	load_catalog(more) {
		if (!this.company() || !this.defaults.configured) return;
		const asked = (this.catalog_asked = (this.catalog_asked || 0) + 1);
		return this.fetch_catalog(this.$(".qc-item-search").val().trim(), more ? this.catalog.length : 0).then((m) => {
			if (asked !== this.catalog_asked || !m) return;
			this.catalog = more ? this.catalog.concat(m.rows) : m.rows;
			this.low_stock_qty = m.low_stock_qty;
			this.$(".qc-items-more").toggleClass("hidden", !m.more);
			this.render_catalog();
		});
	}

	// Enter (a scanner ends with it): the item of the barcode, else the first one found.
	enter_item() {
		const $box = this.$(".qc-item-search");
		const txt = $box.val().trim();
		if (!txt) return;
		this.catalog_asked = (this.catalog_asked || 0) + 1; // the list being looked up is out of date
		$box.val("");
		this.fetch_catalog(txt, 0, true).then((m) => {
			if (!m || !m.rows.length) {
				this.mark(".qc-search-box", __("Nothing found for {0}.", [`<b>${qc_esc(txt)}</b>`]));
				return this.load_catalog();
			}
			const low = txt.toLowerCase();
			const row = m.rows.find((r) => [r.item_code, r.item_name].some((v) => String(v).toLowerCase() === low)) || m.rows[0];
			this.add_item(row.item_code, row);
			this.load_catalog();
		});
	}

	picture(r, cls) {
		const name = String(r.item_name || r.item_code || "?");
		const hue = Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5;
		if (hue) cls = `${cls || ""} ${r.image ? "" : `qc-hue-${hue}`}`;
		return r.image
			? `<img class="qc-pic ${cls || ""}" loading="lazy" alt="" src="${qc_esc(r.image)}">`
			: `<span class="qc-pic qc-pic-none ${cls || ""}">${qc_esc(name.charAt(0).toUpperCase())}</span>`;
	}

	stock_level(r) {
		const free = flt(r.available_qty);
		return free <= 0 ? "out" : free <= flt(this.low_stock_qty) ? "low" : "ok";
	}

	render_catalog() {
		const rows = this.catalog;
		const grid = this.look() === "grid";
		const keep = this.$(".qc-items-box").scrollTop();
		const el = document.activeElement;
		const focus = $(el).closest(".qc-items").length && {
			item: String($(el).data("item") || ""),
			step: $(el).data("step"),
		};
		const row_html = (r) => {
			const line = this.cart.find((c) => c.item_code === r.item_code);
			const code = qc_esc(r.item_code);
			const level = this.stock_level(r);
			const kept = cint(r.is_stock_item);
			const stock = kept
				? `<span class="qc-free ${level}">${flt(r.available_qty) > 0 ? __("{0} in stock", [qc_qty_text(r.available_qty)]) : __("Out of stock")}</span>`
				: `<span>${__("No stock kept")}</span>`;
			const price = flt(r.rate) ? this.money(r.rate) : "—";
			const stepper = line
				? `<div class="qc-stepper"><button type="button" class="qc-step" data-item="${code}" data-step="-1" aria-label="${__(
						"Less"
				  )}">−</button><b>${qc_qty_text(line.qty)}</b><button type="button" class="qc-step" data-item="${code}" data-step="1"
					aria-label="${__("More")}">+</button></div>`
				: "";
			if (grid) {
				return `<div class="qc-tile ${line ? "qc-in-cart" : ""}" data-item="${code}">
					<button type="button" class="qc-tile-main" data-item="${code}" aria-label="${__("Add {0}", [qc_esc(r.item_name)])}">
						${this.picture(r, "qc-pic-tile")}<b class="qc-tile-name">${qc_esc(r.item_name)}</b></button>
					<small>${stock}</small>
					<div class="qc-tile-foot">${line ? stepper : `<span class="qc-item-rate">${price}</span><span class="qc-tile-add" aria-hidden="true">${qc_icon("plus")}</span>`}</div>
				</div>`;
			}
			return `<div class="qc-item-row ${line ? "qc-in-cart" : ""}">
				${this.picture(r)}
				<div class="qc-item-text"><b>${qc_esc(r.item_name)}</b><small>${qc_esc(r.uom || "")} · ${stock}</small></div>
				<span class="qc-item-rate">${price}</span>
				${
					stepper ||
					`<button type="button" class="btn qc-btn qc-btn-main qc-item-add" data-item="${code}">${qc_icon("plus")}<span>${__(
						"Add"
					)}</span></button>`
				}</div>`;
		};
		this.$(".qc-items")
			.toggleClass("qc-grid", grid && rows.length > 0)
			.html(
				rows.length
					? rows.map(row_html).join("")
					: this.empty("search", this.$(".qc-item-search").val().trim() ? __("No item found.") : __("No items yet."))
			);
		this.$(".qc-items-box").scrollTop(keep);
		if (focus && focus.item) {
			const $same = this.$(".qc-items button").filter((_, b) => String($(b).data("item")) === focus.item);
			const $step = $same.filter((_, b) => $(b).data("step") === (focus.step || 1));
			($step.length ? $step : $same).first().trigger("focus");
		}
	}

	// The camera as a barcode reader, where the browser can read barcodes.
	scan() {
		let stream = null;
		let live = true;
		const $video = $('<video class="qc-camera" playsinline muted></video>');
		const box = QC_UI.box({
			title: __("Scan a barcode"),
			kind: "form",
			body: $video,
			buttons: [{ label: __("Close") }],
			on_close: () => {
				live = false;
				stream && stream.getTracks().forEach((t) => t.stop());
				this.focus_search();
			},
		});
		navigator.mediaDevices
			.getUserMedia({ video: { facingMode: "environment" } })
			.then((s) => {
				stream = s;
				if (!live) return s.getTracks().forEach((t) => t.stop());
				const video = $video.get(0);
				video.srcObject = s;
				video.play();
				const reader = new window.BarcodeDetector();
				const look = () => {
					if (!live) return;
					reader
						.detect(video)
						.catch(() => [])
						.then((codes) => {
							if (!live) return;
							if (!codes.length) return setTimeout(look, 200);
							box.close();
							this.$(".qc-item-search").val(codes[0].rawValue);
							this.enter_item();
						});
				};
				look();
			})
			.catch(() => {
				box.close();
				QC_UI.message({ message: __("The camera can't be used. Allow it for this site in the browser, or type the code."), indicator: "orange" });
			});
	}

	add_item(item_code, known) {
		const existing = this.cart.find((r) => r.item_code === item_code);
		if (existing) {
			existing.qty = flt(flt(existing.qty) + 1, 3);
			return this.refresh(existing);
		}
		known = known || this.catalog.find((r) => r.item_code === item_code) || {};
		const row = { item_code, item_name: known.item_name || item_code, image: known.image, qty: 1, rate: 0, loading: true };
		if (!this.cart.length) this.$(".qc-result").empty(); // the next bill starts
		this.cart.push(row);
		this.refresh(row);
		this.fetch_rate(row);
	}

	fetch_rate(row) {
		const mode = this.mode;
		const customer = mode === "Billing" ? this.customer.value || null : null;
		return frappe
			.xcall(`${QC_API}.get_item_details`, {
				item_code: row.item_code,
				company: this.company(),
				entry_type: mode,
				warehouse: this.defaults.warehouse,
				customer,
			})
			.then((message) => {
				const { rate, customer_rate, ...rest } = message || {};
				Object.assign(row, rest, { loading: false });
				// A rate typed by hand stays; a looked-up rate follows the customer.
				const current = mode !== "Billing" || (this.customer.value || null) === customer;
				if (current && !row.keep_rate && (!flt(row.rate) || row.auto_rate !== false)) {
					row.rate = flt(rate);
					row.auto_rate = true;
					row.customer_rate = customer_rate || 0;
				}
				this.refresh();
			})
			.catch(() => {
				// Refused (another company's item ...): the reason is on the screen, the line goes.
				if (row.loading) this.carts[mode] = this.carts[mode].filter((r) => r !== row);
				this.refresh();
			});
	}

	// Customer changed: look the bill's rates up again for that customer.
	reprice() {
		if (!this.billing()) return;
		this.cart.filter((r) => !r.is_new && (r.auto_rate || !flt(r.rate))).forEach((r) => this.fetch_rate(r));
	}

	// -----------------------------------------------------------------
	// Lines and totals
	// -----------------------------------------------------------------

	money(value) {
		return format_currency(value, this.defaults.currency || frappe.defaults.get_default("currency"));
	}

	symbol() {
		return (window.get_currency_symbol && get_currency_symbol(this.defaults.currency)) || "";
	}

	line_note(row) {
		if (row.is_new) return qc_esc([row.item_group, row.item_tax_template].filter(Boolean).join(" · "));
		const parts = [qc_esc(row.uom || "")];
		if (cint(row.is_stock_item) && row.available_qty !== undefined) {
			const free = flt(row.available_qty);
			if (!this.billing()) parts.push(__("{0} in stock → {1}", [qc_qty_text(free), qc_qty_text(free + flt(row.qty))]));
			else if (flt(row.qty) > free) {
				parts.push(`<span class="qc-free out">${free > 0 ? __("Only {0} in stock", [qc_qty_text(free)]) : __("Out of stock")}</span>`);
			} else parts.push(`<span class="qc-free ${this.stock_level(row)}">${__("{0} in stock", [qc_qty_text(free)])}</span>`);
		}
		if (row.customer_rate && this.billing()) parts.push(`<span class="qc-free ok">${__("Customer's price")}</span>`);
		return parts.filter(Boolean).join(" · ");
	}

	refresh(highlight) {
		// The box being typed in keeps the focus through the redraw.
		const el = document.activeElement;
		const $line = $(el).closest(".qc-line");
		const focus = $line.length && /qc-in-qty|qc-in-rate|qc-step|qc-item-edit|qc-remove/.exec(el.className);
		const at = focus && { idx: $line.data("idx"), cls: focus[0], n: $line.find(`.${focus[0]}`).index(el) };
		let qty = 0;
		let total = 0;
		const lines = this.cart
			.map((row, idx) => {
				const amount = flt(flt(row.qty) * flt(row.rate), 2);
				qty += flt(row.qty);
				total += amount;
				return `<div class="qc-line ${row === highlight ? "qc-flash" : ""}" data-idx="${idx}">
					${this.picture(row, "qc-pic-sm")}
					<div class="qc-item-text"><b>${qc_esc(row.item_name || "")}${row.is_new ? ` <i class="qc-tag">${__("New")}</i>` : ""}</b>
						<small>${this.line_note(row)}</small></div>
					<div class="qc-stepper"><button type="button" class="qc-step" data-step="-1" aria-label="${__("Less")}">−</button>
						<input class="form-control qc-in-qty" type="number" min="0" step="any" inputmode="decimal" value="${flt(row.qty)}" aria-label="${__("Qty")}">
						<button type="button" class="qc-step" data-step="1" aria-label="${__("More")}">+</button></div>
					<label class="qc-rate-box"><small>${this.billing() ? __("Rate") : __("Cost")}</small><input class="form-control qc-in-rate" type="number"
						min="0" step="any" inputmode="decimal" value="${row.loading ? "" : flt(row.rate)}" placeholder="${row.loading ? "…" : "0"}"></label>
					<b class="qc-amount">${this.money(amount)}</b>
					<div class="qc-line-btns">${
						row.item_code && !row.is_new
							? `<button type="button" class="qc-mini qc-item-edit" data-item="${qc_esc(row.item_code)}" title="${__("Edit item")}"
								aria-label="${__("Edit item")}">${qc_icon("edit")}</button>`
							: ""
					}<button type="button" class="qc-mini qc-mini-red qc-remove" title="${__("Remove")}" aria-label="${__("Remove")}">${qc_icon(
					"trash"
				)}</button></div></div>`;
			})
			.join("");
		this.$(".qc-lines").html(
			lines || this.empty("cart", this.billing() ? __("Tap or scan an item to start the bill.") : __("Tap or scan the items that came in."))
		);
		if (at) this.$(`.qc-line[data-idx="${at.idx}"] .${at.cls}`).eq(at.n).trigger("focus");
		const line = highlight && this.$(".qc-line.qc-flash").get(0);
		if (line) {
			const box = this.$(".qc-lines-box").get(0);
			const [a, b] = [line.getBoundingClientRect(), box.getBoundingClientRect()];
			if (a.bottom > b.bottom || a.top < b.top) box.scrollTop += a.bottom - b.bottom;
		}
		this.$(".qc-count").text(this.cart.length);
		this.$(".qc-qty").text(qc_qty_text(qty));
		this.local_total = flt(total, 2);
		this.$(".qc-clear-cart").toggleClass("hidden", !this.cart.length && !this.editing);
		this.$(".qc-submit").prop("disabled", !this.cart.length || this.busy);
		this.$body.toggleClass("qc-has-lines", !!this.cart.length);
		this.render_totals();
		this.schedule_preview();
		if (this.catalog.length) this.render_catalog();
	}

	// Taxes: ERPNext works them out on a Sales Order that isn't saved.
	preview_items() {
		return this.carts.Billing.filter((r) => r.item_code && !r.loading && flt(r.qty) > 0 && flt(r.rate) > 0);
	}

	preview_key() {
		return JSON.stringify([
			this.company(),
			this.customer.value,
			this.preview_items().map((r) => [r.item_code, flt(r.qty), flt(r.rate)]),
		]);
	}

	schedule_preview() {
		if (!this.billing() || !this.defaults.configured) return;
		const key = this.preview_key();
		if (key === this.preview_asked) return;
		this.preview_asked = key;
		clearTimeout(this.preview_timer);
		if (!this.preview_items().length) {
			this.preview = null;
			return this.render_totals();
		}
		this.preview_timer = setTimeout(() => {
			const data = this.bill_data();
			data.items = data.items.filter((r) => flt(r.rate) > 0);
			frappe
				.xcall(`${QC_API}.preview_bill`, { data })
				.then((message) => {
					if (this.preview_asked !== key) return; // the cart changed meanwhile
					this.preview = message || null;
					this.preview_for = key;
					this.render_totals();
				})
				.catch(() => {
					if (this.preview_asked === key) this.preview_asked = null;
				});
		}, 350);
		this.render_totals();
	}

	render_totals() {
		const billing = this.billing();
		const p = billing && this.preview && this.preview_for === this.preview_key() && !this.preview.error ? this.preview : null;
		const failed = billing && this.preview && this.preview_for === this.preview_key() && this.preview.error;
		const waiting = billing && !p && !failed && this.preview_items().length > 0;
		const line = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
		const lines = [];
		if (p && (p.taxes || []).length) {
			lines.push(line(__("Taxable Value"), this.money(p.net_total)));
			p.taxes.forEach((t) => lines.push(line(qc_esc(t.description), this.money(t.tax_amount))));
		}
		if (p && flt(p.rounded_total) && flt(p.rounded_total) !== flt(p.grand_total)) {
			lines.push(line(__("Round Off"), this.money(flt(flt(p.rounded_total) - flt(p.grand_total), 2))));
		}
		this.$(".qc-tax-lines").html(lines.join(""));
		const total = p ? flt(p.rounded_total) || flt(p.grand_total) : flt(this.local_total);
		this.$(".qc-total").text(this.money(total)).toggleClass("qc-pending", waiting);
		let hint = "";
		if (failed) hint = `<span class="qc-warn">${qc_esc(this.preview.error)}</span>`;
		else if (waiting) hint = __("Working out the total…");
		else if (p && (p.taxes || []).length && p.rates_include_tax) hint = __("Rates include tax.");
		this.$(".qc-tax-hint").html(hint);
	}

	// One button per mode that has an account for the company, plus "Pay Later"
	// (no payment recorded; the bill stays unpaid).
	render_pay_modes() {
		const modes = this.defaults.payment_modes || [];
		this.$(".qc-pay-wrap").toggleClass("hidden", !modes.length);
		if (this.pay_mode && !modes.includes(this.pay_mode)) this.pay_mode = "";
		const icon = (mode) => (!mode ? "clock" : /cash/i.test(mode) ? "cash" : /upi|phone|gpay|qr|scan/i.test(mode) ? "scan" : "bills");
		const button = (mode, label) => {
			const on = mode === (this.pay_mode || "");
			return `<button type="button" class="btn qc-pay-mode ${on ? "active" : ""}" role="radio" aria-checked="${on}" data-mode="${qc_esc(
				mode
			)}">${qc_icon(icon(mode))}<span>${qc_esc(label)}</span></button>`;
		};
		this.$(".qc-pay-modes").html(modes.map((m) => button(m, m)).join("") + button("", __("Pay Later")));
	}

	confirm_clear() {
		if (!this.cart.length) return this.clear();
		QC_UI.confirm({
			title: this.billing() ? __("Clear this bill?") : __("Clear this receipt?"),
			message: this.cart.length === 1 ? __("Its 1 item is removed.") : __("Its {0} items are removed.", [this.cart.length]),
			yes: __("Clear"),
			no: __("Keep"),
			danger: true,
			action: () => this.clear(),
		});
	}

	clear() {
		this.cart = [];
		if (this.billing()) this.reset_bill();
		else {
			this.editing = null;
			this.reset_receipt();
			this.render_edit_banner();
		}
		this.$(".qc-result").empty();
		this.refresh();
		this.focus_search();
	}

	// force: also on touch screens, where the keyboard would cover the list.
	focus_search(force) {
		if (QC_UI.is_open() || !this.on_counter()) return;
		if (!force && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return;
		const box = this.$(".qc-item-search").get(0);
		if (box) box.focus({ preventScroll: true });
	}

	// A box that needs attention: red for a moment, with the reason in a toast.
	mark(selector, message, indicator) {
		QC_UI.toast({ message, indicator: indicator || "orange" });
		const $el = this.$(selector).removeClass("qc-bad");
		void ($el.get(0) && $el.get(0).offsetWidth); // starts the shake again
		$el.addClass("qc-bad");
		setTimeout(() => $el.removeClass("qc-bad"), 1600);
	}

	// -----------------------------------------------------------------
	// Submit
	// -----------------------------------------------------------------

	bill_data() {
		const billing = this.billing();
		return {
			entry_type: this.mode,
			company: this.company(),
			customer: billing ? this.customer.value || null : null,
			whatsapp_number: billing ? this.$(".qc-whatsapp").val().trim() || null : null,
			send_on_whatsapp: billing && this.defaults.can_send_bill && this.$("[name=send]").prop("checked") ? 1 : 0,
			mode_of_payment: billing ? this.pay_mode || null : null,
			supplier: billing ? null : this.supplier.value || "",
			supplier_invoice_no: billing ? null : this.$(".qc-invoice").val().trim(),
			posting_date: billing ? null : this.$(".qc-date").val() || null,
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
	}

	// What is wrong with the lines, shown on the line itself.
	problem() {
		for (let i = 0; i < this.cart.length; i++) {
			const r = this.cart[i];
			const name = `<b>${qc_esc(r.item_name)}</b>`;
			if (flt(r.qty) <= 0) return [`.qc-line[data-idx="${i}"] .qc-in-qty`, __("Enter the quantity of {0}.", [name])];
			if (this.billing() && flt(r.rate) <= 0) return [`.qc-line[data-idx="${i}"] .qc-in-rate`, __("Enter the rate of {0}.", [name])];
		}
		const date = this.$(".qc-date").val();
		if (!this.billing() && (!date || date > frappe.datetime.get_today())) return [".qc-date", __("Pick today or a day before.")];
		if (this.billing() && this.$("[name=send]").prop("checked") && this.defaults.can_send_bill && !this.$(".qc-whatsapp").val().trim())
			return [".qc-whatsapp", __("Enter the WhatsApp number to send the bill to.")];
		return null;
	}

	submit() {
		if (!this.on_counter() || this.busy || QC_UI.is_open()) return;
		if (!this.cart.length) return this.mark(".qc-search-box", __("Add at least one item."));
		if (this.cart.some((r) => r.loading)) {
			return QC_UI.toast({ message: __("Fetching rates, try again in a moment."), indicator: "orange" });
		}
		const problem = this.problem();
		if (problem) {
			this.show_order(true);
			return this.mark(...problem);
		}
		const short = this.billing()
			? this.cart.filter((r) => cint(r.is_stock_item) && r.available_qty !== undefined && flt(r.qty) > flt(r.available_qty))
			: [];
		if (!short.length) return this.send();
		QC_UI.confirm({
			title: __("Not enough stock"),
			message: `<ul>${short
				.map((r) => `<li>${__("{0}: {1} billed, {2} in stock", [`<b>${qc_esc(r.item_name)}</b>`, qc_qty_text(r.qty), qc_qty_text(Math.max(0, r.available_qty))])}</li>`)
				.join("")}</ul>${__("Submit the bill anyway?")}`,
			yes: __("Submit anyway"),
			no: __("Go back"),
			action: () => this.send(),
		});
	}

	send() {
		const billing = this.billing();
		const editing = !billing && this.editing;
		const data = this.bill_data();
		if (editing) data.remarks = editing.remarks || null;
		// The same bill sent again (no answer came the first time) is made only once.
		const what = JSON.stringify([editing && editing.name, data]);
		if (this.sent !== what) {
			this.sent = what;
			this.request_id = qc_request_id();
		}
		data.client_request_id = this.request_id;
		this.busy = true;
		this.refresh();
		frappe.dom.freeze(billing ? __("Saving the bill…") : editing ? __("Updating the receipt…") : __("Receiving stock…"));
		frappe
			.xcall(
				editing ? `${QC_API}.amend_entry` : `${QC_API}.make_entry`,
				editing ? { name: editing.name, data } : { data }
			)
			.then((result) => {
				QC_UI.toast({ message: __("{0} saved", [result.name]), indicator: "green" });
				this.sent = null;
				this.clear();
				this.show_result(result);
				this.$(".qc-content").scrollTop(0);
				// Ready for the next bill at once; printing runs on its own.
				if (result.auto_print && result.entry_type === "Billing") this.print_entry(result.name, true);
				this.load_catalog();
			})
			.catch(() => {}) // the reason is on the screen
			.finally(() => {
				frappe.dom.unfreeze();
				this.busy = false;
				this.refresh();
				this.focus_search();
			});
	}

	show_result(r) {
		const billing = r.entry_type === "Billing";
		const name = qc_esc(r.name);
		const doc = r.sales_order ? qc_link_to("Sales Order", r.sales_order) : r.stock_entry ? qc_link_to("Stock Entry", r.stock_entry) : "";
		const notes = [`${qc_link_to("Quick Entry", r.name)} → ${doc}`];
		if (billing) {
			notes.push(
				r.mode_of_payment && r.payment_entry
					? __("Paid by {0}", [qc_esc(r.mode_of_payment)])
					: r.mode_of_payment
					? __("Not paid yet: the Sales Order is a draft")
					: __("Pay Later")
			);
		}
		if (r.amended_from) notes.push(__("Replaces {0} (cancelled)", [qc_esc(r.amended_from)]));
		if (r.whatsapp_status) notes.push(`WhatsApp: ${qc_esc(r.whatsapp_status)}`);
		this.$(".qc-result").html(`<div class="qc-card qc-done">
			<div class="qc-done-head"><span class="qc-done-icon">${qc_icon("check")}</span><div><b>${
			billing ? __("Bill saved") : r.amended_from ? __("Receipt updated") : __("Stock received")
		}</b><span>${this.money(qc_bill_total(r))}</span></div></div>
			${notes.map((n) => `<div class="qc-hint">${n}</div>`).join("")}
			<div class="qc-done-actions">
				<button type="button" class="btn qc-btn qc-btn-sm qc-print" data-name="${name}">${qc_icon("print")}<span>${__("Print")}</span></button>
				<a class="btn qc-btn qc-btn-sm" href="${qc_pdf_url(r.name)}" target="_blank" rel="noopener">${qc_icon("file")}<span>PDF</span></a>
				${
					billing
						? ""
						: `<button type="button" class="btn qc-btn qc-btn-sm qc-edit-entry" data-name="${name}">${qc_icon("edit")}<span>${__("Edit")}</span></button>
						<button type="button" class="btn qc-btn qc-btn-sm qc-btn-red qc-cancel-entry" data-name="${name}">${qc_icon("close")}<span>${__(
								"Cancel"
						  )}</span></button>`
				}</div></div>`);
	}

	// Print Method (Quick Entry Settings): Print Screen, Direct (PC) -- the same
	// print, sent straight to the default printer by Chrome / Edge started with
	// --kiosk-printing --, RawBT (Android) -- receipt text to the RawBT app, which
	// prints at once on its Bluetooth / USB printer --, or Auto (RawBT on
	// Android, Direct elsewhere). After billing nothing waits for the printer.
	print_entry(name, after_billing) {
		if (!name) return;
		const html = () => {
			if (!after_billing) frappe.dom.freeze(__("Preparing the print…"));
			return frappe
				.xcall(`${QC_API}.get_print_html`, { name })
				.then((m) => m && qc_print_html(m.html, () => after_billing && this.focus_search()))
				.catch(() => {})
				.finally(() => !after_billing && frappe.dom.unfreeze());
		};
		if (qc_print_method(this.defaults) !== "RawBT (Android)") return html();
		return frappe
			.xcall(`${QC_API}.get_receipt_text`, { name })
			.then((m) => (m && m.text ? qc_print_rawbt(m.text) : html())) // a Stock Receipt: the normal print
			.catch(() => {});
	}

	// Rows of latest entries (counter and dashboard).
	entry_rows(rows, none) {
		if (!rows.length) return this.empty("bills", none);
		return rows
			.map((r) => {
				const bill = r.entry_type === "Billing";
				return `<div class="qc-entry qc-open-bill" data-name="${qc_esc(r.name)}" role="button" tabindex="0">
					<i class="qc-badge ${bill ? "" : "qc-badge-blue"}">${bill ? __("Bill") : __("Receipt")}</i>
					<div class="qc-item-text"><b>${qc_esc(bill ? r.customer_name || __("Walk-in") : r.supplier_name || __("Stock received"))}</b>
						<small>${qc_esc(r.name)} · ${qc_time(r.creation)}</small></div>
					<b class="qc-amount">${format_currency(qc_bill_total(r), r.currency)}</b></div>`;
			})
			.join("");
	}

	show_recent() {
		if (QC_UI.is_open()) return;
		const $list = $(`<div class="qc-recent-list">${__("Loading…")}</div>`);
		this.recent_box = QC_UI.box({
			title: __("Recent Transactions"),
			kind: "form",
			body: $list,
			buttons: [
				{ label: __("Close") },
				{
					label: __("View all"),
					primary: true,
					action: () => {
						this.sub = "bills";
						this.set_view(this.is_manager ? "Manage" : "Sales");
					},
				},
			],
			on_close: () => (this.recent_box = null),
		});
		frappe
			.xcall(`${QC_API}.recent_entries`, { company: this.company(), limit: 10 })
			.then((rows) => $list.html(this.entry_rows(rows || [], __("No entries yet."))))
			.catch(() => this.recent_box && this.recent_box.close());
	}

	// -----------------------------------------------------------------
	// Dashboard
	// -----------------------------------------------------------------

	load_dashboard() {
		const args = { company: this.company(), period: this.$(".qc-d-period").val() };
		return frappe.xcall(`${QC_PAGE}.get_dashboard`, args).then((d) => {
			if (!d || args.company !== this.company() || args.period !== this.$(".qc-d-period").val()) return;
			this.dash = d;
			const t = d.totals;
			const p = d.previous;
			this.stat("amount", this.money(t.amount), qc_change(t.amount, p.amount));
			this.stat("qty", qc_qty_text(t.qty), qc_change(t.qty, p.qty));
			this.stat("bills", t.bills, qc_change(t.bills, p.bills));
			if (t.profit !== undefined) {
				this.stat(
					"profit",
					this.money(t.profit),
					t.without_cost ? __("Too high: {0} lines have no cost", [t.without_cost]) : qc_change(t.profit, p.profit)
				);
			}
			const average = (x) => (x.bills ? flt(x.amount / x.bills, 2) : 0);
			this.stat("average", this.money(average(t)), qc_change(average(t), average(p)));
			this.$(".qc-d-range").html(
				[
					qc_range(d.from_date, d.to_date),
					d.own_only ? __("your own bills") : "",
					__("before tax"),
					d.low_stock ? `<button type="button" class="qc-link-text" data-view="Stock">${__("{0} items low on stock", [d.low_stock])}</button>` : "",
				]
					.filter(Boolean)
					.join(" · ")
			);
			this.draw_chart(d);
			this.draw_donut(d);
			const most = Math.max(1, ...d.top_items.map((i) => flt(i.qty)));
			this.$(".qc-top-items").html(
				d.top_items
					.map(
						(i, n) => `<div class="qc-top-item"><span class="qc-rank">${n + 1}</span>${this.picture(i, "qc-pic-sm")}
							<div class="qc-item-text"><b>${qc_esc(i.item_name)}</b><i class="qc-meter"><i style="width:${(flt(i.qty) / most) * 100}%"></i></i></div>
							<small>${qc_qty_text(i.qty)} ${qc_esc(i.uom || "")}</small><b class="qc-amount">${this.money(i.amount)}</b></div>`
					)
					.join("") || this.empty("trophy", __("No items sold in this period."))
			);
			this.$(".qc-activity").html(this.entry_rows(d.activity || [], __("No entries yet.")));
		});
	}

	stat(key, value, note) {
		const $s = this.$(`[data-stat="${key}"]`);
		$s.find(".qc-stat-value").text(value);
		$s.find(".qc-stat-note").html(note || "");
	}

	// This period against the one before, as a line. The points answer to the pointer.
	draw_chart(d) {
		const $host = this.$(".qc-chart");
		const W = Math.max(280, Math.round($host.width() || 640));
		const H = 230;
		const left = 52;
		const right = 26;
		const top = 14;
		const bottom = 28;
		const now = d.series.map((s) => flt(s.amount));
		const before = d.previous_series.map((s) => flt(s.amount));
		const n = Math.max(now.length, before.length);
		if (!now.some(Boolean) && !before.some(Boolean)) return $host.html(this.empty("chart", __("No sales in this period.")));
		const max = qc_nice(Math.max(...now, ...before));
		const x = (i) => (n === 1 ? (left + W - right) / 2 : left + (i * (W - left - right)) / (n - 1));
		const y = (v) => top + (1 - Math.max(0, v) / max) * (H - top - bottom);
		const path = (rows) => rows.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
		const day = (s) => moment(s).format({ month: "MMM", hour: "h A" }[d.by] || "MMM D");
		const grid = [0, 0.25, 0.5, 0.75, 1]
			.map(
				(f) => `<line x1="${left}" x2="${W - right}" y1="${y(max * f)}" y2="${y(max * f)}"/>
				<text x="${left - 8}" y="${y(max * f) + 4}" text-anchor="end">${qc_short(max * f)}</text>`
			)
			.join("");
		const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - left) / 76))));
		const names = (d.series.length >= n ? d.series : d.previous_series)
			.map((s, i) => (i % every ? "" : `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${qc_esc(day(s.date))}</text>`))
			.join("");
		const dots = (rows, cls) => (rows.length === 1 ? `<circle class="${cls}" cx="${x(0)}" cy="${y(rows[0])}" r="5"/>` : "");
		$host.html(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${__("Sales Overview")}">
			<defs><linearGradient id="qc-fill" x1="0" y1="0" x2="0" y2="1"><stop class="qc-fill-1" offset="0"/><stop class="qc-fill-2" offset="1"/></linearGradient></defs>
			<g class="qc-grid">${grid}${names}</g>
			${now.length > 1 ? `<path d="${path(now)}L${x(now.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z" fill="url(#qc-fill)"/>` : ""}
			<path class="qc-l-before" d="${path(before)}"/><path class="qc-l-now" d="${path(now)}"/>
			${dots(before, "qc-dot-before")}${dots(now, "qc-dot-now")}
			<g class="qc-cursor hidden"><line y1="${top}" y2="${H - bottom}"/><circle class="qc-dot-before" r="4"/><circle class="qc-dot-now" r="5"/></g>
			</svg><div class="qc-tip hidden"></div>`);
		const $svg = $host.find("svg");
		const $tip = $host.find(".qc-tip");
		$svg.on("pointermove pointerdown", (e) => {
			const px = e.originalEvent.clientX - $svg.get(0).getBoundingClientRect().left;
			const i = Math.min(n - 1, Math.max(0, n === 1 ? 0 : Math.round(((px - left) / (W - left - right)) * (n - 1))));
			const $c = $host.find(".qc-cursor").removeClass("hidden");
			$c.find("line").attr({ x1: x(i), x2: x(i) });
			const at = (sel, v) => $c.find(sel).toggleClass("hidden", v === undefined).attr({ cx: x(i), cy: y(v || 0) });
			at(".qc-dot-now", now[i]);
			at(".qc-dot-before", before[i]);
			const row = (s, cls) => (s ? `<div><i class="${cls}"></i>${qc_esc(day(s.date))}<b>${this.money(s.amount)}</b></div>` : "");
			$tip
				.html(row(d.series[i], "qc-k-now") + row(d.previous_series[i], "qc-k-before"))
				.removeClass("hidden")
				.css({ left: Math.min(Math.max(x(i), 95), W - 95), top: 4 });
		});
		$svg.on("pointerleave", () => {
			$host.find(".qc-cursor").addClass("hidden");
			$tip.addClass("hidden");
		});
	}

	// How the bills were paid. More than five modes: the rest together.
	draw_donut(d) {
		const $host = this.$(".qc-donut");
		let rows = d.payment_modes.map((m) => ({ mode: __(m.mode), amount: flt(m.amount), bills: m.bills }));
		if (rows.length > 5) {
			const rest = rows.slice(4);
			rows = rows.slice(0, 4).concat({
				mode: __("Others"),
				amount: rest.reduce((a, r) => a + r.amount, 0),
				bills: rest.reduce((a, r) => a + r.bills, 0),
			});
		}
		const total = rows.reduce((a, r) => a + r.amount, 0);
		if (!total) return $host.html(this.empty("cash", __("No payments in this period.")));
		const C = 2 * Math.PI * 42;
		const gap = rows.filter((r) => r.amount).length > 1 ? 2 : 0;
		let at = 0;
		const arcs = rows
			.map((r, i) => {
				const len = (r.amount / total) * C;
				const arc = `<circle class="qc-c${i}" cx="60" cy="60" r="42" stroke-dasharray="${Math.max(0.5, len - gap)} ${C}" stroke-dashoffset="${-at}"/>`;
				at += len;
				return arc;
			})
			.join("");
		$host.html(`<div class="qc-donut-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)">${arcs}</g></svg>
				<div><small>${__("Total")}</small><b class="${this.money(total).length > 12 ? "qc-long" : ""}">${this.money(total)}</b><small>${__("incl. tax")}</small></div></div>
			<div class="qc-donut-rows">${rows
				.map(
					(r, i) => `<div><i class="qc-b${i}"></i><span>${qc_esc(r.mode)}</span><small>${Math.round((r.amount / total) * 100)}%</small><b>${this.money(
						r.amount
					)}</b></div>`
				)
				.join("")}</div>`);
	}

	// -----------------------------------------------------------------
	// Stock
	// -----------------------------------------------------------------

	load_stock(more) {
		if (!this.defaults.configured) return;
		const asked = (this.stock_asked = (this.stock_asked || 0) + 1);
		return frappe
			.xcall(`${QC_API}.get_stock_list`, {
				company: this.company(),
				txt: this.$(".qc-stock-search").val(),
				in_stock_only: this.$("[name=instock]").prop("checked") ? 1 : 0,
				start: more ? (this.stock_rows || []).length : 0,
				page_len: 30,
			})
			.then((m) => {
				if (!m || asked !== this.stock_asked) return;
				this.low_stock_qty = m.low_stock_qty;
				this.stock_rows = more ? (this.stock_rows || []).concat(m.rows) : m.rows;
				this.$(".qc-stock-more").toggleClass("hidden", !m.more);
				this.$(".qc-stock-note").text(__("Warehouse: {0}", [m.warehouse]));
				this.render_stock();
			});
	}

	render_stock() {
		const word = { ok: __("In Stock"), low: __("Low Stock"), out: __("Out of Stock") };
		this.$(".qc-stock-list").html(
			qc_table(
				[__("Item"), [__("Available"), "r"], [__("Unit"), "wide"], [__("Rate"), "r"], __("Status"), [__("Action"), "r"]],
				(this.stock_rows || []).map((r) => {
					const level = this.stock_level(r);
					const code = qc_esc(r.item_code);
					const held = flt(r.reserved_qty)
						? `<small>${__("{0} on hand · {1} on orders", [qc_qty_text(r.actual_qty), qc_qty_text(r.reserved_qty)])}</small>`
						: "";
					return `<tr><td><div class="qc-cell-item">${this.picture(r, "qc-pic-sm")}<div class="qc-item-text"><b>${qc_esc(
						r.item_name
					)}</b>${r.item_name !== r.item_code ? `<small>${code}</small>` : ""}</div></div></td>
						<td class="r"><b>${qc_qty_text(r.available_qty)}</b>${held}</td><td class="wide">${qc_esc(r.stock_uom)}</td>
						<td class="r">${r.rate ? this.money(r.rate) : "—"}</td><td><i class="qc-badge qc-level-${level}">${word[level]}</i></td>
						<td class="r qc-acts"><button type="button" class="btn qc-btn qc-btn-sm qc-stock-add" data-mode="Billing" data-item="${code}">${__(
						"Bill"
					)}</button><button type="button" class="btn qc-btn qc-btn-sm qc-stock-add" data-mode="Stock Receipt" data-item="${code}">${__(
						"Receive"
					)}</button><button type="button" class="qc-mini qc-item-edit" data-item="${code}" title="${__("Edit item")}" aria-label="${__(
						"Edit item"
					)}">${qc_icon("edit")}</button></td></tr>`;
				}),
				this.empty("box", __("No items found."))
			)
		);
	}

	// -----------------------------------------------------------------
	// Sales
	// -----------------------------------------------------------------

	set_sales_range(range) {
		if (range === "custom") return this.$(".qc-s-from").trigger("focus");
		const today = frappe.datetime.get_today();
		const add = (n) => frappe.datetime.add_days(today, n);
		const from = { yesterday: add(-1), week: add(-6), month: frappe.datetime.month_start(), 30: add(-29) }[range] || today;
		this.$(".qc-s-from").val(from);
		this.$(".qc-s-to").val(range === "yesterday" ? from : today);
		this.$(".qc-s-range").val(range);
		this.load_sales();
	}

	sales_args() {
		return {
			company: this.company(),
			from_date: this.$(".qc-s-from").val(),
			to_date: this.$(".qc-s-to").val(),
			item_code: this.sales_item.value || "",
			mode_of_payment: this.$(".qc-s-mode").val() || "",
		};
	}

	load_sales() {
		const args = this.sales_args();
		if (!args.company || !this.defaults.configured) return;
		if (!args.from_date || !args.to_date) return this.mark(".qc-sales .qc-dates", __("Pick both dates."));
		if (args.from_date > args.to_date) return this.mark(".qc-sales .qc-dates", __("The first date is after the second."));
		const asked = (this.sales_asked = (this.sales_asked || 0) + 1);
		this.load_sales_list();
		return frappe.xcall(`${QC_API}.get_sales_summary`, args).then((r) => r && asked === this.sales_asked && this.render_sales(r));
	}

	render_sales(r) {
		const t = r.totals || {};
		const tax = flt(t.grand_total) && flt(t.grand_total) !== flt(t.amount);
		this.stat("s_amount", this.money(t.amount), tax ? __("{0} incl. taxes", [this.money(t.grand_total)]) : __("before tax"));
		this.stat("s_bills", t.bills || 0, __("{0} items · {1} qty", [t.items || 0, qc_qty_text(t.qty)]));
		this.stat("s_average", this.money(t.bills ? flt(t.amount / t.bills, 2) : 0), __("per bill"));
		const before = flt(r.previous_amount);
		const growth = before ? ((flt(t.amount) - before) / before) * 100 : null;
		this.stat("s_growth", growth === null ? "–" : `${growth > 0 ? "+" : ""}${growth.toFixed(1)}%`, __("{0} the period before", [this.money(before)]));
		const none = this.empty("chart", __("No sales in this period."));
		const max = Math.max(1, ...r.by_date.map((d) => flt(d.amount)));
		this.$(".qc-s-dates").html(
			qc_table(
				[__("Date"), [__("Bills"), "r"], [__("Qty"), "r"], [__("Amount"), "r"]],
				r.by_date.map(
					(d) => `<tr><td class="day">${qc_esc(frappe.datetime.str_to_user(d.date))}<i class="qc-meter"><i style="width:${
						(flt(d.amount) / max) * 100
					}%"></i></i></td><td class="r">${d.bills}</td><td class="r">${qc_qty_text(d.qty)}</td><td class="r"><b>${this.money(d.amount)}</b></td></tr>`
				),
				none
			)
		);
		this.$(".qc-s-items").html(
			qc_table(
				[__("Item"), [__("Qty"), "r"], [__("Amount"), "r"]],
				r.by_item.map(
					(i) => `<tr><td><div class="qc-item-text"><b>${qc_esc(i.item_name || i.item_code)}</b>${
						i.item_name && i.item_name !== i.item_code ? `<small>${qc_esc(i.item_code)}</small>` : ""
					}</div></td><td class="r">${qc_qty_text(i.qty)} <small>${qc_esc(i.uom || "")}</small></td><td class="r"><b>${this.money(i.amount)}</b></td></tr>`
				),
				none
			)
		);
		this.$(".qc-s-users-card").toggleClass("hidden", !!r.own_only);
		this.$(".qc-s-users").html(
			qc_table(
				[__("Cashier"), [__("Bills"), "r"], [__("Amount"), "r"]],
				(r.by_user || []).map(
					(u) => `<tr><td>${qc_esc(u.full_name || u.user)}</td><td class="r">${u.bills}</td><td class="r"><b>${this.money(u.amount)}</b></td></tr>`
				),
				none
			)
		);
		this.$(".qc-s-note").text(
			(r.own_only ? `${__("Showing your own bills.")} ` : "") + __("Cancelled bills are not counted. The cards show amounts before tax.")
		);
	}

	load_sales_list(more) {
		const asked = (this.list_asked = (this.list_asked || 0) + 1);
		return frappe
			.xcall(`${QC_PAGE}.list_sales`, { ...this.sales_args(), start: more ? this.sales_rows.length : 0, page_len: 10 })
			.then((m) => {
				if (!m || asked !== this.list_asked) return;
				this.sales_rows = more ? this.sales_rows.concat(m.rows) : m.rows;
				this.$(".qc-s-more").toggleClass("hidden", !m.more);
				this.$(".qc-s-list").html(
					qc_table(
						[__("Date"), [__("Bill"), "wide"], __("Customer"), [__("Items"), "r wide"], [__("Total"), "r"], __("Payment")],
						this.sales_rows.map(
							(r) => `<tr class="qc-open-bill" data-name="${qc_esc(r.name)}" role="button" tabindex="0"><td class="day">${qc_esc(
								frappe.datetime.str_to_user(r.posting_date)
							)}</td><td class="wide">${qc_esc(r.name)}</td><td>${qc_esc(r.customer_name || __("Walk-in"))}</td><td class="r wide">${
								r.items
							}</td><td class="r"><b>${this.money(r.grand)}</b></td><td>${qc_pay_badge(r.mode_of_payment)}</td></tr>`
						),
						this.empty("bills", __("No bills in this period."))
					)
				);
			});
	}

	// -----------------------------------------------------------------
	// Manage: bills, customers, item groups, settings
	// -----------------------------------------------------------------

	set_sub(sub) {
		this.sub = sub;
		this.$(".qc-sub-btn").each((_, b) => {
			const on = $(b).data("sub") === sub;
			$(b).toggleClass("active", on).attr("aria-selected", on ? "true" : "false");
		});
		this.$(".qc-pane").each((_, p) => $(p).toggleClass("hidden", $(p).data("pane") !== sub));
		this.$(".qc-side-settings").toggleClass("active", sub === "settings");
		this.$('.qc-nav [data-view="Manage"]').toggleClass("qc-under", sub === "settings");
		if (sub === "bills" && !this.$(".qc-b-from").val()) {
			const today = frappe.datetime.get_today();
			this.$(".qc-b-from").val(frappe.datetime.add_days(today, -6));
			this.$(".qc-b-to").val(today);
		}
		if (sub === "settings") return this.load_settings();
		this.load_pane(sub);
	}

	load_pane(sub, more) {
		this.panes = this.panes || {};
		const pane = (this.panes[sub] = this.panes[sub] || { rows: [], asked: 0 });
		const asked = ++pane.asked;
		const start = more ? pane.rows.length : 0;
		const company = this.company();
		const show = (m, head, row, icon) => {
			if (!m || asked !== pane.asked) return;
			pane.rows = more ? pane.rows.concat(m.rows) : m.rows;
			this.$(`.qc-${sub}-list`).html(qc_table(head, pane.rows.map(row), this.empty(icon, __("Nothing found."))));
			this.$(`.qc-more[data-more="${sub}"]`).toggleClass("hidden", !m.more);
		};
		if (sub === "bills") {
			const from_date = this.$(".qc-b-from").val();
			const to_date = this.$(".qc-b-to").val();
			if (from_date && to_date && from_date > to_date) {
				return this.mark(".qc-manage .qc-dates", __("The first date is after the second."));
			}
			return frappe
				.xcall(`${QC_API}.list_bills`, {
					company,
					from_date,
					to_date,
					entry_type: this.$(".qc-b-type").val(),
					txt: this.$(".qc-b-search").val(),
					start,
				})
				.then((m) =>
					show(
						m,
						[__("Date"), [__("Number"), "wide"], __("Customer / Supplier"), [__("By"), "wide"], [__("Qty"), "r wide"], [__("Total"), "r"], __("Status")],
						(r) => {
							const bill = r.entry_type === "Billing";
							const badge =
								r.docstatus === 2
									? `<i class="qc-badge qc-level-out">${__("Cancelled")}</i>`
									: bill
									? qc_pay_badge(r.mode_of_payment)
									: `<i class="qc-badge qc-badge-blue">${__("Receipt")}</i>`;
							return `<tr class="qc-open-bill ${r.docstatus === 2 ? "qc-cancelled" : ""}" data-name="${qc_esc(r.name)}" role="button" tabindex="0">
								<td class="day">${qc_esc(frappe.datetime.str_to_user(r.posting_date))}</td><td class="wide">${qc_esc(r.name)}</td>
								<td>${qc_esc((bill ? r.customer_name : r.supplier_name) || "—")}</td><td class="wide">${qc_esc(r.by)}</td>
								<td class="r wide">${qc_qty_text(r.total_qty)}</td><td class="r"><b>${format_currency(qc_bill_total(r), r.currency)}</b></td><td>${badge}</td></tr>`;
						},
						"bills"
					)
				);
		}
		if (sub === "customers") {
			return frappe
				.xcall(`${QC_API}.list_customers`, { txt: this.$(".qc-c-search").val(), start, company })
				.then((m) =>
					show(
						m,
						[__("Customer"), __("WhatsApp"), [__("Type"), "wide"], [__("Customer Group"), "wide"]],
						(c) => `<tr><td><b>${qc_esc(c.customer_name)}</b></td><td>${qc_esc(c.whatsapp_number || "—")}</td><td class="wide">${qc_esc(
							__(c.customer_type || "")
						)}</td><td class="wide">${qc_esc(c.customer_group || "")}</td></tr>`,
						"users"
					)
				);
		}
		if (sub === "groups") {
			return frappe
				.xcall(`${QC_API}.list_item_groups`, { txt: this.$(".qc-g-search").val(), company })
				.then((rows) =>
					show(
						{ rows: rows || [] },
						[__("Item Group"), __("Under"), [__("Items"), "r"]],
						(g) => `<tr><td>${g.is_group ? qc_icon("folder") : ""} <b>${qc_esc(g.name)}</b></td><td>${qc_esc(
							g.parent_item_group || "—"
						)}</td><td class="r">${g.items}</td></tr>`,
						"folder"
					)
				);
		}
	}

	load_settings() {
		return frappe.xcall(`${QC_PAGE}.get_counter_settings`, { company: this.company() }).then((s) => s && this.render_settings(s));
	}

	render_settings(s) {
		const fact = (label, value) => `<div class="qc-fact"><span>${label}</span><b>${qc_esc(value || "—")}</b></div>`;
		const select = (name, label, options, value) => `<div class="qc-f"><label class="qc-label" for="qc-f-${name}">${label}</label>
			<select class="form-control qc-input" name="${name}" id="qc-f-${name}">${options
			.map(([v, l]) => `<option value="${qc_esc(v)}" ${v === value ? "selected" : ""}>${qc_esc(l)}</option>`)
			.join("")}</select></div>`;
		const toggle = (name, label, help, value) =>
			`<label class="qc-switch-row"><span>${label}<small>${help}</small></span>${qc_switch(name, value ? "checked" : "")}</label>`;
		const same = (list) => list.map((v) => [v, __(v)]);
		this.$(".qc-settings").html(`<div class="qc-split">
			<div><div class="qc-card"><div class="qc-card-head"><h2>${qc_icon("print")}${__("Printing")}</h2></div>
				${toggle("auto_print", __("Print after billing"), __("The bill prints by itself when it is saved."), s.auto_print)}
				${select("print_method", __("Print Method"), same(["Auto", "RawBT (Android)", "Direct (PC)", "Print Screen"]), s.print_method)}
				${select("receipt_width", __("Receipt Width"), same(["80 mm", "58 mm"]), s.receipt_width)}</div>
			<div class="qc-settings-foot"><button type="button" class="btn qc-btn qc-btn-main qc-save-settings">${qc_icon("check")}<span>${__(
			"Save Settings"
		)}</span></button></div></div>
			<div><div class="qc-card"><div class="qc-card-head"><h2>${qc_icon("cart")}${__("Billing")}</h2></div>
				${select(
					"default_mode_of_payment",
					__("Payment mode to start with"),
					[["", __("Pay Later")], ...(s.payment_modes || []).map((m) => [m, m])],
					s.default_mode_of_payment
				)}
				<div class="qc-f"><label class="qc-label" for="qc-f-low_stock_qty">${__("Low stock at or below")}</label>
					<input type="number" min="0" step="any" inputmode="decimal" class="form-control qc-input" name="low_stock_qty" id="qc-f-low_stock_qty"
						value="${flt(s.low_stock_qty)}"></div>
				${
					s.can_send_bill
						? toggle("send_on_whatsapp", __("Send bills on WhatsApp"), __("Can be switched off on each bill."), s.send_on_whatsapp)
						: ""
				}</div>
			<div class="qc-card"><div class="qc-card-head"><h2>${qc_icon("store")}${__("Business")}</h2></div>
				${fact(__("Company"), s.company_name)}${fact(__("Phone"), s.phone_no)}${fact(__("Tax ID"), s.tax_id)}${fact(__("Warehouse"), s.warehouse)}
				${fact(__("Price List"), s.price_list)}${fact(__("Taxes on bills"), s.taxes_and_charges || __("None"))}
				<p class="qc-hint">${__("These are changed in the desk by your administrator.")}</p></div></div>
		</div>`);
	}

	save_settings() {
		const $p = this.$(".qc-settings");
		const low = $p.find("[name=low_stock_qty]").val();
		if (low === "" || flt(low) < 0) return this.mark(".qc-settings [name=low_stock_qty]", __("Enter 0 or more."));
		const data = { low_stock_qty: flt(low) };
		["print_method", "receipt_width", "default_mode_of_payment"].forEach((f) => (data[f] = $p.find(`[name=${f}]`).val()));
		$p.find("input[type=checkbox]").each((_, el) => (data[el.name] = el.checked ? 1 : 0));
		frappe.dom.freeze(__("Saving…"));
		frappe
			.xcall(`${QC_PAGE}.save_counter_settings`, { company: this.company(), data })
			.then((s) => {
				this.render_settings(s);
				["auto_print", "print_method", "receipt_width", "default_mode_of_payment", "send_on_whatsapp"].forEach(
					(f) => (this.defaults[f] = s[f])
				);
				this.low_stock_qty = s.low_stock_qty;
				if (!this.carts.Billing.length) this.reset_bill();
				QC_UI.toast({ message: __("Settings saved"), indicator: "green" });
			})
			.catch(() => {})
			.finally(() => frappe.dom.unfreeze());
	}

	// -----------------------------------------------------------------
	// A bill or receipt: view, edit, cancel
	// -----------------------------------------------------------------

	show_bill(name) {
		if (!name || QC_UI.is_open()) return;
		frappe.xcall(`${QC_API}.get_bill`, { name }).then((b) => {
			if (!b) return;
			const billing = b.entry_type === "Billing";
			const money = (v) => format_currency(v, b.currency);
			const doc = b.sales_order || b.stock_entry;
			const taxes = b.taxes || [];
			const payable = flt(b.rounded_total) || flt(b.grand_total);
			const fact = (label, html) => `<div class="qc-fact"><span>${label}</span><b>${html}</b></div>`;
			const total = (label, value, cls) => `<div class="${cls || ""}"><span>${label}</span><b>${value}</b></div>`;
			const $view = $(`<div class="qc-bill-view">
				<div class="qc-facts">
					${fact(__("Date"), qc_esc(frappe.datetime.str_to_user(b.posting_date)))}
					${billing ? fact(__("Customer"), qc_esc(b.customer_name || "—")) + fact(__("Payment"), qc_esc(b.mode_of_payment || __("Pay Later"))) : ""}
					${b.supplier_name ? fact(__("Supplier"), qc_esc(b.supplier_name)) : ""}
					${b.supplier_invoice_no ? fact(__("Invoice Number"), qc_esc(b.supplier_invoice_no)) : ""}
					${fact(__("By"), qc_esc(b.by))}
					${doc ? fact(b.sales_order ? __("Sales Order") : __("Stock Entry"), qc_link_to(b.sales_order ? "Sales Order" : "Stock Entry", doc)) : ""}
					${b.docstatus === 2 ? fact(__("Status"), `<i class="qc-badge qc-level-out">${__("Cancelled")}</i>`) : ""}
					${b.amended_from ? fact(__("Replaces"), qc_esc(b.amended_from)) : ""}
					${b.amended_to ? fact(__("Edited as"), qc_esc(b.amended_to)) : ""}
				</div>
				${qc_table(
					[__("Item"), [__("Qty"), "r"], [billing ? __("Rate") : __("Cost"), "r"], [__("Amount"), "r"]],
					b.items.map(
						(i) => `<tr><td>${qc_esc(i.item_name)}</td><td class="r">${qc_qty_text(i.qty)} <small>${qc_esc(i.uom || "")}</small></td>
							<td class="r">${money(i.rate)}</td><td class="r"><b>${money(i.amount)}</b></td></tr>`
					)
				)}
				<div class="qc-totals">
					${total(__("Total ({0} qty)", [qc_qty_text(b.total_qty)]), money(b.total))}
					${taxes.length ? total(__("Taxable Value"), money(b.net_total)) : ""}
					${taxes.map((t) => total(`${qc_esc(t.description)}${t.included ? ` (${__("incl.")})` : ""}`, money(t.tax_amount))).join("")}
					${payable && (taxes.length || payable !== flt(b.total)) ? total(__("Grand Total"), money(payable), "qc-grand") : ""}
				</div>
				${
					b.can_change
						? `<div class="qc-done-actions"><button type="button" class="btn qc-btn qc-btn-sm qc-dlg-edit">${qc_icon("edit")}<span>${__(
								"Edit Receipt"
						  )}</span></button><button type="button" class="btn qc-btn qc-btn-sm qc-btn-red qc-dlg-cancel">${qc_icon("close")}<span>${__(
								"Cancel Receipt"
						  )}</span></button></div><p class="qc-hint">${__("Edit cancels this receipt and saves a corrected copy. Cancel takes its stock back out.")}</p>`
						: ""
				}</div>`);
			const printable = !!doc && b.docstatus === 1;
			const box = QC_UI.box({
				title: `${billing ? __("Bill") : __("Stock Receipt")} ${b.name}`,
				kind: "form",
				cls: "qc-box-wide",
				body: $view,
				buttons: printable
					? [
							{ label: "PDF", keep: true, action: () => window.open(qc_pdf_url(b.name), "_blank") },
							{ label: __("Print"), primary: true, action: () => void this.print_entry(b.name) },
					  ]
					: [{ label: __("Close") }],
			});
			$view.on("click", ".qc-dlg-edit", () => {
				box.close();
				this.edit_entry(b.name, b);
			});
			$view.on("click", ".qc-dlg-cancel", () => this.cancel_entry(b.name, () => box.close()));
		});
	}

	edit_entry(name, bill) {
		if (!name) return;
		const load = bill ? Promise.resolve(bill) : frappe.xcall(`${QC_API}.get_bill`, { name });
		load.then((b) => {
			if (!b) return;
			if (!b.can_change) {
				return QC_UI.message({ message: __("{0} can't be edited: only a submitted Stock Receipt can.", [qc_esc(b.name)]), indicator: "orange" });
			}
			const start = () => {
				this.$(".qc-result").empty();
				this.editing = { name: b.name, posting_date: b.posting_date, remarks: b.remarks };
				this.set_view("Stock Receipt");
				this.supplier.set(b.supplier || "", b.supplier_name);
				this.$(".qc-invoice").val(b.supplier_invoice_no || "");
				this.$(".qc-date").val(b.posting_date);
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
				this.cart.forEach((r) => this.fetch_rate(r)); // stock figures
				this.render_edit_banner();
				this.refresh();
				this.show_order(true);
			};
			// Don't silently throw away what's on the counter.
			if (!this.carts["Stock Receipt"].length || (this.editing && this.editing.name === b.name)) return start();
			QC_UI.confirm({
				title: __("Edit {0}?", [b.name]),
				message: __("The items on the receipt being entered are cleared."),
				yes: __("Edit"),
				no: __("Go back"),
				action: start,
			});
		}).catch(() => {});
	}

	render_edit_banner() {
		const billing = this.billing();
		const e = billing ? null : this.editing;
		this.$(".qc-edit-banner").html(
			e
				? `<div class="qc-edit-note">${qc_icon("edit")}<span>${__("Editing Stock Receipt {0} of {1}. Saving cancels it and receives this list instead.", [
						`<b>${qc_esc(e.name)}</b>`,
						qc_esc(frappe.datetime.str_to_user(e.posting_date)),
				  ])}</span><button type="button" class="btn qc-btn qc-btn-sm qc-edit-discard">${__("Discard")}</button></div>`
				: ""
		);
		this.$(".qc-submit").html(
			`<span>${billing ? __("Submit Bill") : e ? __("Update Receipt") : __("Save Receipt")}</span>${qc_icon("arrow")}`
		);
		this.$(".qc-open-order span").text(billing ? __("View Bill") : __("View Receipt"));
	}

	cancel_entry(name, after) {
		if (!name) return;
		QC_UI.confirm({
			title: __("Cancel {0}?", [name]),
			message: __("Its Stock Entry is cancelled and the stock taken back out."),
			yes: __("Cancel Receipt"),
			no: __("Keep it"),
			danger: true,
			action: () => {
				frappe.dom.freeze(__("Cancelling…"));
				frappe
					.xcall(`${QC_API}.cancel_entry`, { name })
					.then(() => {
						QC_UI.toast({ message: __("{0} cancelled", [qc_esc(name)]), indicator: "green" });
						after && after();
						if (this.editing && this.editing.name === name) this.clear();
						// The card of this receipt has nothing left to act on.
						this.$(`.qc-result .qc-cancel-entry`)
							.filter((_, b) => $(b).data("name") === name)
							.closest(".qc-done-actions")
							.html(`<i class="qc-badge qc-level-out">${__("Cancelled")}</i>`);
						this.load_catalog();
						if (this.view === "Dashboard") this.load_dashboard();
						if (this.view === "Manage" && this.sub === "bills") this.load_pane("bills");
					})
					.catch(() => {})
					.finally(() => frappe.dom.unfreeze());
			},
		});
	}

	// -----------------------------------------------------------------
	// Forms: item, customer, item group
	// -----------------------------------------------------------------

	group_field(value) {
		return {
			name: "item_group",
			type: "pick",
			label: __("Item Group"),
			value,
			placeholder: __("Select a group"),
			search: qc_search("search_item_groups", () => ({ company: this.company() })),
			check: (v) => (v ? "" : __("Pick the item group.")),
		};
	}

	uom_field(value, more) {
		return { name: "uom", type: "pick", label: __("Unit"), value, half: true, search: qc_search("search_uoms"), ...more };
	}

	// GST sites (India Compliance): HSN/SAC, mandatory only when GST Settings >
	// "Validate HSN/SAC Code" is on. Item tax: the item's own GST rate.
	tax_fields(hsn, tax) {
		const required = cint(this.defaults.hsn_required);
		return [
			...(this.defaults.hsn_field
				? [
						{
							name: "gst_hsn_code",
							type: "pick",
							label: __("HSN/SAC"),
							value: hsn,
							half: true,
							optional: !required,
							search: qc_search("search_hsn_codes"),
							check: (v) => (required && !v ? __("Pick the HSN/SAC code.") : ""),
						},
				  ]
				: []),
			{
				name: "item_tax_template",
				type: "pick",
				label: __("Item Tax"),
				value: tax,
				half: true,
				optional: true,
				placeholder: __("e.g. GST 18%"),
				search: qc_search("search_item_tax_templates", () => ({ company: this.company() })),
			},
		];
	}

	name_field(label, value) {
		return { name: "item_name", label, value, check: (v) => (v ? "" : __("Enter the name of the item.")) };
	}

	// A new item on the receipt being entered: created when the receipt is saved.
	new_item_dialog() {
		QC_UI.form({
			title: __("New Item"),
			intro: __("It is created when the receipt is saved."),
			fields: [
				this.name_field(__("Item Name"), this.$(".qc-item-search").val().trim()),
				this.group_field(this.defaults.item_group),
				{ name: "qty", type: "number", label: __("Qty"), value: 1, half: true, check: (v) => (flt(v) > 0 ? "" : __("Enter a quantity above 0.")) },
				{ name: "rate", type: "money", label: __("Cost Rate"), prefix: this.symbol(), half: true },
				...this.tax_fields("", this.defaults.item_tax_template),
			],
			yes: __("Add"),
			save: (v) => {
				this.cart.push({
					item_code: null,
					item_name: v.item_name,
					item_group: v.item_group,
					gst_hsn_code: v.gst_hsn_code || null,
					item_tax_template: v.item_tax_template || null,
					qty: flt(v.qty),
					rate: flt(v.rate),
					is_new: 1,
				});
				this.$(".qc-item-search").val("");
				this.load_catalog();
				this.refresh();
			},
		});
	}

	create_item_dialog() {
		QC_UI.form({
			title: __("New Item"),
			wide: true,
			fields: [
				this.name_field(__("Item Name")),
				this.group_field(this.defaults.item_group),
				this.uom_field(this.defaults.stock_uom),
				{ name: "rate", type: "money", label: __("Selling Rate"), prefix: this.symbol(), half: true, optional: true },
				{ name: "barcode", label: __("Barcode"), half: true, optional: true },
				...this.tax_fields("", this.defaults.item_tax_template),
				{ name: "opening", type: "heading", label: __("Opening Stock") },
				{ name: "opening_qty", type: "number", label: __("Qty"), half: true, optional: true },
				{ name: "cost", type: "money", label: __("Cost Rate"), prefix: this.symbol(), half: true, optional: true },
			],
			yes: __("Create Item"),
			save: (v) =>
				frappe
					.xcall(`${QC_API}.create_item`, {
						data: { ...v, company: this.company(), rate: flt(v.rate), opening_qty: flt(v.opening_qty), cost: flt(v.cost) },
					})
					.then((m) => {
						const name = qc_esc(m.item_name);
						QC_UI.toast({
							message: m.receipt ? __("{0} created with {1} in stock", [name, qc_qty_text(v.opening_qty)]) : __("{0} created", [name]),
							indicator: "green",
						});
						this.$(".qc-stock-search").val(m.item_name);
						this.load_stock();
						this.load_groups();
						this.load_catalog();
					}),
		});
	}

	// Name, group, unit, selling price, barcode, HSN, tax, disabled.
	edit_item_dialog(item_code) {
		if (!item_code) return;
		frappe.xcall(`${QC_API}.get_item`, { company: this.company(), item_code }).then((it) => {
			if (!it) return;
			QC_UI.form({
				title: __("Edit {0}", [it.item_name]),
				wide: true,
				fields: [
					this.name_field(__("Item Name"), it.item_name),
					this.group_field(it.item_group),
					it.has_transactions
						? { name: "uom", label: __("Unit"), value: it.uom, half: true, read_only: true, help: __("Can't change: the item already has stock entries.") }
						: this.uom_field(it.uom),
					{
						name: "rate",
						type: "money",
						label: __("Selling Rate"),
						prefix: this.symbol(),
						value: it.rate,
						half: true,
						help: __("Customers' own prices stay as they are."),
					},
					{ name: "barcode", label: __("Barcode"), value: it.barcode, half: true, optional: true },
					...this.tax_fields(it.gst_hsn_code, it.item_tax_template),
					{ name: "disabled", type: "check", label: __("Disabled"), help: __("A disabled item can't be billed or received."), value: it.disabled },
				],
				save: (v) => {
					const data = { ...v, company: this.company(), item_code: it.item_code };
					if (v.rate === "") delete data.rate;
					else data.rate = flt(v.rate);
					return frappe.xcall(`${QC_API}.update_item`, { data }).then((m) => {
						QC_UI.toast({ message: __("{0} saved", [qc_esc(m.item_name)]), indicator: "green" });
						this.after_item_edit(m);
					});
				},
			});
		});
	}

	// The saved item on the counter: its name, and its looked-up price.
	after_item_edit(m) {
		const rows = this.carts.Billing.concat(this.carts["Stock Receipt"]).filter((r) => r.item_code === m.item_code);
		if (m.disabled && rows.length) {
			QC_UI.toast({ message: __("{0} is disabled: remove it before submitting.", [qc_esc(m.item_name)]), indicator: "orange" });
		}
		rows.forEach((r) => (r.item_name = m.item_name));
		this.cart.filter((r) => r.item_code === m.item_code).forEach((r) => this.fetch_rate(r)); // a typed rate stays
		this.preview_asked = null; // the item's tax may have changed
		this.refresh();
		this.load_groups();
		this.load_catalog();
		if (this.view === "Stock") this.load_stock();
	}

	create_customer_dialog() {
		QC_UI.form({
			title: __("New Customer"),
			fields: [
				{ name: "customer_name", label: __("Customer Name"), check: (v) => (v ? "" : __("Enter the customer's name.")) },
				{
					name: "whatsapp_number",
					type: "tel",
					label: __("WhatsApp Number"),
					placeholder: "91XXXXXXXXXX",
					help: __("Country code and number, e.g. 919876543210"),
					check: (v) => (v.replace(/\D/g, "").length >= 8 ? "" : __("Enter the full number with the country code.")),
				},
			],
			yes: __("Create Customer"),
			save: (v) =>
				frappe.xcall(`${QC_API}.create_customer`, { data: { ...v, company: this.company() } }).then((m) => {
					const name = qc_esc(m.customer_name);
					QC_UI.toast({
						message: m.existing ? __("{0} already has this number", [name]) : __("Customer {0} created", [name]),
						indicator: m.existing ? "orange" : "green",
					});
					if (this.view === "Manage") return this.load_pane("customers");
					this.customer.set(m.customer, m.customer_name);
					this.$(".qc-whatsapp").val(m.whatsapp_number || "");
					this.reprice();
					this.refresh();
				}),
		});
	}

	create_group_dialog() {
		QC_UI.form({
			title: __("New Item Group"),
			fields: [
				{ name: "item_group_name", label: __("Item Group Name"), check: (v) => (v ? "" : __("Enter the name of the group.")) },
				{
					name: "parent_item_group",
					type: "pick",
					label: __("Parent Group"),
					optional: true,
					help: __("Leave empty for the top level."),
					search: qc_search("search_parent_item_groups", () => ({ company: this.company() })),
				},
				{ name: "is_group", type: "check", label: __("Holds other groups"), help: __("Items can't be put in it directly.") },
			],
			yes: __("Create"),
			save: (v) =>
				frappe.xcall(`${QC_API}.create_item_group`, { data: { ...v, company: this.company() } }).then((m) => {
					QC_UI.toast({ message: __("Item Group {0} created", [qc_esc(m.name)]), indicator: "green" });
					this.load_pane("groups");
				}),
		});
	}
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

function qc_can_do(what, doctype) {
	try {
		return !!frappe.model[what](doctype);
	} catch (e) {
		return false;
	}
}
function qc_can_open(doctype) {
	return qc_can_do("can_read", doctype);
}

function qc_can_write(doctype) {
	return qc_can_do("can_write", doctype);
}

function qc_can_create(doctype) {
	return qc_can_do("can_create", doctype);
}


// A link when the user may open the document, plain text otherwise.
function qc_link_to(doctype, name) {
	const label = qc_esc(name);
	if (!qc_can_open(doctype)) return `<span>${label}</span>`;
	return `<a href="/app/${frappe.router.slug(doctype)}/${encodeURIComponent(name)}">${label}</a>`;
}

// columns: title or [title, classes]; "r" right, "wide" hidden on phones.
function qc_table(columns, rows, none) {
	if (!rows.length) return none || "";
	const head = columns
		.map((c) => (Array.isArray(c) ? c : [c, ""]))
		.map(([title, cls]) => `<th class="${cls}">${title}</th>`)
		.join("");
	return `<div class="qc-scroll-x"><table class="qc-table"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

function qc_request_id() {
	const bytes = window.crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const qc_pay_badge = (mode) =>
	mode ? `<i class="qc-badge">${qc_esc(mode)}</i>` : `<i class="qc-badge qc-level-low">${__("Pay Later")}</i>`;

// "+12.5% vs before"
function qc_change(now, before) {
	if (!flt(before)) return flt(now) ? __("no sales before this") : "";
	const change = ((flt(now) - flt(before)) / Math.abs(flt(before))) * 100;
	const cls = change > 0 ? "qc-up" : change < 0 ? "qc-downward" : "";
	return `<span class="${cls}">${change > 0 ? "+" : ""}${change.toFixed(1)}%</span> ${__("vs the period before")}`;
}

const qc_range = (from, to) =>
	from === to ? moment(from).format("MMM D, YYYY") : `${moment(from).format("MMM D")} – ${moment(to).format("MMM D, YYYY")}`;

// Today: the time; else the day.
function qc_time(value) {
	const at = frappe.datetime.convert_to_user_tz ? moment(frappe.datetime.convert_to_user_tz(value)) : moment(value);
	return at.isSame(moment(), "day") ? at.format("h:mm A") : at.format("MMM D, h:mm A");
}

// The next round number, for the top of the chart.
function qc_nice(value) {
	const power = Math.pow(10, Math.floor(Math.log10(value || 1)));
	return [1, 2, 2.5, 4, 5, 8, 10].map((f) => f * power).find((v) => v >= value) || value;
}

function qc_short(value) {
	const cut = (v, unit) => `${+v.toFixed(1)}${unit}`;
	if (value >= 1e6) return cut(value / 1e6, "M");
	if (value >= 1e3) return cut(value / 1e3, "K");
	return String(+value.toFixed(value < 10 ? 1 : 0));
}

function qc_bill_total(r) {
	return flt(r.rounded_total) || flt(r.grand_total) || flt(r.total);
}

function qc_pdf_url(name) {
	return `/api/method/${QC_API}.download_bill_pdf?name=${encodeURIComponent(name)}`;
}

// Print without leaving the counter: the bill goes into a hidden frame and
// the browser's print dialog opens (pick the receipt printer once; Chrome
// remembers it).
// "Auto" -> RawBT on Android, Direct elsewhere.
function qc_print_method(defaults) {
	const method = (defaults && defaults.print_method) || "Auto";
	if (method !== "Auto") return method;
	return /Android/i.test(navigator.userAgent || "") ? "RawBT (Android)" : "Direct (PC)";
}

// Receipt text to the RawBT app (Android): it prints at once on the printer set
// up in RawBT, with no print window. Without RawBT, Android offers to install it.
function qc_print_rawbt(text) {
	const a = document.createElement("a");
	a.href = `intent:${encodeURIComponent(text)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
	a.style.display = "none";
	document.body.appendChild(a);
	a.click();
	setTimeout(() => a.remove(), 1000);
}

function qc_print_html(html, done) {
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

function qc_qty_text(value) {
	const v = flt(value);
	return Number.isInteger(v) ? String(v) : format_number(v, null, 2);
}
