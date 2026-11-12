# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Optional extensions other apps can plug into, through hooks.py.

Quick Billing depends on no other app. An app that can deliver a bill (the
WhatsApp app, an SMS or e-mail app ...) registers a function in its own
hooks.py:

	quick_billing_bill_senders = ["my_app.module.send_quick_entry_bill"]

The function gets the name of a submitted Quick Entry (Billing) and sends its
Sales Order to the customer. It runs in a background job, as Administrator,
and should record the outcome on the entry itself, e.g.
``frappe.db.set_value("Quick Entry", name, "whatsapp_status", "Sent to ...")``.

With no sender installed the "Send Bill" option is hidden and refused.
"""

import frappe

BILL_SENDER_HOOK = "quick_billing_bill_senders"


def bill_senders():
	return frappe.get_hooks(BILL_SENDER_HOOK) or []


def can_send_bills():
	return bool(bill_senders())
