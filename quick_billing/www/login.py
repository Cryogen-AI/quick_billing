# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""The Cryogen.AI login page.

Same route (/login) and same behaviour as Frappe's: the context comes from
frappe.www.login and login.html runs Frappe's own login.js. Only the look is ours.
"""

from frappe import _
from frappe.www.login import get_context as get_frappe_context

no_cache = True


def get_context(context):
	# Redirects users who are already logged in, like the standard page.
	context = get_frappe_context(context) or context
	context["title"] = _("Login")
	# "Email / Username" -> "Email or Username" (follows System Settings > Login).
	context["login_label"] = (context.get("login_label") or _("Email")).replace(" / ", f" {_('or')} ")
	return context
