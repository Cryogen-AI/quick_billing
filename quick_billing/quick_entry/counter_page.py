# Copyright (c) 2026, Aadith and contributors
# For license information, please see license.txt

"""What the Quick Counter page shows beside the entries themselves: the item
list with prices and stock, the dashboard, the list of bills of the Sales tab
(and its CSV) and the counter's own settings.

Reads as the system like the rest of the counter, so the role is checked and the
user's User Permissions are applied by hand. Quick Counter Only users see their
own bills everywhere; profit is for managers.
"""

import csv
import io

import frappe
from frappe import _
from frappe.utils import add_days, add_months, cint, flt, get_first_day, get_last_day, getdate, nowdate

from quick_billing.integrations import can_send_bills
from quick_billing.quick_entry import user_permissions as up
from quick_billing.quick_entry.company_masters import company_items
from quick_billing.quick_entry.doctype.quick_entry.quick_entry import (
	BILLING,
	LINE_SQL,
	PAY_LATER,
	PRICE_SQL,
	SETTINGS,
	STOCK_RECEIPT,
	_check_access,
	_check_manager,
	_sees_all,
	as_system,
	bills_sql,
	counter_settings,
	payment_modes,
	recent_entries,
	sales_filter,
	sales_range,
	selling_price_list,
)


# ---------------------------------------------------------------------------
# Item list (Billing and Stock Receipt)
# ---------------------------------------------------------------------------


@frappe.whitelist()
def get_catalog(company, entry_type=BILLING, txt=None, start=0, page_len=20, item_group=None):
	"""Items to tap: picture, name, available stock and rate (selling price for a
	bill, cost for a receipt), of one Item Group when given. A scanned barcode gives
	its one item (exact = 1)."""
	_check_access()
	settings = counter_settings(company)
	receipt = entry_type == STOCK_RECEIPT
	start, page_len = cint(start), min(cint(page_len) or 20, 100)
	txt = (txt or "").strip()
	params = {
		"warehouse": settings.warehouse,
		"price_list": selling_price_list(settings) or "",
		"today": nowdate(),
		"item_group": item_group,
		"txt": f"%{txt}%",
		"start": start,
		"page_len": page_len + 1,
	}
	cost = "coalesce(nullif(b.valuation_rate, 0), i.valuation_rate, 0)"
	where = f"""i.disabled = 0 and i.has_variants = 0
		and i.{"is_stock_item" if receipt else "is_sales_item"} = 1
		{company_items(company)} {up.conditions("Item", "i")}"""

	def rows(match):
		return frappe.db.sql(
			f"""
			select i.name as item_code, i.item_name, i.item_group, i.image, i.stock_uom as uom, i.is_stock_item,
				coalesce(b.actual_qty, 0) as actual_qty, coalesce(b.reserved_qty, 0) as reserved_qty,
				coalesce(b.actual_qty, 0) - coalesce(b.reserved_qty, 0) as available_qty,
				coalesce({cost if receipt else PRICE_SQL}, 0) as rate
			from `tabItem` i
			left join `tabBin` b on b.item_code = i.name and b.warehouse = %(warehouse)s
			where {where} and {match}
			order by i.item_name asc
			limit %(page_len)s offset %(start)s
			""",
			params,
			as_dict=True,
		)

	if txt and not start:
		params["barcode_item"] = frappe.db.get_value("Item Barcode", {"barcode": txt}, "parent")
		if params["barcode_item"]:
			found = rows("i.name = %(barcode_item)s")
			if found:
				return {"rows": found, "more": False, "exact": 1, "low_stock_qty": flt(settings.low_stock_qty)}
	group = " and i.item_group = %(item_group)s" if item_group else ""
	found = rows(f"(i.name like %(txt)s or i.item_name like %(txt)s){group}")
	return {
		"rows": found[:page_len],
		"more": len(found) > page_len,
		"exact": 0,
		"low_stock_qty": flt(settings.low_stock_qty),
	}


