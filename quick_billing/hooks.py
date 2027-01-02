app_name = "quick_billing"
app_title = "Quick Billing"
app_publisher = "Aadith"
app_description = "Quick Entry and the Quick Counter page: bill a customer or receive stock with minimal data"
app_email = "aadithp210@gmail.com"
app_license = "mit"

# Quick Billing needs only Frappe and ERPNext. Other apps can plug in (e.g.
# the WhatsApp app sends the bill): see quick_billing/integrations.py.
required_apps = ["erpnext"]

# Apps
# ------------------

# Quick Counter role profiles: their "app" is the counter page. The User's
# Default App is set to this app, so login lands on /app/quick-counter
# (through the /quick-counter redirect -- an /app/... route here would be
# rewritten to a workspace by Frappe).
add_to_apps_screen = [
	{
		"name": "quick_billing",
		"logo": "/assets/quick_billing/images/pwa/logo.png",
		"title": "Quick Counter",
		"route": "/quick-counter",
		"has_permission": "quick_billing.quick_entry.setup.counter_app_permission",
	},
]

website_redirects = [
	{"source": "/quick-counter", "target": "/app/quick-counter", "redirect_http_status": 302},
]

# Includes in <head>
# ------------------

# Counter-only users are kept on their counter page.
app_include_js = ["qb_counter_lock.bundle.js", "qb_counter_pwa.bundle.js"]
app_include_css = ["qb_counter_lock.bundle.css", "qb_counter_pwa.bundle.css"]

# Installation
# ------------

before_install = "quick_billing.install.before_install"
before_migrate = "quick_billing.install.before_migrate"
# Fresh installs don't run after_migrate: create the custom fields and roles right away too.
after_install = "quick_billing.install.after_migrate"
after_migrate = "quick_billing.install.after_migrate"

# Another app installed later: block its modules for counter users too.
after_app_install = "quick_billing.quick_entry.setup.after_app_install"

# Permissions / boot
# ------------------

boot_session = ["quick_billing.quick_entry.setup.boot_session"]

# Not kept in the user's cached start data: see quick_billing/pwa.py.
extend_bootinfo = ["quick_billing.pwa.extend_bootinfo"]

# Document Events
# ---------------

doc_events = {
	# Quick Counter role profiles -> module profile + landing page.
	"User": {
		"before_validate": "quick_billing.quick_entry.setup.apply_counter_profile",
		"on_trash": "quick_billing.api.auth.on_user_trash",
	},
	# Counter roles have no rights on Contact / Address: let ERPNext make the
	# new Customer's primary ones (see quick_entry/setup.py).
	"Customer": {
		"before_save": "quick_billing.quick_entry.setup.allow_customer_contact",
		"on_update": "quick_billing.quick_entry.setup.restore_customer_flags",
	},
}

# Install as an app on phones and tablets (PWA): the service worker is
# served at /qb-sw.js; see quick_billing/pwa.py.
page_renderer = ["quick_billing.pwa.ServiceWorkerPage"]

# Mobile app: the phone's own token (quick_billing/api/auth.py)
auth_hooks = ["quick_billing.api.auth.authenticate"]
