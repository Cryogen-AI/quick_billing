// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

/* Users with a counter Role Profile only use their counter page(s): the desk
 * home, workspaces and any other route open their first page. The server
 * enforces the permissions; this keeps them from landing on empty screens.
 *
 * Every counter app (Quick Billing, Business Counter, the WhatsApp Catalog
 * Counter) ships this same script and fills the same boot keys (see
 * merge_counter_boot in its setup.py): frappe.boot.counter_pages and
 * frappe.boot.counter_full_access. Whichever copy loads first does the work.
 */

(function () {
	if (window.__counter_lock_installed) return;
	window.__counter_lock_installed = true;

	function counter_pages() {
		const boot = frappe.boot || {};
		if (boot.counter_full_access) return [];
		return boot.counter_pages || [];
	}

	function keep_on_counter() {
		const pages = counter_pages();
		if (!pages.length || !frappe.get_route) return;
		const route = frappe.get_route() || [];
		if (pages.includes(route[0])) return;
		// Their own profile stays reachable (password, language ...).
		if (route[0] === "Form" && route[1] === "User" && route[2] === frappe.session.user) return;
		frappe.set_route(pages[0]);
	}

	$(document).on("app_ready", () => {
		if (!counter_pages().length) return;
		document.body.classList.add("quick-counter-only");
		keep_on_counter();
		frappe.router && frappe.router.on("change", keep_on_counter);
	});
})();
