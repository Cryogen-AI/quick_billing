# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Tests of the mobile app's API: tokens, and one entry per request.

	bench --site <site> run-tests --module quick_billing.api.test_mobile
"""

import uuid
from unittest.mock import patch

import frappe
from frappe.utils import add_days, now_datetime
from frappe.utils.password import update_password

from quick_billing.api import auth, mobile
from quick_billing.quick_entry.test_fixtures import make_fixtures, test_company

try:
	from frappe.tests import IntegrationTestCase as TestCase
except ImportError:  # Frappe v15
	from frappe.tests.utils import FrappeTestCase as TestCase

CASHIER = "qb-mobile-cashier@example.com"
OTHER = "qb-mobile-other@example.com"
PATH = "/api/method/quick_billing.api.mobile."


def make_user(email, *roles):
	if not frappe.db.exists("User", email):
		user = frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": email.split("@")[0], "send_welcome_email": 0}
		)
		user.append_roles(*roles)
		user.insert(ignore_permissions=True)


class TestMobileAPI(TestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		frappe.set_user("Administrator")
		cls.company = test_company()
		make_fixtures(cls.company)
		make_user(CASHIER, "Quick Counter User")
		make_user(OTHER, "Quick Counter User")

	def setUp(self):
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")

	def _call_with(self, token, path=PATH + "session"):
		"""The user a request with this token runs as."""
		frappe.set_user("Guest")
		request = frappe._dict(path=path)
		with (
			patch.object(frappe.local, "request", request, create=True),
			patch("frappe.get_request_header", lambda key, default=None: token if key == auth.HEADER else default),
			patch("quick_billing.api.auth.validate_ip_address"),
			patch("frappe.db.commit"),
		):
			auth.authenticate()
		user = frappe.session.user
		frappe.set_user("Administrator")
		return user

	def test_token_signs_in_only_the_mobile_api(self):
		token = auth.issue_token(CASHIER, "phone-1", "Test Phone")
		self.assertEqual(self._call_with(token), CASHIER)
		self.assertEqual(self._call_with(token, "/api/method/frappe.client.get_list"), "Guest")
		self.assertEqual(self._call_with(token, "/api/resource/User"), "Guest")
		self.assertFalse(frappe.db.exists(auth.DEVICE, {"token_hash": token}))

	def test_token_ends(self):
		first = auth.issue_token(CASHIER, "phone-2")
		second = auth.issue_token(CASHIER, "phone-2")
		self.assertRaises(frappe.AuthenticationError, self._call_with, first)
		self.assertEqual(self._call_with(second), CASHIER)

		name = frappe.db.get_value(auth.DEVICE, {"user": CASHIER, "device_id": "phone-2"})
		frappe.db.set_value(auth.DEVICE, name, "enabled", 0)
		self.assertRaises(frappe.AuthenticationError, self._call_with, second)
		frappe.db.set_value(
			auth.DEVICE, name, {"enabled": 1, "last_used": add_days(now_datetime(), -auth.IDLE_DAYS - 1)}
		)
		self.assertRaises(frappe.AuthenticationError, self._call_with, second)

	def test_password_change_and_disabled_user_end_the_token(self):
		token = auth.issue_token(CASHIER, "phone-3")
		update_password(CASHIER, frappe.generate_hash(length=16))
		self.assertRaises(frappe.AuthenticationError, self._call_with, token)
		token = auth.issue_token(CASHIER, "phone-3")
		frappe.db.set_value("User", CASHIER, "enabled", 0)
		self.assertRaises(frappe.AuthenticationError, self._call_with, token)
		frappe.db.set_value("User", CASHIER, "enabled", 1)

	def _receipt(self, request_id):
		return mobile.create_receipt(
			{
				"request_id": request_id,
				"company": self.company,
				"items": [{"item_code": "BC-CULTURE", "qty": 2, "rate": 200}],
			}
		)

	def test_one_entry_per_request(self):
		frappe.set_user(CASHIER)
		request_id = str(uuid.uuid4())
		first = self._receipt(request_id)
		again = self._receipt(request_id)
		self.assertEqual(first["name"], again["name"])
		self.assertEqual(again["already_made"], 1)
		self.assertNotEqual(first["name"], self._receipt(str(uuid.uuid4()))["name"])
		self.assertRaises(frappe.ValidationError, self._receipt, "short")
		frappe.set_user(OTHER)
		self.assertRaises(frappe.PermissionError, self._receipt, request_id)

	def test_a_cashier_sees_own_entries(self):
		frappe.set_user(OTHER)
		theirs = self._receipt(str(uuid.uuid4()))["name"]
		frappe.set_user(CASHIER)
		mine = self._receipt(str(uuid.uuid4()))["name"]
		names = [r.name for r in mobile.entries(self.company, page_len=100)["rows"]]
		self.assertIn(mine, names)
		self.assertNotIn(theirs, names)
		self.assertRaises(frappe.PermissionError, mobile.entry, theirs)

	def test_no_access_without_a_counter_role(self):
		make_user("qb-mobile-none@example.com", "Employee")
		frappe.set_user("qb-mobile-none@example.com")
		self.assertRaises(frappe.PermissionError, mobile.session)
		self.assertRaises(frappe.PermissionError, mobile.entries, self.company)
