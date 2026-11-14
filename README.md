## Quick Billing

Quick Entry and the **Quick Counter** page for ERPNext (Frappe v15 / v16).
Needs only Frappe and ERPNext.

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
**Quick Counter** (`/app/quick-counter`) is the till-style page on top of it:
scan a barcode or search items, adjust qty / rate with + / −, and press
**Submit Bill** / **Receive Stock** (Ctrl + Enter). Its **Stock** tab (next to
Billing and Stock Receipt) lists the warehouse's stock (filter, *In stock
only*; **Bill** / **Receive** add the item to that tab) and has **New Item**:
name, item group, unit, selling rate, barcode and optional opening stock
(qty + cost, received with a Stock Receipt). The **Sales** tab shows counter sales for a date range
(From / To, or Today, Yesterday, This Week, This Month, Last 30 Days): bills,
items sold, total qty and sales amount, then sales by date and item-wise qty
and amount. Amounts are before taxes (the total incl. taxes is shown too);
cancelled bills are left out; Quick Counter Only users see their own bills.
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
