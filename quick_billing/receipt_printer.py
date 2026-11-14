# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""Receipt-printer text for printing without the print window.

Print Method (counter settings):
	Print Screen     the browser's print window
	Direct (PC)      the same HTML print; Chrome / Edge started with
	                 --kiosk-printing sends it to the default printer, no window
	RawBT (Android)  this module's plain text (with a few ESC/POS commands:
	                 bold, double size, centre, cut) goes to the RawBT app,
	                 which prints it on its Bluetooth / USB receipt printer at
	                 once -- no window, no PDF
	Auto             RawBT on Android, Direct elsewhere

The same file ships with every counter app, so keep the copies in step.
"""

import re
import textwrap

import frappe
from frappe import _
from frappe.utils import cint, flt

PRINT_METHODS = ("Print Screen", "Auto", "Direct (PC)", "RawBT (Android)")
RECEIPT_COLUMNS = {"80 mm": 48, "58 mm": 32}

ESC = "\x1b"
GS = "\x1d"
INIT = ESC + "@"
CENTER, LEFT = ESC + "a\x01", ESC + "a\x00"
BOLD, BOLD_OFF = ESC + "E\x01", ESC + "E\x00"
BIG, BIG_OFF = GS + "!\x11", GS + "!\x00"
CUT = GS + "V\x41\x03"  # feed a little, then cut
_COMMANDS = re.compile(r"\x1b@|\x1b[aE].|\x1d!.|\x1dV..", re.S)


def columns(settings):
	"""Characters per line for the counter's receipt paper."""
	return RECEIPT_COLUMNS.get((settings.get("receipt_width") if settings else None) or "80 mm", 48)


def print_defaults(settings):
	"""What the counter page needs to know to print."""
	method = (settings.get("print_method") if settings else None) or "Auto"
	return {
		"print_method": method if method in PRINT_METHODS else "Auto",
		"receipt_width": (settings.get("receipt_width") if settings else None) or "80 mm",
	}


def visible(text):
	"""The text as printed, without the printer commands (tests, previews)."""
	return _COMMANDS.sub("", text)


# ---------------------------------------------------------------------------
# Layout helpers
# ---------------------------------------------------------------------------


def money(value):
	"""1,234.50 -- no currency symbol (receipt printers have no rupee sign)."""
	return frappe.utils.fmt_money(flt(value), precision=2)


def qty_text(value):
	return ("%.3f" % flt(value)).rstrip("0").rstrip(".")


def wrap(text, width):
	return textwrap.wrap(str(text or ""), width) or [""]


def two_cols(left, right, width):
	"""left ......... right on one line; a long left wraps above the right."""
	right = str(right or "")
	lines = wrap(left, width)
	if len(lines[-1]) + 1 + len(right) <= width:
		lines[-1] = lines[-1] + " " * (width - len(lines[-1]) - len(right)) + right
	else:
		lines.append(right.rjust(width))
	return lines


def finish(out):
	"""Join the lines; a line of printer commands only goes in front of the next
	line (it would print as an empty line), and the paper is cut."""
	lines, pending = [], ""
	for line in out:
		if line and not _COMMANDS.sub("", line):
			pending += line
			continue
		lines.append(pending + line)
		pending = ""
	if pending:
		lines.append(pending)
	return "\n".join(lines) + CUT


def header(doc, width, title):
	"""Company name, address, phone, GSTIN, then the title -- like the counter's print formats."""
	company = (
		frappe.db.get_value("Company", doc.company, ["company_name", "phone_no", "tax_id"], as_dict=True)
		or frappe._dict()
	)
	gstin = doc.get("company_gstin") or company.get("tax_id")
	out = [INIT, CENTER, BOLD]
	out += wrap(company.get("company_name") or doc.company, width)
	out.append(BOLD_OFF)
	address = doc.get("company_address_display")
	if address:
		address = re.sub(r"<br\s*/?>", "\n", address)
		for part in frappe.utils.strip_html(address).splitlines():
			if part.strip():
				out += wrap(part.strip(), width)
	if company.get("phone_no"):
		out.append(f"{_('Ph')}: {company.phone_no}")
	if gstin:
		out.append(f"{_('GSTIN')}: {gstin}")
	out += ["-" * width, BOLD + title + BOLD_OFF, LEFT]
	return out


