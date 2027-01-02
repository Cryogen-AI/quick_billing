# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

from unittest.mock import patch

import frappe
from frappe.website.serve import get_response_content

try:
	from frappe.tests import IntegrationTestCase
except ImportError:  # v15
	from frappe.tests.utils import FrappeTestCase as IntegrationTestCase

from quick_billing.www import quick_billing as site


class TestWebsite(IntegrationTestCase):
	def tearDown(self):
		frappe.set_user("Administrator")

	def test_visitor_sees_the_page_and_goes_through_login(self):
		frappe.set_user("Guest")
		html = get_response_content("quick-billing")
		self.assertIn("Two Billing Solutions.", html)
		self.assertIn("/login?redirect-to=%2Fquick-counter", html)

	def test_signed_in_user_goes_straight_to_the_counter(self):
		self.assertEqual(site.app_link("/quick-counter"), "/quick-counter")

	def test_calculator_button(self):
		with patch.object(site.frappe, "get_installed_apps", return_value=["frappe", "quick_billing"]):
			context = site.get_context(frappe._dict())
		self.assertTrue(context.calculator_url.startswith("https://wa.me/"))
		apps = [*frappe.get_installed_apps(), "calculator_billing"]
		with (
			patch.object(site.frappe, "get_installed_apps", return_value=apps),
			patch.object(site.frappe, "get_hooks", return_value=[{"route": "/calculator"}]),
		):
			self.assertEqual(site.get_context(frappe._dict()).calculator_url, "/calculator")
