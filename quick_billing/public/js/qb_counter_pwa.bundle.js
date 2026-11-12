// Copyright (c) 2026, Aadith and contributors
// For license information, please see license.txt

/* Install the counter as an app on phones and tablets.
 *
 * On a counter page (frappe.boot.counter_pwa lists the ones whose company has
 * Enable Web App ticked in the app's settings, see pwa.py) on a
 * phone or tablet: link the page's manifest, register the service worker and
 * offer "Install" -- the browser's install dialog on Android / Chrome, or
 * how to use Add to Home Screen on iPhone / iPad. Not shown once installed
 * (opened from the home screen) or for 14 days after "Not now"; the page's
 * menu keeps an "Install App" entry.
 *
 * Every counter app ships this same script; whichever copy loads first does
 * the work.
 */

(function () {
	if (window.__counter_pwa_installed) return;
	window.__counter_pwa_installed = true;

	const SNOOZE_DAYS = 14;
	let deferred_prompt = null;
	let active = null; // {page, title, manifest, sw, icon, theme_color}

	const ua = navigator.userAgent || "";
	const is_ios = () =>
		/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
	const is_touch_device = () =>
		is_ios() ||
		/Android|Mobile|Tablet|Silk|Kindle|PlayBook|BlackBerry|Opera Mini/i.test(ua) ||
		(window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 1024);
	const is_standalone = () =>
		window.matchMedia("(display-mode: standalone)").matches ||
		window.matchMedia("(display-mode: fullscreen)").matches ||
		navigator.standalone === true;

	const store = {
		get(key) {
			try {
				return window.localStorage.getItem(key);
			} catch (e) {
				return null;
			}
		},
		set(key, value) {
			try {
				window.localStorage.setItem(key, value);
			} catch (e) {
				/* private mode */
			}
		},
	};
	const snooze_key = (page) => `counter_pwa_snoozed:${page}`;
	const snoozed = (page) => {
		const until = parseInt(store.get(snooze_key(page)) || "0", 10);
		return until && until > Date.now();
	};

	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		deferred_prompt = event;
		refresh();
	});
	window.addEventListener("appinstalled", () => {
		deferred_prompt = null;
		hide_banner();
		frappe.show_alert &&
			frappe.show_alert({ message: __("Installed. Open it from your home screen."), indicator: "green" });
	});

	function current_counter() {
		const pwa = (frappe.boot && frappe.boot.counter_pwa) || {};
		const route = (frappe.get_route && frappe.get_route()) || [];
		const page = route[0];
		return page && pwa[page] ? Object.assign({ page }, pwa[page]) : null;
	}

	function head_tag(tag, attrs, id) {
		let el = document.getElementById(id);
		if (!el) {
			el = document.createElement(tag);
			el.id = id;
			document.head.appendChild(el);
		}
		Object.keys(attrs).forEach((k) => el.setAttribute(k, attrs[k]));
		return el;
	}

	function activate(counter) {
		if (active && active.page === counter.page) return;
		active = counter;
		head_tag("link", { rel: "manifest", href: counter.manifest }, "counter-pwa-manifest");
		head_tag("meta", { name: "theme-color", content: counter.theme_color }, "counter-pwa-theme");
		head_tag("link", { rel: "apple-touch-icon", href: counter.icon }, "counter-pwa-apple-icon");
		head_tag("meta", { name: "apple-mobile-web-app-capable", content: "yes" }, "counter-pwa-apple-capable");
		head_tag("meta", { name: "mobile-web-app-capable", content: "yes" }, "counter-pwa-capable");
		head_tag(
			"meta",
			{ name: "apple-mobile-web-app-status-bar-style", content: "default" },
			"counter-pwa-apple-status"
		);
		head_tag("meta", { name: "apple-mobile-web-app-title", content: counter.title }, "counter-pwa-apple-title");
		if ("serviceWorker" in navigator && window.isSecureContext) {
			navigator.serviceWorker.register(counter.sw, { scope: "/" }).catch(() => {});
		}
	}

	function add_menu_item(counter) {
		const wrapper = frappe.pages && frappe.pages[counter.page];
		const page = wrapper && wrapper.page;
		if (!page || wrapper.__counter_pwa_menu || !page.add_menu_item) return;
		wrapper.__counter_pwa_menu = true;
		page.add_menu_item(__("Install App"), () => {
			if (is_standalone()) {
				frappe.msgprint(__("The app is already installed and open."));
			} else if (deferred_prompt || is_ios()) {
				show_banner(true);
			} else {
				frappe.msgprint(
					__(
						"Use your browser's menu: <b>Install app</b> or <b>Add to Home screen</b>. If it isn't there, the app may already be installed."
					)
				);
			}
		});
	}

	function refresh() {
		if (!window.frappe || !frappe.boot || !is_touch_device()) return;
		const counter = current_counter();
		if (!counter) return hide_banner();
		activate(counter);
		setTimeout(() => add_menu_item(counter), 300);
		if (is_standalone() || snoozed(counter.page)) return hide_banner();
		if (deferred_prompt || is_ios()) show_banner(false);
	}

	function hide_banner() {
		const el = document.getElementById("counter-pwa-banner");
		el && el.remove();
	}

	function show_banner(forced) {
		if (!active) return;
		if (!forced && document.getElementById("counter-pwa-banner")) return;
		hide_banner();
		const ios = is_ios() && !deferred_prompt;
		const esc = frappe.utils && frappe.utils.escape_html ? frappe.utils.escape_html : (s) => s;
		const banner = document.createElement("div");
		banner.id = "counter-pwa-banner";
		banner.className = "counter-pwa-banner";
		banner.setAttribute("role", "dialog");
		banner.innerHTML = `
			<img class="counter-pwa-icon" alt="" src="${esc(active.icon)}">
			<div class="counter-pwa-text">
				<div class="counter-pwa-title">${__("Install {0}", [esc(active.title)])}</div>
				<div class="counter-pwa-sub">${
					ios
						? __("Tap {0} Share, then <b>Add to Home Screen</b>.", [
								'<svg class="counter-pwa-share" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 3l4 4h-3v8h-2V7H8l4-4zm-7 9h3v2H7v6h10v-6h-1v-2h3v10H5V12z"/></svg>',
						  ])
						: __("Opens full screen from your home screen.")
				}</div>
			</div>
			${ios ? "" : `<button type="button" class="btn btn-primary btn-sm counter-pwa-install">${__("Install")}</button>`}
			<button type="button" class="btn btn-link btn-sm counter-pwa-close" aria-label="${__("Not now")}">${__(
				"Not now"
			)}</button>`;
		document.body.appendChild(banner);
		const install = banner.querySelector(".counter-pwa-install");
		install &&
			install.addEventListener("click", async () => {
				if (!deferred_prompt) return hide_banner();
				const prompt = deferred_prompt;
				deferred_prompt = null;
				hide_banner();
				prompt.prompt();
				try {
					const choice = await prompt.userChoice;
					if (choice && choice.outcome === "dismissed") snooze(active.page);
				} catch (e) {
					/* ignore */
				}
			});
		banner.querySelector(".counter-pwa-close").addEventListener("click", () => {
			snooze(active.page);
			hide_banner();
		});
	}

	function snooze(page) {
		store.set(snooze_key(page), String(Date.now() + SNOOZE_DAYS * 86400000));
	}

	// Enable Web App is off for every company of the user (see pwa.py): no
	// counter is offered, and a worker an earlier visit registered is removed.
	function drop_disabled_worker() {
		const off = (frappe.boot && frappe.boot.counter_pwa_off) || [];
		const on = Object.keys((frappe.boot && frappe.boot.counter_pwa) || {});
		if (!off.length || on.length || !("serviceWorker" in navigator)) return;
		navigator.serviceWorker
			.getRegistrations()
			.then((registrations) =>
				registrations.forEach((registration) => {
					const worker = registration.active || registration.waiting || registration.installing;
					if (worker && off.includes(new URL(worker.scriptURL).pathname)) registration.unregister();
				})
			)
			.catch(() => {});
	}

	$(document).on("app_ready", () => {
		drop_disabled_worker();
		refresh();
		frappe.router && frappe.router.on("change", () => setTimeout(refresh, 50));
	});
	$(document).on("page-change", () => setTimeout(refresh, 50));

	// For support / testing in the browser console.
	window.counter_pwa = { refresh, show: () => show_banner(true), is_touch_device, is_standalone };
})();
