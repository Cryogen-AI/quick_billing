# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Phone numbers for the counter's customers (the Customer > WhatsApp Number field).

Stored as E.164 digits: country code + number, 7-15 digits, no "+". The same
format the WhatsApp app uses, so a number typed at the counter matches the
customer's chats when that app is installed too -- but nothing here needs it.
"""

import re

import frappe
from frappe import _

E164 = re.compile(r"^\d{7,15}$")

# Characters the Phone field control (and humans) commonly add. Stripped
# before validation so "+91-98765 43210" and "919876543210" are the same.
_PHONE_NOISE = re.compile(r"[+\-\s().]")


def normalize_phone(number):
	"""Strip formatting noise and return the bare digit string."""
	return _PHONE_NOISE.sub("", str(number or "").strip())


def validate_phone(number):
	"""The normalized number; throws when it isn't country code + number."""
	digits = normalize_phone(number)
	if not E164.match(digits):
		frappe.throw(
			_(
				"WhatsApp Number {0} is invalid. Use the country code followed by the "
				"number, digits only, e.g. 919876543210."
			).format(frappe.bold(number))
		)
	return digits
