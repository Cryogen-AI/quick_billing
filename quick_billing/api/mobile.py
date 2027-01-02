# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""API of the Quick Billing Android app: /api/method/quick_billing.api.mobile.<method>

The rules are those of the Quick Counter page, whose functions do the work: same
roles, same User Permissions, same per-company masters. See "Mobile app" in the
README for the list of methods. Add fields freely; a change that breaks installed
apps needs a new API_VERSION.
"""

import frappe
from frappe import _
from frappe.rate_limiter import rate_limit
from frappe.utils import cint, get_fullname

from quick_billing import __version__
from quick_billing.api import auth
from quick_billing.quick_entry import counter_page as page
from quick_billing.quick_entry.doctype.quick_entry import quick_entry as qe

API_VERSION = 1

read = frappe.whitelist(methods=["GET", "POST"])
write = frappe.whitelist(methods=["POST"])


# ---------------------------------------------------------------------------
# Sign in
# ---------------------------------------------------------------------------


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])
def ping():
	"""Is this a Quick Billing site?"""
	out = {"app": "quick_billing", "version": __version__, "api_version": API_VERSION}
	if "billing_hub" in frappe.get_installed_apps():
		# Continue with Google, and sign-up, on the app's first screen.
		from billing_hub import signup

		out.update(signup.info())
	return out


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=30, seconds=10 * 60)
def login(
	usr=None,
	pwd=None,
	device_id=None,
	device_name=None,
	app_version=None,
	otp=None,
	tmp_id=None,
	google_code=None,
	verifier=None,
	can_sign_up=None,
):
	"""A token for this phone. With two-factor on, the first call answers
	{"otp_required": 1, "tmp_id", "prompt"}: call again with `otp` and `tmp_id`.

	After Google, or after making a shop in the app: `google_code` and `verifier`. An app that
	sends `can_sign_up` gets {"signup_required": 1, "ticket", ...} for a user who has no shop
	yet, and shows the steps to make one (billing_hub/signup.py)."""
	signup = None
	if "billing_hub" in frappe.get_installed_apps():
		from billing_hub import signup
	if google_code and signup:
		user = signup.redeem("quick_billing", google_code, verifier)
	else:
		user = auth.check_credentials(usr, pwd)
	if not user:
		verification = frappe.local.response.pop("verification", None) or {}
		return {
			"otp_required": 1,
			"tmp_id": frappe.local.response.pop("tmp_id", None),
			"prompt": verification.get("prompt")
			or _("Enter the code from your {0}.").format(verification.get("method") or _("authenticator app")),
		}
	new = signup.app_login("quick_billing", user, cint(can_sign_up)) if signup else None
	if new:
		return new
	frappe.set_user(user)
	qe._check_access("read")  # no token for someone who can't use the counter
	token = auth.issue_token(user, device_id, device_name, app_version)
	return {"token": token, **_session()}


@write
def logout():
	auth.end_token()
	return {"ok": 1}


@read
def session():
	"""Who is signed in and the companies they can bill for."""
	return _session()


def _session():
	companies = qe.get_counter_companies()
	return {
		"user": frappe.session.user,
		"full_name": get_fullname(),
		"manager": cint(qe._is_manager()),
		"companies": companies["companies"],
		"default_company": companies["default"],
		"api_version": API_VERSION,
	}


@read
def company_setup(company):
	"""Defaults of the company: customer, payment modes, currency, item fields, printing."""
	out = qe.get_defaults(company)
	if out.get("customer"):
		out["customer_name"] = frappe.db.get_value("Customer", out["customer"], "customer_name")
	out["currency_symbol"] = (
		frappe.db.get_value("Currency", out.get("currency"), "symbol") if out.get("currency") else None
	)
	out["company_name"] = frappe.db.get_value("Company", company, "company_name")
	# Billing Hub, when it is there: "the subscription ends on ...".
	for method in frappe.get_hooks("billing_subscription"):
		out["subscription"] = frappe.get_attr(method)(company)
	return out


# ---------------------------------------------------------------------------
# Home and reports
# ---------------------------------------------------------------------------


@read
def dashboard(company, period="today"):
	return page.get_dashboard(company, period)


@read
def sales_summary(company, from_date=None, to_date=None):
	return qe.get_sales_summary(company, from_date, to_date)


# ---------------------------------------------------------------------------
# Bills and stock receipts
# ---------------------------------------------------------------------------


@read
def catalog(company, entry_type=qe.BILLING, txt=None, start=0, page_len=30, item_group=None):
	"""Items to add; a scanned barcode in `txt` answers its one item with exact = 1."""
	return page.get_catalog(company, entry_type, txt, start, page_len, item_group)


@read
def catalog_groups(company, entry_type=qe.BILLING):
	"""[{name, items}]: the Item Groups to filter `catalog` with."""
	return page.get_catalog_groups(company, entry_type)


@read
def item_rate(company, item_code, customer=None, entry_type=qe.BILLING):
	"""Rate and stock of one item, with the customer's own price if there is one."""
	settings = qe.counter_settings(company)
	return qe.get_item_details(item_code, company, entry_type, settings.warehouse, None, customer)


