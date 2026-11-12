# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""User Permissions for the counter pages.

The counter reads Items, Customers, Item Groups ... as the system (a Quick
Counter User has no desk rights on them), so Frappe's own User Permission
filter never runs there. These helpers apply the same rules by hand, the way
the desk list / link search does:

- a record's own name must be one of the allowed values of its doctype, and
- every Link field that points to a doctype the user is restricted on must
  hold an allowed value -- or be empty, unless "Apply Strict User
  Permissions" is on in System Settings.

So a User Permission on Company limits the counter's companies and every
record with a Company link (Quick Entry, Sales Order, and Item / Customer /
Item Group when the site added a Company field to them); one on Item Group,
Customer, Warehouse, Brand ... limits those the same way.
"""

import frappe
from frappe import _
from frappe.utils import cint

# The documents the counter makes: a permission "Applicable For" one of
# these applies on the counter too.
COUNTER_DOCTYPES = ("Quick Entry", "Sales Order", "Stock Entry")


def _user_permissions(user=None):
	from frappe.core.doctype.user_permission.user_permission import get_user_permissions

	return get_user_permissions(user or frappe.session.user) or {}


def _strict():
	return cint(frappe.get_system_settings("apply_strict_user_permissions"))


def allowed_values(allow, applicable_for=None, user=None):
	"""Values of `allow` the user may use (None = no restriction).

	applicable_for: a doctype or a tuple of doctypes; a permission limited
	to other doctypes ("Applicable For") doesn't count.
	"""
	rows = _user_permissions(user).get(allow)
	if not rows:
		return None
	if isinstance(applicable_for, str):
		applicable_for = (applicable_for,)
	docs = {
		r.get("doc")
		for r in rows
		if not r.get("applicable_for") or r.get("applicable_for") in (applicable_for or ())
	}
	return docs or None


def conditions(doctype, alias=None, user=None):
	"""SQL ` and (...)` keeping only the rows of `doctype` the user may see ('' = all)."""
	perms = _user_permissions(user)
	if not perms:
		return ""
	table = alias or f"`tab{doctype}`"
	links = [
		(df.fieldname, df.options)
		for df in frappe.get_meta(doctype).get_link_fields()
		if not df.get("ignore_user_permissions")
	]
	links.append(("name", doctype))
	strict = _strict()

	out = []
	for fieldname, target in links:
		if target not in perms:
			continue
		# The record itself: permissions meant for the counter's documents
		# count (e.g. Company "Applicable For" Sales Order). A link field:
		# permissions meant for this doctype.
		applies_to = (doctype, *COUNTER_DOCTYPES) if fieldname == "name" else (doctype,)
		docs = allowed_values(target, applies_to, user)
		if not docs:
			continue
		column = f"{table}.`{fieldname}`"
		values = ", ".join(frappe.db.escape(d, percent=False) for d in sorted(docs))
		condition = f"{column} in ({values})"
		if fieldname != "name" and not strict:
			condition = f"(coalesce({column}, '') = '' or {condition})"
		out.append(condition)
	return "".join(f" and {c}" for c in out)


def permitted(doctype, names, user=None):
	"""The subset of `names` (records of `doctype`) the user may use."""
	names = {n for n in (names or ()) if n}
	if not names:
		return set()
	cond = conditions(doctype, user=user)
	if not cond:
		return names
	placeholders = ", ".join(["%s"] * len(names))
	return set(
		frappe.db.sql_list(
			f"select name from `tab{doctype}` where name in ({placeholders}) {cond}",
			tuple(names),
		)
	)


def check(doctype, name, user=None):
	"""Throw when the user's User Permissions don't allow `name`."""
	if name and name not in permitted(doctype, [name], user):
		frappe.throw(
			_("You are not permitted to use {0} {1}.").format(_(doctype), frappe.bold(name)),
			frappe.PermissionError,
		)


def clear_cache(user=None):
	"""Forget the cached permissions, e.g. after a new child Item Group (descendants count)."""
	frappe.cache.hdel("user_permissions", user or frappe.session.user)
