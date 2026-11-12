# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Roles and Role Profiles for Quick Billing (Quick Entry and the Quick Counter page).

Roles
	Quick Entry User      make and submit Quick Entries (bills and stock receipts)
	Quick Entry Manager   also cancel / amend them and edit Quick Entry Settings
	Quick Counter User    only the Quick Counter page (no other screens)
	Quick Counter Manager also item groups, company-wide lists and reports there

Role Profiles (assign one on the User form)
	Quick Entry Operator    Quick Entry User + Sales User + Stock User
	Quick Entry Supervisor  the above + Quick Entry Manager
	Quick Counter Only      Quick Counter User. Picking it on a User also sets the
	                        Quick Counter Only Module Profile (every module but
	                        Quick Entry blocked) and opens the Quick Counter page
	                        after login, so the user sees nothing else.
	Quick Counter Manager   Quick Counter User + Quick Counter Manager: the same
	                        lock-down, plus the Manage tab (bills, customers,
	                        item groups) and everyone's sales in reports.

Sales User / Stock User are what let the operator open the Sales Orders and
Stock Entries Quick Entry creates, and search Customers and Warehouses.

Customers: every role above may create, read and edit Customers -- a Custom
DocPerm on Customer, added once (see make_customer_permissions). Contacts /
Addresses: see allow_customer_contact.

