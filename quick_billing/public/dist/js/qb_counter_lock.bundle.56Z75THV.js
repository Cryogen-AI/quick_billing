(() => {
  // ../quick_billing/quick_billing/public/js/qb_counter_lock.bundle.js
  (function() {
    if (window.__counter_lock_installed)
      return;
    window.__counter_lock_installed = true;
    function counter_pages() {
      const boot = frappe.boot || {};
      if (boot.counter_full_access)
        return [];
      return boot.counter_pages || [];
    }
    function keep_on_counter() {
      const pages = counter_pages();
      if (!pages.length || !frappe.get_route)
        return;
      const route = frappe.get_route() || [];
      if (pages.includes(route[0]))
        return;
      if (route[0] === "Form" && route[1] === "User" && route[2] === frappe.session.user)
        return;
      frappe.set_route(pages[0]);
    }
    $(document).on("app_ready", () => {
      if (!counter_pages().length)
        return;
      document.body.classList.add("quick-counter-only");
      keep_on_counter();
      frappe.router && frappe.router.on("change", keep_on_counter);
    });
  })();
})();
//# sourceMappingURL=qb_counter_lock.bundle.56Z75THV.js.map
