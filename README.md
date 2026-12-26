## Quick Billing

Quick Entry and the **Quick Counter** page for ERPNext (Frappe v15 / v16).
Needs only Frappe and ERPNext.

### Download the Android app

**[Download Quick Billing for Android (APK)](https://cryogenai.frappe.cloud/assets/quick_billing/mobile/quick-billing.apk)**: version 1.2.0, 1.2 MB, Android 7 or later

Second link, for people with access to this repository:
[quick-billing.apk on GitHub](https://github.com/Cryogen-AI/quick_billing/raw/HEAD/quick_billing/public/mobile/quick-billing.apk)

1. Open the link on the phone and tap the downloaded file. If Android asks, allow installing
   apps from your browser.
2. Sign in with your user name and password. The app opens
   [cryogenai.frappe.cloud](https://cryogenai.frappe.cloud); for another site tap **Change site**.

### Install

```bash
bench get-app <repo-url>/quick_billing
bench --site <site> install-app quick_billing
```

Sending the bill on WhatsApp is optional: install the WhatsApp app
(`cryogen_whatsapp`) too and it plugs in through the
`quick_billing_bill_senders` hook (see `quick_billing/integrations.py`); its
fields (WhatsApp Template, Message, Print Format, *Send Bill on WhatsApp by
Default*) then appear in Quick Entry Settings. Without it the option is hidden.

### Quick Entry (minimal billing and stock receipt)

One screen — **Quick Entry** (`/app/quick-entry`, workspace *Quick Entry*) — for
counter staff who should not have to learn Item, Sales Order and Stock Entry.
**Quick Counter** (`/app/quick-counter`) is the till-style page on top of it. It
fills the screen, works on phones, tablets and PCs, and has a light and a dark
look (sun / moon button; it starts with the desk's theme). All its messages,
questions, forms and pick lists are its own (`QC_UI` and `QCPick` in
`quick_counter.js`); Frappe's popups come back as soon as another page opens.

| Screen | What it does |
|---|---|
| **Dashboard** | sales, items, bills and gross profit (managers) or average bill of a period against the one before, payment modes, best sellers, latest entries |
| **Quick Billing** | a POS: items on the left as a **grid** or a **list** (the choice is remembered), filtered by Item Group; the bill on the right. Scan or tap items, + / − the quantity, change the rate, pick customer and payment, **Submit Bill** (Ctrl + Enter). Billing more than the stock asks first |
| **Stock Receipt** | the same list, received: optional **Supplier** and **Invoice Number** (also written in the Stock Entry's remarks), date (not in the future). A saved receipt can be edited or cancelled |
| **Stock** | available stock, rate and status of each item; **Add Item** (with optional opening stock), edit, **Bill** / **Receive** |
| **Sales** | bills of a date range, of one item or payment mode; by date, item and cashier; growth; **Export** (CSV) |
| **Manage** | managers: bills, customers, item groups, and the counter's settings (printing, low stock, first payment mode, WhatsApp) |

**Rules the counter keeps** (`quick_entry/test_business_rules.py`): a bill in another unit (Box) needs
that unit on the Item, and is billed in it; editing a price changes only the item's general price of its
own unit; a customer's own price is never saved as the general one; stock received needs a cost; a bill
left as a draft Sales Order has no payment mode; the same bill sent twice is made once.

Amounts are before taxes unless they say *incl. tax*; cancelled bills are left
out; Quick Counter Only users see their own bills. Gross profit = sales before
tax − cost of the items when they were billed; lines without a cost are counted
and shown.

**Mode of Payment.** In Billing, a **Payment** row under the customer lists the
company's Modes of Payment (only enabled ones with an account for that company,
*Mode of Payment > Accounts*) and **Pay Later**. Pick one and, on submit, a
**Payment Entry** (Receive) for the whole bill is made against the Sales Order
into that mode's account (a bank / card / UPI mode gets the bill number as its
reference); Pay Later records nothing and leaves the bill unpaid. *Default Mode of
Payment* in Quick Entry Settings pre-selects one. Cancelling the Quick Entry
cancels the Payment Entry too. The mode shows on the receipt, the bill view and
in the Quick Entry. (A bill is only paid when *Submit Sales Order* is on in the
settings: a draft Sales Order can't take a payment.)

Every bill line and search result shows the item's stock, in red when
the bill asks for more than is available. *Available* = on hand − reserved by
undelivered Sales Orders (a bill is a Sales Order, so it reserves stock
rather than reducing it). Items at or below *Low Stock Below* (Quick Entry
Settings, default 5) are shown in orange.

| Entry Type | On Submit it creates |
|---|---|
| **Billing** | a **Sales Order** for the customer (submitted), optionally sent to the customer on WhatsApp as a PDF |
| **Stock Receipt** | a **Stock Entry** — *Material Receipt* into the company's default warehouse (submitted) |

The operator enters only the items (pick an existing Item, or just type a
new **Item Name** — the Item is created on submit), Qty and Rate. Rates are
filled in automatically: the selling price-list rate for a bill, the current
valuation rate for a receipt. Cancelling a Quick Entry cancels the Sales
Order / Stock Entry it made.

**Per company.** Quick Counter shows and accepts only the selected
company's items, customers and item groups (same rules as the Business
Counter, see *Master data per company* below): item search, Stock tab, bill
rows, typed item names, customer search, new customers (linked to the
company in Customer > Accounts; a number known only in another company
makes this company's own customer), Manage > Customers and Item Groups (new
groups get the company in Item Group Defaults). A typed new item name that
another company already uses makes this company's own item (`Name - ABBR`).
Bills, receipts, Recent and the Sales reports were already per company;
switching the company clears the bill and reloads the lists.

**Setup — Quick Entry Settings** (one record per company, named after it):

| Field | Used for |
|---|---|
| Default Warehouse | warehouse of every Sales Order / Material Receipt, and of new items |
| Difference Account | account credited by Material Receipts (empty = company's Stock Adjustment Account) |
| Default Customer | pre-filled on bills (e.g. *Walk-in Customer*) |
| Customer Group / Customer Type / Territory | used for customers created with **+** next to Customer on Quick Counter (name + WhatsApp number only); a number that already belongs to a customer selects that customer |
| Selling Price List | rates of the Sales Order |
| Sales Taxes and Charges Template | tax template of every bill (e.g. *Output GST In-state*); it is not picked on the counter. Empty = no tax |
| Default Item Tax Template | item-level tax (e.g. *GST 18%*) pre-selected for new items; each New Item dialog has an optional **Item Tax** field, saved to the Item's Taxes table so the item is charged at its own rate |
| Save Rate to Price List | an item with no price yet gets the billed rate as its price |
| Default UOM / Maintain Stock | how new items are created (the Item Group is chosen for each new item; it defaults to the Stock Settings default) |
| Submit Sales Order / Submit Stock Entry | untick to leave them as drafts for review |
| WhatsApp Template / Message / Print Format | only with the WhatsApp app installed: how the bill is sent (template with a Document header recommended; free-form text only reaches the customer within 24 hours of their last message) |

**Access — Roles and Role Profiles** (created on migrate):

| Role | Can |
|---|---|
| Quick Entry User | make and submit Quick Entries |
| Quick Entry Manager | also cancel / amend them and edit Quick Entry Settings |
| Quick Counter User | use only the Quick Counter page |

| Role Profile | Roles |
|---|---|
| **Quick Entry Operator** | Quick Entry User, Sales User, Stock User (add WhatsApp User for the WhatsApp app) |
| **Quick Entry Supervisor** | the above + Quick Entry Manager |

| **Quick Counter Only** | Quick Counter User — the Quick Counter page and nothing else |
| **Quick Counter Manager** | Quick Counter User + Quick Counter Manager — the same lock-down, plus the **Manage** tab and company-wide reports |

**Quick Counter Only** is for counter staff who should see just the till.
Pick it as the User's Role Profile and the rest is automatic: the *Quick
Counter Only* Module Profile (every module but Quick Entry blocked) is set,
the user's Default App is set so login opens `/app/quick-counter` directly, the desk search bar
and WhatsApp inbox icon are hidden, and any other link brings them back to
the counter. They can't open Items, Sales Orders, Stock Entries, Quick Entry
forms or WhatsApp messages; the page creates those documents for them, with
the user recorded as the owner, and *Recent* shows only their own entries.

**Quick Counter Manager** works the same way (pick it as the Role Profile;
the desk lock-down is applied automatically) and adds, inside Quick Counter:
a **Manage** tab with the company's **Bills** (bills and receipts by date,
type and search, with cashier and a details view), **Customers** (search,
New Customer) and **Item Groups** (item counts, New Item Group); and in the
**Sales** tab everyone's sales plus *Sales by Cashier*. Items, customers and
item groups it creates are owned by the manager.

Set the Role Profile on the User. The Items, Sales Orders and Stock Entries
are created by the system, so an operator does not need Item Manager or
Stock Manager.


**Master data per company.** Items, customers, suppliers and item groups
are shown, picked and accepted only for the company they belong to:

| Master | Belongs to a company through |
|---|---|
| Item | Item > *Item Defaults* (ERPNext adds the default company to a new item) |
| Item Group | its **Company** field (added by this app, with a list filter), or Item Group > *Item Group Defaults*; the items in a company's group belong to that company too |
| Customer / Supplier | its **Company** field (added by this app, with a list filter), or Customer / Supplier > *Accounts* (company; the account may stay empty) |

(Items and item groups: or a Company field, on sites that added one.) On
migrate, existing customers / suppliers get their Company from their
Accounts table when it names one company, or the site's only company;
others stay empty (shared) until it is set. A customer made on the desk
gets the user's default company, as Frappe pre-fills Company links. Records made on the counter
get the counter's company. Records linked to no company at all are shared
by every company while *Show Shared Items* (Quick Entry Settings, on by
default) is ticked; untick it for strict per-company lists. To use a record
in another company, add that company to its table. A new record whose name
another company already uses gets its own, named `Name - ABBR`; a WhatsApp
number known only in another company makes a new customer for this one.
The company's Default Customer / Supplier is always accepted. Switching the
company clears the screen.

### Tests

```bash
bench --site <site> run-tests --app quick_billing
```

### Install as an app (phones and tablets)

Switched per company: **Enable Web App** in Quick Entry Settings (section *Web App
(Phones and Tablets)*, on by default). A user gets the offer when a company
they work for has it ticked -- their Company User Permissions, or any set-up
company when they have none -- so companies sharing one site decide for their
own users. Unticked for all their companies: no offer, and the browser's
service worker of the app is removed on the next visit.

On a phone or tablet, the Quick Counter page (`/app/quick-counter`) offers **Install**:
Android / Chrome shows the browser's install dialog, iPhone / iPad shows how
to use *Share → Add to Home Screen*. The app opens full screen from the home
screen, straight on the counter page, with its own icon. "Not now" hides the
offer for 14 days; the page's menu keeps **Install App**. Desktops are not
asked. Needs HTTPS (as on Frappe Cloud).

- Manifest and icons: `quick_billing/public/pwa/manifest.json`, `public/images/pwa/`.
- Service worker: served at `/qb-sw.js` (`quick_billing/pwa.py`). It only shows an
  offline page when there is no network; it caches nothing.
- Every counter app carries its own copy; on a site with several, the first
  one loaded registers the worker and each page installs as its own app.

### Mobile app (Android)

The **Quick Billing** Android app signs in to this site and works with the counter's own
rules: same roles, User Permissions, companies and settings. It needs nothing but this app.
Run `bench --site <site> migrate` after updating.

**The APK** is `quick_billing/public/mobile/quick-billing.apk`, so every site with this app serves it at
`/assets/quick_billing/mobile/quick-billing.apk`. For a new version replace that file, signed with the
same key, and change the version number at the top of this page.

**Phones.** Each sign-in makes a **Quick Billing Device** record (desk, System Manager). Untick
*Enabled* there to sign a phone out. A phone is also signed out when its user is disabled or
changes password, or after 60 days without use. Only a hash of the phone's token is stored,
and the token opens nothing but the methods below (`quick_billing/api/auth.py`).

**API.** `POST /api/method/quick_billing.api.mobile.<method>` with a JSON body and the header
`X-Quick-Billing-Token: <token>`. Answers are in `message`; errors are Frappe's usual ones
(401 = sign in again).

| Method | Arguments |
|---|---|
| `ping` (no token) | |
| `login` (no token) | `usr`, `pwd`, `device_id`, `device_name`, `app_version`; with two-factor on, again with `otp`, `tmp_id` |
| `logout`, `session` | |
| `company_setup` | `company` |
| `dashboard` | `company`, `period` (today, week, month, last_month, year) |
| `sales_summary` | `company`, `from_date`, `to_date` |
| `catalog` | `company`, `entry_type` (Billing / Stock Receipt), `txt` (name or barcode), `item_group`, `start`, `page_len` |
| `catalog_groups` | `company`, `entry_type` |
| `item_rate` | `company`, `item_code`, `customer`, `entry_type` |
| `preview_bill` | `data`: company, customer, items |
| `create_bill` | `data`: **request_id**, company, customer, mode_of_payment, whatsapp_number, send_on_whatsapp, items [item_code, qty, rate, uom] |
| `create_receipt` | `data`: **request_id**, company, supplier, supplier_invoice_no, posting_date, items |
| `update_receipt`, `cancel_receipt` | `name`, `data` (with a **request_id** too) |
| `entries` | `company`, `entry_type`, `txt`, `from_date`, `to_date`, `start`, `page_len` |
| `entry`, `entry_print`, `entry_pdf` | `name` |
| `stock` | `company`, `txt`, `in_stock_only`, `start`, `page_len` |
| `item`, `create_item`, `update_item` | `company`, `item_code` / `data` |
| `lookup` | `kind` (customer, supplier, item_group, uom, item_tax_template, hsn), `company`, `txt` |
| `customer`, `create_customer` | `company`, `customer` / `data`: company, customer_name, whatsapp_number |

`request_id` is a new UUID for every bill, receipt and edit. Send the *same* one again when no answer
came: the entry already made is returned (`already_made: 1`), never a second one.

### Website

`/quick-billing` is the public Cryogen.AI website (computer, tablet and phone browser). It
opens without a login. To make it the first page of a site: **Website Settings > Home Page** =
`quick-billing`. Users who are signed in still get their own start page.

- Phone, email and the figures under the photo (`STATS`): `quick_billing/www/quick_billing.py`.
- Text: `www/quick-billing.html`. Styles: `templates/includes/qb_site.css`. Images: `public/images/site/`.
- **Use Quick Billing** opens the counter (through the login page for visitors). **Use Calculator
  Billing** opens the `calculator_billing` app when it is on the same site, else WhatsApp.

### Login page

`/login` has the Cryogen.AI look (`quick_billing/www/login.html`, `login.css`,
`login.py`). It replaces Frappe's page for **every user of the site** where the app is
installed; sign-in itself still runs on Frappe's own `login.js` and `frappe.www.login`
(two-factor, password reset, email link, social and LDAP login).

- Label *Email or Username* and signing in with a username: tick **Allow Login using
  User Name** in System Settings.
- *Sign up* shows only when sign-ups are enabled in Website Settings.
- Images: `public/images/login/`. Font: Figtree (OFL), `public/fonts/figtree/`.
- To go back to Frappe's page, remove `www/login.*`.

### License

mit

### Printing without the print window

Settings → Printing → **Print Method** (per company):

| Method | What happens |
|---|---|
| Print Screen | the browser's print window (as before) |
| Direct (PC) | straight to the PC's default printer, no window, when Chrome / Edge runs with `--kiosk-printing` |
| RawBT (Android) | the receipt goes to the free **RawBT** app and prints on its Bluetooth / USB receipt printer, with no window and no PDF |
| Auto | RawBT on Android phones / tablets, Direct on PCs |

After a bill the screen is ready for the next one at once; printing runs on its own.
RawBT receipts are built by `receipt_printer.py` (the same file in every counter app).

* **Android:** install RawBT from Google Play, pick the printer in it and print its test
  page once. Set **Receipt Paper (RawBT)** to 58 mm or 80 mm.
* **PC:** make the receipt printer the default printer (not "Save as PDF"), then add
  `--kiosk-printing` to the Chrome / Edge shortcut (Properties → Target) and open the
  counter (or the installed app) from that shortcut.