Runs on every migrate. Existing profiles only get missing roles added, so an
admin's extra roles are kept.
"""

import frappe

APP = "quick_billing"

ROLES = {
	"Quick Entry User": "Make and submit Quick Entries (bills and stock receipts).",
	"Quick Entry Manager": "Cancel and amend Quick Entries and edit Quick Entry Settings.",
	"Quick Counter User": "Use only the Quick Counter page.",
	"Quick Counter Manager": "Quick Counter page plus item groups, company lists and reports.",
}

COUNTER_ROLE = "Quick Counter User"
COUNTER_MANAGER_ROLE = "Quick Counter Manager"
COUNTER_PROFILE = "Quick Counter Only"
COUNTER_MANAGER_PROFILE = "Quick Counter Manager"
COUNTER_ROLES = (COUNTER_ROLE, COUNTER_MANAGER_ROLE)
COUNTER_PROFILES = (COUNTER_PROFILE, COUNTER_MANAGER_PROFILE)
COUNTER_PAGE = "quick-counter"

# Roles that limit a user to the counter page ...
RESTRICTED_ROLES = COUNTER_ROLES
# ... the page(s) each opens (the first a user may open is their home) ...
PAGES = {COUNTER_PAGE: COUNTER_ROLES}
# ... and the Role Profiles that apply the desk lock-down, with the Module
# Profile each one sets (it blocks every module but MODULE).
LOCKED_PROFILES = {
	COUNTER_PROFILE: COUNTER_PROFILE,
	COUNTER_MANAGER_PROFILE: COUNTER_PROFILE,
}
MODULE = "Quick Entry"
# Not "Quick Counter": a workspace's route is /app/<its name>, which would
# hide the /app/quick-counter page.
COUNTER_WORKSPACE = "Counter"
# Holding any of these means the user is not limited to the counter.
FULL_ACCESS_ROLES = ("System Manager", "Quick Entry User", "Quick Entry Manager")

OPERATOR = ["Quick Entry User", "Sales User", "Stock User"]
ROLE_PROFILES = {
	"Quick Entry Operator": OPERATOR,
	"Quick Entry Supervisor": [*OPERATOR, "Quick Entry Manager"],
	COUNTER_PROFILE: [COUNTER_ROLE],
	COUNTER_MANAGER_PROFILE: [COUNTER_ROLE, COUNTER_MANAGER_ROLE],
}

# Rights on Customer every role of this app gets (see make_customer_permissions).
CUSTOMER_ROLES = tuple(ROLES)
CUSTOMER_RIGHTS = ("read", "write", "create")
# Bump to apply make_customer_permissions again (e.g. after adding a role).
CUSTOMER_PERMS_VERSION = "1"
CUSTOMER_PERMS_KEY = "quick_billing_customer_perms_version"
LENT_FLAG = "qb_lent_ignore_permissions"


def is_counter_manager(user=None):
	"""Counter manager: item groups, company-wide lists and reports on the counter page."""
	user = user or frappe.session.user
	roles = set(frappe.get_roles(user))
	return COUNTER_MANAGER_ROLE in roles or bool(
		roles.intersection(("System Manager", "Quick Entry Manager"))
	)


def counter_app_permission():
	"""add_to_apps_screen: the Quick Counter "app" is only for counter-profile users."""
	return landing_page() == COUNTER_PAGE


def boot_session(bootinfo):
	from quick_billing.integrations import can_send_bills

	pages = merge_counter_boot(bootinfo)
	bootinfo.quick_counter_manager = 1 if is_counter_manager() else 0
	bootinfo.quick_billing_can_send_bill = 1 if can_send_bills() else 0
	return pages


# ---------------------------------------------------------------------------
# Everything below is the same in every counter app (Quick Billing, Business
# Counter, the WhatsApp Catalog Counter of the WhatsApp app). Each app has its
# own copy so that none of them needs another one installed.
#
# Desk lock-down: users with a locked Role Profile get a Module Profile that
# blocks every module but MODULE, and log in to their counter page. In the
# browser, the counter-lock bundle keeps them on their page(s). Several
# counter apps on one site share that through two boot keys:
#   frappe.boot.counter_pages        pages a counter-only user may open (every
#                                    app adds its own; the first is home)
#   frappe.boot.counter_full_access  set when any app finds a role that gives
#                                    the user the normal desk
# ---------------------------------------------------------------------------


def execute():
	make_roles()
	make_role_profiles()
	make_customer_permissions()
	for name in set(LOCKED_PROFILES.values()):
		make_module_profile(name)
	sync_counter_users()


def after_app_install(app_name=None):
	"""Another app was installed: its modules must be blocked for counter users too."""
	if app_name == APP:
		return
	try:
		for name in set(LOCKED_PROFILES.values()):
			make_module_profile(name)
	except Exception:
		frappe.log_error(title=f"{APP}: could not update the counter Module Profiles")


def make_roles():
	for role, description in ROLES.items():
		if frappe.db.exists("Role", role):
			continue
		doc = frappe.new_doc("Role")
		doc.role_name = role
		doc.desk_access = 1
		if doc.meta.has_field("description"):
			doc.description = description
		doc.insert(ignore_permissions=True)


def make_role_profiles():
	for profile, roles in ROLE_PROFILES.items():
		roles = [r for r in roles if frappe.db.exists("Role", r)]
		if frappe.db.exists("Role Profile", profile):
			doc = frappe.get_doc("Role Profile", profile)
			have = {row.role for row in doc.roles}
			missing = [r for r in roles if r not in have]
			if not missing:
				continue
			for role in missing:
				doc.append("roles", {"role": role})
			_clear_stale_lock(doc)
			doc.save(ignore_permissions=True)
		else:
			doc = frappe.new_doc("Role Profile")
			doc.role_profile = profile
			doc.name = profile
			for role in roles:
				doc.append("roles", {"role": role})
			_clear_stale_lock(doc)
			doc.insert(ignore_permissions=True)


def _clear_stale_lock(doc):
	"""Saving a Role / Module Profile queues "update all users" and locks the
	profile (a lock file) until that job runs. The job is only enqueued when
	the migrate commits: if a migrate failed and the database was restored (a
	failed Frappe Cloud update), the lock file stays behind with no job to
	remove it, and every later migrate fails with DocumentLockedError. During
	migrate nothing else saves these profiles, so a lock found now is stale."""
	try:
		doc.unlock()
	except Exception:
		pass


def make_customer_permissions():
	"""Let every role of this app (one is in each Role Profile) create Customers.

	Adds the rights a role is missing on Customer; rights it already has, and
	other roles' rules, are left alone. Runs once per CUSTOMER_PERMS_VERSION,
	so rights an admin removes afterwards are not added back on migrate.

	Note: the first Custom DocPerm on a doctype makes Frappe use only the
	custom rules for it (Role Permission Manager > Reset to Default undoes this).
	"""
	from frappe.permissions import setup_custom_perms

	if not frappe.db.exists("DocType", "Customer"):
		return
	if frappe.db.get_global(CUSTOMER_PERMS_KEY) == CUSTOMER_PERMS_VERSION:
		return
	setup_custom_perms("Customer")  # copies the standard rules first
	changed = False
	for role in CUSTOMER_ROLES:
		if not frappe.db.exists("Role", role):
			continue
		name = frappe.db.get_value(
			"Custom DocPerm", {"parent": "Customer", "role": role, "permlevel": 0, "if_owner": 0}
		)
		if not name:
			perm = frappe.get_doc(
				{
					"doctype": "Custom DocPerm",
					"parent": "Customer",
					"parenttype": "DocType",
					"parentfield": "permissions",
					"role": role,
					"permlevel": 0,
					**{right: 1 for right in CUSTOMER_RIGHTS},
				}
			)
			perm.insert(ignore_permissions=True)
			changed = True
			continue
		missing = {
			right: 1
			for right, value in zip(
				CUSTOMER_RIGHTS,
				frappe.db.get_value("Custom DocPerm", name, list(CUSTOMER_RIGHTS)),
				strict=True,
			)
			if not value
		}
		if missing:
			frappe.db.set_value("Custom DocPerm", name, missing)
			changed = True
	if changed:
		frappe.clear_cache(doctype="Customer")
	frappe.db.set_global(CUSTOMER_PERMS_KEY, CUSTOMER_PERMS_VERSION)


def _needs_contact_rights():
	"""This app's role holder who can't create the Contact / Address ERPNext makes."""
	user = frappe.session.user
	if user in ("Administrator", "Guest"):
		return False
	if not set(frappe.get_roles(user)) & set(CUSTOMER_ROLES):
		return False
	return not (
		frappe.has_permission("Contact", "create", user=user)
		and frappe.has_permission("Address", "create", user=user)
	)


def allow_customer_contact(doc, method=None):
	"""Customer.before_save: let ERPNext create the primary Contact / Address.

	Customer.on_update (ERPNext) makes them with the Customer's
	ignore_permissions flag. These roles get no rights on Contact / Address.
	before_save runs after Frappe has checked the user's rights on the Customer
	(create / write and higher permlevels), so lending the flag here only
	covers the Contact and Address.
	"""
	if doc.flags.ignore_permissions or not _needs_contact_rights():
		return
	doc.flags.ignore_permissions = True
	doc.flags[LENT_FLAG] = True


def restore_customer_flags(doc, method=None):
	"""Customer.on_update (after ERPNext's): take back the lent flag."""
	if doc.flags.pop(LENT_FLAG, None):
		doc.flags.ignore_permissions = False


def make_module_profile(name):
	"""Module Profile that blocks every module except MODULE (kept current on migrate)."""
	blocked = [m for m in frappe.get_all("Module Def", pluck="name") if m != MODULE]
	if frappe.db.exists("Module Profile", name):
		doc = frappe.get_doc("Module Profile", name)
		have = {row.module for row in doc.block_modules}
		missing = [m for m in blocked if m not in have]
		# The counter's own module must stay open (it moved apps in the past).
		opened = [row for row in doc.block_modules if row.module == MODULE]
		if not missing and not opened:
			return
		for row in opened:
			doc.remove(row)
		for module in missing:
			doc.append("block_modules", {"module": module})
		_clear_stale_lock(doc)
		doc.save(ignore_permissions=True)
	else:
		doc = frappe.new_doc("Module Profile")
		doc.module_profile_name = name
		for module in blocked:
			doc.append("block_modules", {"module": module})
		doc.insert(ignore_permissions=True)


# ---------------------------------------------------------------------------
# Counter-only users
# ---------------------------------------------------------------------------


def has_full_access(user=None):
	"""Holds a role that gives the normal desk (not limited to the counter)."""
	return bool(set(frappe.get_roles(user or frappe.session.user)).intersection(FULL_ACCESS_ROLES))


def is_counter_only(user=None):
	"""True for a user limited to this app's counter page(s)."""
	roles = set(frappe.get_roles(user or frappe.session.user))
	return bool(roles.intersection(RESTRICTED_ROLES)) and not roles.intersection(FULL_ACCESS_ROLES)


def restricted_pages(user=None):
	"""The pages a counter-only user may open, the landing page first ([] = not restricted)."""
	if not is_counter_only(user):
		return []
	roles = set(frappe.get_roles(user or frappe.session.user))
	return [page for page, page_roles in PAGES.items() if roles.intersection(page_roles)]


def landing_page(user=None):
	pages = restricted_pages(user)
	return pages[0] if pages else None


def apply_counter_profile(doc, method=None):
	"""User.before_validate: this app's counter role profiles also lock the desk down."""
	locked = [p for p in user_role_profiles(doc) if p in LOCKED_PROFILES]
	if not locked:
		return
	module_profile = LOCKED_PROFILES[locked[0]]
	if frappe.db.exists("Module Profile", module_profile):
		doc.module_profile = module_profile
	set_counter_landing(doc)


def user_role_profiles(doc):
	"""The User's Role Profiles: one (role_profile_name) or, on newer Frappe,
	several (the role_profiles table)."""
	names = []
	if doc.meta.has_field("role_profile_name") and doc.get("role_profile_name"):
		names.append(doc.role_profile_name)
	if doc.meta.has_field("role_profiles"):
		names += [row.role_profile for row in doc.get("role_profiles") or [] if row.get("role_profile")]
	return list(dict.fromkeys(names))


def locked_profile_users():
	"""Users with any of this app's counter Role Profiles."""
	meta = frappe.get_meta("User")
	users = set()
	if meta.has_field("role_profile_name"):
		users.update(
			frappe.get_all("User", {"role_profile_name": ["in", list(LOCKED_PROFILES)]}, pluck="name")
		)
	if meta.has_field("role_profiles"):
		child = meta.get_field("role_profiles").options
		users.update(
			frappe.get_all(
				child,
				filters={"parenttype": "User", "role_profile": ["in", list(LOCKED_PROFILES)]},
				pluck="parent",
			)
		)
	return sorted(users)


def set_counter_landing(doc):
	"""Log in straight to the user's counter page.

	Frappe sends a desk user to their Default Workspace if set, else to their
	Default App's route. A workspace route can't point at a page, so clear the
	workspace and make this app the default app. Its apps-screen entry for
	the user (see app_permission) routes to /<page>, redirected to /app/<page>.
	"""
	if doc.meta.has_field("default_app"):
		doc.default_app = APP
		if doc.meta.has_field("default_workspace"):
			doc.default_workspace = None
	elif (
		doc.meta.has_field("default_workspace")
		and COUNTER_WORKSPACE
		and frappe.db.exists("Workspace", COUNTER_WORKSPACE)
	):
		doc.default_workspace = COUNTER_WORKSPACE


def app_permission():
	"""add_to_apps_screen: this app's counter "app" is only for its counter users."""
	return landing_page() in PAGES


def sync_counter_users():
	"""Counter-profile users: this app's landing page and Module Profile (runs on migrate).

	A user whose Module Profile is not this app's one yet (the counter moved
	to this app from another) is saved, so the new profile's blocked modules
	are copied to them."""
	has_default_app = frappe.get_meta("User").has_field("default_app")
	for name in locked_profile_users():
		doc = frappe.get_doc("User", name)
		locked = [p for p in user_role_profiles(doc) if p in LOCKED_PROFILES]
		want = LOCKED_PROFILES[locked[0]] if locked else None
		if want and doc.module_profile != want and frappe.db.exists("Module Profile", want):
			# Applied here too, not only by the User hook: right after this app
			# is installed the hooks of the request may not include it yet.
			apply_counter_profile(doc)
			doc.flags.ignore_permissions = True
			doc.save(ignore_permissions=True)
		elif has_default_app:
			frappe.db.set_value(
				"User", name, {"default_app": APP, "default_workspace": None}, update_modified=False
			)
		frappe.clear_document_cache("User", name)
		frappe.clear_cache(user=name)


def merge_counter_boot(bootinfo):
	"""Add this app's pages / full-access flag to the boot keys all counter apps share."""
	pages = restricted_pages()
	have = list(bootinfo.get("counter_pages") or [])
	bootinfo.counter_pages = list(dict.fromkeys(have + pages))
	bootinfo.counter_full_access = 1 if (bootinfo.get("counter_full_access") or has_full_access()) else 0
	return pages