def big_total(label, amount, width):
	# Double size: half as many characters fit on a line.
	return [BOLD + BIG, *two_cols(label, money(amount), width // 2), BIG_OFF + BOLD_OFF]


def footer(width):
	return ["-" * width, CENTER + _("Thank you! Visit again.") + LEFT, "", "", ""]


# ---------------------------------------------------------------------------
# Receipts
# ---------------------------------------------------------------------------


def sales_receipt(doc, width=48, bill_no=True, customer=True, payment_mode=None):
	"""A Sales Order / Sales Invoice as a till receipt."""
	when = frappe.utils.format_datetime(doc.creation, "dd-MM-yyyy HH:mm")
	title = _("RETURN") if cint(doc.get("is_return")) else _("BILL")
	out = header(doc, width, title)
	if bill_no:
		out += two_cols(f"{_('Bill No')}: {doc.name}", when, width)
	else:
		out.append(CENTER + when + LEFT)
	if customer and (doc.get("customer_name") or doc.get("customer")):
		out += wrap(f"{_('Customer')}: {doc.get('customer_name') or doc.customer}", width)
	if doc.get("billing_address_gstin"):
		out += wrap(f"{_('Customer GSTIN')}: {doc.billing_address_gstin}", width)
	out.append("-" * width)

	for row in doc.items:
		name = frappe.utils.strip_html(row.get("description") if not row.get("item_name") else row.item_name)
		if row.get("gst_hsn_code"):
			name += f" ({_('HSN')} {row.gst_hsn_code})"
		calc = row.get("calc_expression")
		if calc is not None:  # calculator bills: description, then the calculation
			name = frappe.utils.strip_html(row.get("description") or row.get("item_name") or "")
			out += two_cols(f"{row.idx}. {name}", money(row.amount), width)
			if flt(row.qty) != 1:
				out.append(f"   {qty_text(row.qty)} x {money(row.rate)}")
			elif calc and re.search(r"[-+*/]", calc):
				out.append("   " + calc.replace("*", " x ").replace("/", " / "))
			continue
		out += wrap(f"{row.idx}. {name}", width)
		uom = f" {row.uom}" if row.get("uom") else ""
		out += two_cols(f"   {qty_text(row.qty)}{uom} x {money(row.rate)}", money(row.amount), width)

	out.append("-" * width)
	count = _("Items: {0}").format(len(doc.items))
	if doc.get("total_qty"):
		count += f"  {_('Qty')}: {qty_text(doc.total_qty)}"
	out += two_cols(count, "", width)
	out += two_cols(_("Sub Total"), money(doc.total), width)
	if flt(doc.get("discount_amount")):
		out += two_cols(_("Discount"), "- " + money(doc.discount_amount), width)
	taxes = [t for t in doc.get("taxes") or [] if flt(t.tax_amount)]
	if taxes:
		out += two_cols(_("Taxable Value"), money(doc.net_total), width)
		for t in taxes:
			label = (t.description or t.account_head) + (f" ({_('incl.')})" if t.included_in_print_rate else "")
			out += two_cols(label, money(t.tax_amount), width)
	rounded = not cint(doc.get("disable_rounded_total")) and flt(doc.get("rounded_total"))
	if flt(doc.get("rounding_adjustment")) and rounded:
		out += two_cols(_("Round Off"), money(doc.rounding_adjustment), width)
	total = flt(doc.rounded_total) if rounded else flt(doc.grand_total)
	out += big_total(_("TOTAL"), total, width)
	if doc.doctype == "Sales Invoice" and not cint(doc.get("is_return")):
		paid = flt(doc.get("paid_amount")) or (total - flt(doc.get("outstanding_amount")))
		if flt(doc.get("outstanding_amount")) > 0:
			if paid > 0:
				out += two_cols(_("Paid"), money(paid), width)
			out += two_cols(_("Balance Due"), money(doc.outstanding_amount), width)
	if payment_mode:
		out += two_cols(_("Paid by"), payment_mode, width)
	if any(t.included_in_print_rate for t in taxes):
		out.append(_("Prices are inclusive of tax."))
	if doc.get("in_words"):
		out += wrap(doc.in_words, width)
	return finish(out + footer(width))


def payment_receipt(doc, width=48):
	"""A Payment Entry (money received / paid) as a receipt."""
	receive = doc.payment_type == "Receive"
	when = frappe.utils.format_datetime(doc.creation, "dd-MM-yyyy HH:mm")
	out = header(doc, width, _("RECEIPT") if receive else _("PAYMENT"))
	out += two_cols(f"{_('No')}: {doc.name}", when, width)
	out += wrap(f"{_('Received from') if receive else _('Paid to')}: {doc.party_name or doc.party}", width)
	if doc.get("mode_of_payment"):
		out += wrap(f"{_('Mode')}: {doc.mode_of_payment}", width)
	if doc.get("reference_no"):
		out += wrap(f"{_('Ref')}: {doc.reference_no}", width)
	refs = [r for r in doc.get("references") or [] if flt(r.allocated_amount)]
	if refs:
		out += ["-" * width, _("Against")]
		for r in refs:
			out += two_cols(f"  {r.reference_name}", money(r.allocated_amount), width)
	out.append("-" * width)
	out += big_total(_("AMOUNT"), doc.paid_amount, width)
	if flt(doc.get("unallocated_amount")):
		out += two_cols(_("Advance"), money(doc.unallocated_amount), width)
	return finish(out + footer(width))


def receipt_for(doc, width=48, **kwargs):
	"""Receipt text for a document, or None when it has no receipt layout
	(purchases, stock entries ... print the normal way)."""
	if doc.doctype in ("Sales Order", "Sales Invoice"):
		return sales_receipt(doc, width, **kwargs)
	if doc.doctype == "Payment Entry":
		return payment_receipt(doc, width)
	return None
