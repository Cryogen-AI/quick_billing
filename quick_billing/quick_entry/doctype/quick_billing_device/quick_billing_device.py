# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

from frappe.model.document import Document


class QuickBillingDevice(Document):
	"""A phone signed in to the Quick Billing mobile app (see quick_billing/api/auth.py)."""