@read
def preview_bill(data):
	"""Taxes and totals of a bill before it is made."""
	return qe.preview_bill(data)


@write
def create_bill(data):
	"""Make and submit a bill. data: request_id, company, customer, mode_of_payment,
	whatsapp_number, send_on_whatsapp, remarks, items [{item_code, qty, rate, uom}]"""
	return _create(data, qe.BILLING)


@write
def create_receipt(data):
	"""Receive stock. data: request_id, company, supplier, supplier_invoice_no,
	posting_date, remarks, items [{item_code, qty, rate, uom}]"""
	return _create(data, qe.STOCK_RECEIPT)


def _create(data, entry_type):
	"""Make the entry once per request_id: when the answer is lost on the way, the
	app sends the same request again and gets the entry already made."""
	data = _with_request_id(data)
	if not data.client_request_id:
		frappe.throw(_("request_id is missing."))
	if not data.get("items"):
		frappe.throw(_("Add at least one item."))
	data.entry_type = entry_type
	return qe.make_entry(data)


def _with_request_id(data):
	data = frappe._dict(frappe.parse_json(data))
	data.client_request_id = data.pop("request_id", None)
	return data


@read
def entries(company, entry_type=None, txt=None, from_date=None, to_date=None, start=0, page_len=30):
	"""Bills and receipts, newest first: a cashier's own, everyone's for a manager."""
	return qe.entry_rows(company, from_date, to_date, txt, entry_type, start, page_len)


@read
def entry(name):
	return qe.get_bill(name)


@write
def update_receipt(name, data):
	"""data: as create_receipt; request_id is optional here (apps before 1.1 send none)."""
	return qe.amend_entry(name, _with_request_id(data))


@write
def cancel_receipt(name):
	return qe.cancel_entry(name)


@read
def entry_pdf(name):
	"""The PDF file itself (not JSON)."""
	return qe.download_bill_pdf(name)


@read
def entry_print(name):
	"""{"html"} for Android's print window; {"text"} for the RawBT receipt app (bills only)."""
	return {
		"html": qe.get_print_html(name)["html"],
		"text": qe.get_receipt_text(name).get("text"),
	}


# ---------------------------------------------------------------------------
# Items and stock
# ---------------------------------------------------------------------------


@read
def stock(company, txt=None, in_stock_only=0, start=0, page_len=30):
	return qe.get_stock_list(company, txt, in_stock_only, start, page_len)


@read
def item(company, item_code):
	return qe.get_item(company, item_code)


@write
def create_item(data):
	return qe.create_item(data)


@write
def update_item(data):
	return qe.update_item(data)


# ---------------------------------------------------------------------------
# Pick lists
# ---------------------------------------------------------------------------

LOOKUPS = {
	"customer": ("Customer", qe.search_customers),
	"supplier": ("Supplier", qe.search_suppliers),
	"item_group": ("Item Group", qe.search_item_groups),
	"uom": ("UOM", qe.search_uoms),
	"item_tax_template": ("Item Tax Template", qe.search_item_tax_templates),
	"hsn": ("GST HSN Code", qe.search_hsn_codes),
}


@read
def lookup(kind, company, txt=None, start=0, page_len=30):
	"""[{value, label}] of a pick list: customer, supplier, item_group, uom,
	item_tax_template or hsn."""
	if kind not in LOOKUPS:
		frappe.throw(_("Unknown list {0}.").format(frappe.bold(frappe.utils.escape_html(str(kind)))))
	doctype, search = LOOKUPS[kind]
	rows = search(doctype, txt, "name", cint(start), min(cint(page_len) or 30, 100), {"company": company})
	return [{"value": r[0], "label": (r[1] if len(r) > 1 else None) or r[0]} for r in rows]


@read
def customer(company, customer):
	return {"customer": customer, **qe.get_customer_details(customer, company)}


@write
def create_customer(data):
	return qe.create_customer(data)
