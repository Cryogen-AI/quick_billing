# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Sign-in of the mobile app.

Each phone gets its own token at login (doctype Quick Billing Device). Only the
token's SHA-256 is stored. The app sends it in the X-Quick-Billing-Token header;
`authenticate` (hooks.py: auth_hooks) then runs the request as the device's user.

A token opens nothing but quick_billing.api.mobile. It stops working when the
device is disabled or deleted, the user is disabled or changes password, or the
app was not used for IDLE_DAYS.
"""

import hashlib
import secrets

import frappe
from frappe import _
from frappe.auth import validate_ip_address
from frappe.twofactor import ExpiredLoginException, authenticate_for_2factor, confirm_otp_token, should_run_2fa
from frappe.utils import cint, get_datetime, now_datetime, time_diff_in_seconds

DEVICE = "Quick Billing Device"
HEADER = "X-Quick-Billing-Token"
API = "quick_billing.api.mobile."
PATHS = (f"/api/method/{API}", f"/api/v1/method/{API}", f"/api/v2/method/{API}")
OPEN_METHODS = ("ping", "login")
IDLE_DAYS = 60
TOUCH_SECONDS = 15 * 60


def _hash(value):
	return hashlib.sha256(value.encode()).hexdigest()


def _password_mark(user, token_hash):
	"""Changes when the user's password does, without revealing anything about it."""
	password = frappe.db.sql(
		"""select password from `__Auth`
		where doctype = 'User' and name = %s and fieldname = 'password' and encrypted = 0""",
		user,
	)
	return _hash(f"{token_hash}:{password[0][0] if password else ''}")


def _refuse(message=None):
	frappe.local.response["message"] = message or _("Please sign in again.")
	raise frappe.AuthenticationError


def authenticate():
	"""auth_hooks: the user of the token, for the mobile API only."""
	request = getattr(frappe.local, "request", None)
	path = request.path if request else ""
	prefix = next((p for p in PATHS if path.startswith(p)), None)
	if not prefix or path[len(prefix) :].strip("/") in OPEN_METHODS:
		return
	token = frappe.get_request_header(HEADER)
	if not token:
		return  # a signed-in browser or an API key: Frappe's own rules apply

	token_hash = _hash(token)
	device = frappe.db.get_value(
		DEVICE, {"token_hash": token_hash, "enabled": 1}, ["name", "user", "last_used", "password_mark"], as_dict=True
	)
	if not device or not cint(frappe.db.get_value("User", device.user, "enabled")):
		_refuse()
	idle = time_diff_in_seconds(now_datetime(), get_datetime(device.last_used)) if device.last_used else 0
	if idle > IDLE_DAYS * 86400 or device.password_mark != _password_mark(device.user, token_hash):
		_refuse()

	form_dict = frappe.local.form_dict
	frappe.set_user(device.user)
	frappe.local.form_dict = form_dict
	validate_ip_address(device.user)
	frappe.local.quick_billing_device = device.name
	if not device.last_used or idle > TOUCH_SECONDS:
		frappe.db.set_value(
			DEVICE,
			device.name,
			{"last_used": now_datetime(), "last_ip": frappe.local.request_ip},
			update_modified=False,
		)
		frappe.db.commit()


def check_credentials(usr, pwd):
	"""The user of a name and password, by Frappe's own rules (attempt limits,
	login hours, IP restrictions, two-factor). None while a code is still needed:
	`verification` and `tmp_id` are then in the response."""
	if frappe.get_system_settings("disable_user_pass_login"):
		_refuse(_("Login with username and password is not allowed."))
	manager = frappe.local.login_manager
	manager.authenticate(usr, pwd)
	user = manager.user
	validate_ip_address(user)
	manager.validate_hour()
	if manager.force_user_to_reset_password():
		_refuse(_("Your password has expired. Change it on the website, then sign in here."))
	if should_run_2fa(user):
		authenticate_for_2factor(user)
		try:
			confirmed = confirm_otp_token(manager)
		except ExpiredLoginException:
			_refuse(_("The code has expired. Press Login to get a new one."))
		if not confirmed:
			return None
	return user


def issue_token(user, device_id=None, device_name=None, app_version=None):
	"""A new token for the phone; an earlier one of the same user and phone ends."""
	device_id = (device_id or "")[:140]
	if device_id:
		frappe.db.delete(DEVICE, {"user": user, "device_id": device_id})
	token = secrets.token_urlsafe(32)
	token_hash = _hash(token)
	frappe.get_doc(
		{
			"doctype": DEVICE,
			"user": user,
			"device_id": device_id,
			"device_name": (device_name or _("Phone"))[:140],
			"app_version": (app_version or "")[:140],
			"enabled": 1,
			"last_used": now_datetime(),
			"last_ip": frappe.local.request_ip,
			"token_hash": token_hash,
			"password_mark": _password_mark(user, token_hash),
		}
	).insert(ignore_permissions=True)
	return token


def end_token():
	"""Sign out the phone that made this request."""
	name = getattr(frappe.local, "quick_billing_device", None)
	if name:
		frappe.db.delete(DEVICE, {"name": name})


def on_user_trash(doc, method=None):
	frappe.db.delete(DEVICE, {"user": doc.name})