@frappe.whitelist()
def get_catalog_groups(company, entry_type=BILLING):
	"""The Item Groups that have something to bill / receive: [{name, items}]."""
	_check_access()
	counter_settings(company)
	return frappe.db.sql(
		f"""select i.item_group as name, count(*) as items from `tabItem` i
		where i.disabled = 0 and i.has_variants = 0
			and i.{"is_stock_item" if entry_type == STOCK_RECEIPT else "is_sales_item"} = 1
			{company_items(company)} {up.conditions("Item", "i")}
		group by i.item_group order by i.item_group""",
		as_dict=True,
	)


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------


def dashboard_period(period, today=None):
	"""(from, to, previous from, previous to): the part of the period gone by and the
	same number of days of the one before, so the two can be compared."""
	today = getdate(today or nowdate())
	if period == "today":
		start, before = today, getdate(add_days(today, -1))
	elif period == "week":
		start = getdate(add_days(today, -6))
		before = getdate(add_days(start, -7))
	elif period == "last_month":
		start = getdate(get_first_day(add_months(today, -1)))
		before = getdate(get_first_day(add_months(start, -1)))
		return start, getdate(get_last_day(start)), before, getdate(get_last_day(before))
	elif period == "year":
		start, before = today.replace(month=1, day=1), today.replace(year=today.year - 1, month=1, day=1)
	else:
		start = getdate(get_first_day(today))
		before = getdate(get_first_day(add_months(today, -1)))
		end = min(getdate(add_days(before, (today - start).days)), getdate(get_last_day(before)))
		return start, today, before, end
	return start, today, before, getdate(add_days(before, (today - start).days))


def _totals(company, from_date, to_date, manager):
	where, params, _own = sales_filter(company, from_date, to_date)
	row = frappe.db.sql(
		f"""select count(*) as bills, coalesce(sum(b.amount), 0) as amount,
			coalesce(sum(b.grand), 0) as grand_total, coalesce(sum(b.qty), 0) as qty
		from {bills_sql(where)} b""",
		params,
		as_dict=True,
	)[0]
	out = {k: flt(row[k]) for k in ("amount", "grand_total", "qty")}
	out["bills"] = cint(row.bills)
	if manager:
		# Sales before tax less the cost of the items when they were billed.
		profit = frappe.db.sql(
			f"""select coalesce(sum(coalesce(soi.net_amount, qi.amount)
					- coalesce(soi.valuation_rate, 0) * coalesce(soi.stock_qty, qi.qty)), 0),
				sum(case when coalesce(soi.valuation_rate, 0) = 0 then 1 else 0 end)
			from {LINE_SQL} where {where}""",
			params,
		)[0]
		out["profit"], out["without_cost"] = flt(profit[0]), cint(profit[1])
	return out


def _series(company, from_date, to_date, monthly):
	where, params, _own = sales_filter(company, from_date, to_date)
	rows = frappe.db.sql(
		f"select b.posting_date, sum(b.amount) from {bills_sql(where)} b group by b.posting_date", params
	)
	by_day = {getdate(day): flt(amount) for day, amount in rows}
	points, day = [], from_date
	while day <= to_date:
		key = day.replace(day=1) if monthly else day
		if not points or points[-1]["date"] != str(key):
			points.append({"date": str(key), "amount": 0.0})
		points[-1]["amount"] += by_day.get(day, 0.0)
		day = getdate(add_days(day, 1))
	return points


def _hours(company, day, before):
	"""One day and the day before it, hour by hour (the hours that had a bill)."""

	def by_hour(date):
		where, params, _own = sales_filter(company, date, date)
		rows = frappe.db.sql(
			f"select hour(b.creation), sum(b.amount) from {bills_sql(where)} b group by hour(b.creation)", params
		)
		return {cint(hour): flt(amount) for hour, amount in rows}

	now, then = by_hour(day), by_hour(before)
	if not (now or then):
		return [], []
	hours = range(max(0, min([*now, *then]) - 1), max([*now, *then]) + 1)
	last = max(now) if now else -1

	def points(date, amounts, until=23):
		return [{"date": f"{date} {h:02d}:00:00", "amount": amounts.get(h, 0.0)} for h in hours if h <= until]

	return points(day, now, last), points(before, then)


