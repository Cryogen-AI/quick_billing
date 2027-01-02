# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""The Cryogen.AI billing website: /quick-billing (public, no login needed).

The text that changes most often is here; the page itself is quick-billing.html and its
styles are templates/includes/qb_site.css.
"""

from urllib.parse import quote

import frappe
from frappe import _

no_cache = True

PHONE = "+91 86066 04383"
EMAIL = "info@symbiotebiolabs.com"

# (icon, figure, label): keep these true for your own business.
STATS = [
	("store", "10+", "Business Types"),
	("users", "500+", "Active Users"),
	("bolt", "99.9%", "Uptime"),
	("shield", "Secure & Reliable", "Built on Frappe / ERPNext"),
]

COUNTER_ROUTE = "/quick-counter"


def get_context(context):
	context.title = _("Cryogen.AI Billing")
	context.stats = STATS
	context.phone = PHONE
	context.phone_link = "tel:" + PHONE.replace(" ", "")
	context.email = EMAIL
	context.whatsapp = {
		"price": whatsapp_link("Hello, please send me the price of Cryogen.AI billing."),
		"calculator": whatsapp_link("Hello, I want to try Calculator Billing."),
		"quick": whatsapp_link("Hello, I want to know more about Quick Billing."),
		"contact": whatsapp_link("Hello, I want to know more about Cryogen.AI billing."),
	}
	from quick_billing.www.login import signup_is_on

	context.start_url = "/start" if signup_is_on() else "#start"
	context.quick_url = app_link(COUNTER_ROUTE)
	calculator = calculator_route()
	context.calculator_url = app_link(calculator) if calculator else context.whatsapp["calculator"]
	context.calculator_here = bool(calculator)
	return context


def whatsapp_link(text):
	return f"https://wa.me/{''.join(c for c in PHONE if c.isdigit())}?text={quote(text)}"


def app_link(route):
	"""Straight to the app when signed in, else through the login page."""
	if frappe.session.user != "Guest":
		return route
	return f"/login?redirect-to={quote(route, safe='')}"


def calculator_route():
	"""The Calculator Billing app's own page, when that app is on this site."""
	if "calculator_billing" not in frappe.get_installed_apps():
		return None
	for app in frappe.get_hooks("add_to_apps_screen", app_name="calculator_billing") or []:
		if app.get("route"):
			return app["route"]
	return None
