# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Install the counter as an app on phones and tablets (Progressive Web App).

- The manifest (public/pwa/manifest.json) names the app, its icons and the
  page it opens: /app/quick-counter.
- A small service worker, served at /qb-sw.js (a worker under /assets/
  could only control /assets/) and registered for the app's own scope
  /app/quick-counter only, makes the app
  installable and shows an offline page when the network is gone. It only
  handles page loads; every other request goes to the server untouched, and
  nothing is cached.
- The qb_counter_pwa.bundle.js bundle shows "Install" on the counter page on phones and
  tablets (Android: the browser's install dialog; iPhone / iPad: how to use
  Add to Home Screen).

Every counter app ships this same code with its own names, so none needs
another one. They share frappe.boot.counter_pwa: {page: app details}.
"""

import json

import frappe
from frappe.utils import cint
from werkzeug.wrappers import Response

APP = "quick_billing"
SETTINGS = "Quick Entry Settings"
SW_PATH = "qb-sw.js"
MANIFEST_PATH = "qb-manifest.json"  # Frappe 16 only, see desk_manifest
PWA = {
	"quick-counter": {
		"title": "Quick Counter",
		"manifest": "/assets/quick_billing/pwa/manifest.json",
		"sw": "/qb-sw.js",
		"icon": "/assets/quick_billing/images/pwa/apple-touch-icon.png",
		"theme_color": "#0a5cff",
		# Own scope: several counter apps install side by side on one device.
		"scope": "/app/quick-counter",
	},
}

SERVICE_WORKER = """// Quick Counter: installable app + offline page. Nothing is cached.
const OFFLINE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline</title><style>
body{font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;
justify-content:center;min-height:100vh;margin:0;background:#f4f5f6;color:#1f2937;text-align:center}
.box{padding:24px} button{margin-top:16px;padding:10px 22px;font-size:16px;border:0;
border-radius:8px;background:#0a5cff;color:#fff}</style></head><body><div class="box">
<h2>You are offline</h2><p>Check the internet connection and try again.</p>
<button onclick="location.reload()">Try again</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
	if (event.request.mode !== "navigate") return;
	event.respondWith(
		fetch(event.request).catch(
			() => new Response(OFFLINE, { headers: { "Content-Type": "text/html; charset=utf-8" } })
		)
	);
});
"""


class ServiceWorkerPage:
	"""page_renderer hook: serves the service worker (and the Frappe 16 manifest) at /qb-sw.js."""

	def __init__(self, path=None, http_status_code=None):
		self.path = (path or "").strip("/ ")

	def can_render(self):
		return self.path in (SW_PATH, MANIFEST_PATH)

	def render(self):
		if self.path == MANIFEST_PATH:
			return Response(
				json.dumps(desk_manifest()),
				status=200,
				mimetype="application/manifest+json",
				headers={"Cache-Control": "no-cache, max-age=0"},
			)
		return Response(
			SERVICE_WORKER,
			status=200,
			mimetype="application/javascript",
			headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache, max-age=0"},
		)


def web_app_enabled(user=None):
	"""Enable Web App is ticked in the Quick Entry Settings of a company the user works for.

	The companies are the user's Company User Permissions, or every company
	set up for the counter when the user has none. Several companies on one
	site can so decide for their own users."""
	from frappe.core.doctype.user_permission.user_permission import get_user_permissions

	if not frappe.db.has_column(SETTINGS, "enable_web_app"):  # before the migrate that adds it
		return False
	rows = frappe.get_all(SETTINGS, fields=["name", "enable_web_app"])
	perms = (get_user_permissions(user or frappe.session.user) or {}).get("Company")
	if perms:
		allowed = {p.get("doc") for p in perms}
		rows = [r for r in rows if r.name in allowed]
	return any(cint(r.enable_web_app) for r in rows)


def desk_prefix():
	"""Desk pages are at /app/<page>; from Frappe 16 at /desk/<page>."""
	return "/app" if cint(frappe.__version__.split(".")[0]) < 16 else "/desk"


def desk_manifest():
	"""The manifest with this Frappe's own page address: Chrome installs a page only
	when its address is inside the manifest's scope."""
	with open(frappe.get_app_path(APP, "public", "pwa", "manifest.json")) as f:
		manifest = json.load(f)
	for key in ("start_url", "scope"):
		manifest[key] = manifest[key].replace("/app/", f"{desk_prefix()}/", 1)
	return manifest


def extend_bootinfo(bootinfo):
	"""The counter page(s) this app can install as an app, for this user.

	An extend_bootinfo hook, not boot_session: Frappe keeps the answer of
	boot_session for each user until the cache is cleared. A company set up (or
	Enable Web App ticked) after the user's first login then never reached their
	phone, and Chrome said "This app cannot be installed".

	Disabled for all the user's companies: the page is listed under
	counter_pwa_off instead, so the browser drops this app's service worker."""
	if frappe.session.user == "Guest":
		return
	worker = f"/{SW_PATH}"
	# Start from what the other counter apps said; a kept answer may hold our old one.
	pwa = {page: info for page, info in (bootinfo.get("counter_pwa") or {}).items() if page not in PWA}
	off = [path for path in bootinfo.get("counter_pwa_off") or [] if path != worker]
	if web_app_enabled():
		for page, info in PWA.items():
			info = dict(info)
			if desk_prefix() != "/app":
				info["scope"] = f"{desk_prefix()}/{page}"
				info["manifest"] = f"/{MANIFEST_PATH}"
			pwa[page] = info
	else:
		off.append(worker)
	bootinfo["counter_pwa"] = pwa
	bootinfo["counter_pwa_off"] = off