@frappe.whitelist()
def get_dashboard(company, period="month"):
	"""The business at a glance: totals against the period before, the sales line,
	the modes of payment, the best sellers and the latest entries."""
	_check_access("read")
	up.check("Company", company)
	settings = counter_settings(company)
	start, end, before, before_end = dashboard_period(period)
	manager = _sees_all()
	where, params, own = sales_filter(company, start, end)
	modes = frappe.db.sql(
		f"""select coalesce(nullif(b.mode_of_payment, ''), %(later)s) as mode, count(*) as bills,
			sum(b.grand) as amount
		from {bills_sql(where)} b group by coalesce(nullif(b.mode_of_payment, ''), %(later)s)
		order by amount desc""",
		{**params, "later": PAY_LATER},
		as_dict=True,
	)
	top = frappe.db.sql(
		f"""select qi.item_code, max(qi.item_name) as item_name, max(qi.uom) as uom, max(i.image) as image,
			sum(qi.qty) as qty, sum(coalesce(soi.net_amount, qi.amount)) as amount
		from {LINE_SQL} left join `tabItem` i on i.name = qi.item_code
		where {where} group by qi.item_code order by qty desc, amount desc limit 5""",
		params,
		as_dict=True,
	)
	low = frappe.db.sql(
		f"""select count(*) from `tabItem` i
		left join `tabBin` b on b.item_code = i.name and b.warehouse = %(warehouse)s
		where i.disabled = 0 and i.is_stock_item = 1 and i.has_variants = 0
			and coalesce(b.actual_qty, 0) - coalesce(b.reserved_qty, 0) <= %(low)s
			{company_items(company)} {up.conditions("Item", "i")}""",
		{"warehouse": settings.warehouse, "low": flt(settings.low_stock_qty)},
	)[0][0]
	monthly = period == "year"
	if period == "today":
		series, previous_series = _hours(company, start, before)
	else:
		series = _series(company, start, end, monthly)
		previous_series = _series(company, before, before_end, monthly)
	return {
		"from_date": str(start),
		"to_date": str(end),
		"previous_from": str(before),
		"previous_to": str(before_end),
		"currency": frappe.get_cached_value("Company", company, "default_currency"),
		"own_only": 1 if own else 0,
		"by": "month" if monthly else "hour" if period == "today" else "day",
		"totals": _totals(company, start, end, manager),
		"previous": _totals(company, before, before_end, manager),
		"series": series,
		"previous_series": previous_series,
		"payment_modes": modes,
		"top_items": top,
		"low_stock": cint(low),
		"activity": recent_entries(company, 6),
	}


# ---------------------------------------------------------------------------
# Sales tab: the bills behind the figures
# ---------------------------------------------------------------------------


def _bills(company, from_date, to_date, item_code, mode_of_payment, start=0, limit=None):
	where, params, _own = sales_filter(company, from_date, to_date, item_code, mode_of_payment)
	page = ""
	if limit:
		page = "limit %(limit)s offset %(start)s"
		params.update(limit=limit, start=start)
	return frappe.db.sql(
		f"""select b.name, b.posting_date, b.creation, b.customer_name, b.line_count as items, b.qty,
			b.amount, b.grand, coalesce(nullif(b.mode_of_payment, ''), '') as mode_of_payment, b.owner
		from {bills_sql(where, item_code)} b order by b.creation desc {page}""",
		params,
		as_dict=True,
	)


@frappe.whitelist()
def list_sales(company, from_date=None, to_date=None, item_code=None, mode_of_payment=None, start=0, page_len=20):
	_check_access("read")
	up.check("Company", company)
	page_len = min(cint(page_len) or 20, 100)
	dates = sales_range(from_date, to_date)
	rows = _bills(company, *dates, item_code, mode_of_payment, cint(start), page_len + 1)
	return {"rows": rows[:page_len], "more": len(rows) > page_len}


def _cell(value):
	"""Text a spreadsheet must not run as a formula."""
	value = "" if value is None else str(value)
	return f"'{value}" if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


@frappe.whitelist()
def export_sales(company, from_date=None, to_date=None, item_code=None, mode_of_payment=None):
	"""The bills of the Sales tab as a CSV file."""
	_check_access("read")
	up.check("Company", company)
	from_date, to_date = sales_range(from_date, to_date)
	out = io.StringIO()
	writer = csv.writer(out)
	writer.writerow(
		[_("Date"), _("Bill"), _("Customer"), _("Items"), _("Qty"), _("Before Tax"), _("Total"), _("Payment"), _("By")]
	)
	for r in _bills(company, from_date, to_date, item_code, mode_of_payment):
		writer.writerow(
			[
				str(r.creation)[:16],
				r.name,
				_cell(r.customer_name),
				r["items"],
				flt(r.qty),
				flt(r.amount, 2),
				flt(r.grand, 2),
				_cell(r.mode_of_payment or _(PAY_LATER)),
				_cell(frappe.utils.get_fullname(r.owner)),
			]
		)
	frappe.local.response.filename = f"sales-{from_date}-{to_date}.csv"
	frappe.local.response.filecontent = "\ufeff" + out.getvalue()  # Excel reads UTF-8 by this mark
	frappe.local.response.type = "download"


# ---------------------------------------------------------------------------
# Settings of the counter (Manage > Settings)
# ---------------------------------------------------------------------------

PRINT_METHODS = ("Auto", "RawBT (Android)", "Direct (PC)", "Print Screen")
RECEIPT_WIDTHS = ("80 mm", "58 mm")


@frappe.whitelist()
def get_counter_settings(company):
	_check_manager()
	settings = counter_settings(company)
	details = frappe.db.get_value("Company", company, ["company_name", "phone_no", "tax_id"], as_dict=True)
	return {
		"company_name": details.company_name,
		"phone_no": details.phone_no,
		"tax_id": details.tax_id,
		"warehouse": settings.warehouse,
		"price_list": selling_price_list(settings),
		"taxes_and_charges": settings.taxes_and_charges,
		"auto_print": cint(settings.auto_print),
		"print_method": settings.print_method or "Auto",
		"receipt_width": settings.receipt_width or "80 mm",
		"low_stock_qty": flt(settings.low_stock_qty),
		"default_mode_of_payment": settings.default_mode_of_payment or "",
		"payment_modes": payment_modes(company),
		"can_send_bill": cint(can_send_bills() and settings.meta.has_field("send_on_whatsapp")),
		"send_on_whatsapp": cint(settings.get("send_on_whatsapp")),
	}


@frappe.whitelist(methods=["POST"])
def save_counter_settings(company, data):
	"""The few settings a counter manager may change; the rest stays with the desk."""
	_check_manager()
	settings = counter_settings(company)
	data = frappe._dict(frappe.parse_json(data))
	if data.get("print_method") not in (None, *PRINT_METHODS):
		frappe.throw(_("Pick a print method of the list."))
	if data.get("receipt_width") not in (None, *RECEIPT_WIDTHS):
		frappe.throw(_("Pick a receipt width of the list."))
	if flt(data.get("low_stock_qty")) < 0:
		frappe.throw(_("Low stock can't be below 0."))
	with as_system() as user:
		doc = frappe.get_doc(SETTINGS, settings.name)
		for field in ("auto_print", "send_on_whatsapp"):
			if field in data and doc.meta.has_field(field):
				doc.set(field, cint(data[field]))
		for field in ("print_method", "receipt_width"):
			if data.get(field):
				doc.set(field, data[field])
		if "low_stock_qty" in data:
			doc.low_stock_qty = flt(data.low_stock_qty)
		if "default_mode_of_payment" in data:
			doc.default_mode_of_payment = data.default_mode_of_payment or None
		doc.flags.ignore_permissions = True
		doc.save()
	frappe.db.set_value(SETTINGS, settings.name, "modified_by", user, update_modified=False)
	return get_counter_settings(company)
