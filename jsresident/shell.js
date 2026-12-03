(function () {
  "use strict";
  var nav = document.getElementById("navLinks");
  var toggle = document.getElementById("menuToggle");
  var account = document.querySelector(".account-menu");
  var accountButton = document.getElementById("accountBtn");
  var path = window.location.pathname.replace(/\\/g, "/");
  var page = path.split("/").pop();

  function anchor(label, href) {
    return '<a href="' + href + '">' + label + "</a>";
  }
  function group(label) {
    return '<span class="nav-section" aria-hidden="true">' + label + "</span>";
  }
  function tab(label, name) {
    return '<button type="button" class="nav-tab" data-desk-tab="' + name + '">' + label + "</button>";
  }
  function signOut() {
    return '<button class="nav-text" type="button" data-logout>Log out</button>';
  }

  if (nav && path.indexOf("/html-resident/") !== -1) {
    document.body.classList.add("resident-workspace");
    nav.innerHTML =
      group("Dashboard") + anchor("Overview", "dashboard.html") +
      group("General") + anchor("About", "../html/about.html") + anchor("Waste guidelines", "waste-guideline.html") +
      group("Regular pickup") + anchor("View schedules", "../html-guest/schedules.html") +
      group("Special pickup") + anchor("Request pickup", "schedule-pickup.html") + anchor("My request", "my-requests.html") +
      group("Report disposal") + anchor("Submit a report", "report-disposal.html") +
      group("Account") + anchor("Notifications", "notifications.html") + anchor("Profile", "my-profile.html") +
      anchor("Settings", "settings.html") + signOut();
  } else if (nav && path.indexOf("/html-staff/") !== -1) {
    document.body.classList.add("desk-workspace", "desk-" + page.replace(".html", ""));
    if (page === "staff.html") {
      nav.innerHTML =
        group("Operations") + tab("Dashboard", "overview") + tab("Pickup requests", "requests") +
        group("Collectors") + tab("Collector management", "collectors") +
        group("Administration") + tab("Schedules", "schedules") +
        tab("Waste reports", "reports") + group("Account") + signOut();
    } else if (page === "purok.html") {
      nav.innerHTML =
        group("Dashboard") + anchor("Pickup coordination", "#dashboard") + anchor("About", "../html/about.html") +
        anchor("Waste guidelines", "../html-resident/waste-guideline.html") +
        group("Subdivision access") + anchor("Create pickup request", "#regularForm") +
        anchor("My requests", "#requestPanel") + anchor("Improper disposal reports", "#reportPanel") +
        anchor("View schedules", "../html-guest/schedules.html") + group("Account") + signOut();
    } else if (page === "barangay.html") {
      nav.innerHTML =
        group("Dashboard") + anchor("Barangay overview", "#dashboard") + anchor("Review inbox", "#requestPanel") +
        group("Reports") + anchor("Improper disposal", "#reportPanel") +
        anchor("View schedules", "../html-guest/schedules.html") + group("Account") + signOut();
    } else if (page === "collector.html") {
      nav.innerHTML =
        group("Dashboard") + anchor("Overview", "#dashboard") + anchor("My assignments", "#assignmentPanel") +
        anchor("Pickup location", "#opsMapPanel") + anchor("Report scattered waste", "#scatteredForm") +
        group("Account") + anchor("My profile", "#profilePanel") + signOut();
    }
  }

  function closeNav() {
    if (!nav || !toggle) return;
    nav.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation menu");
  }

  if (nav && toggle) {
    toggle.addEventListener("click", function () {
      var open = !nav.classList.contains("open");
      nav.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
    });
    nav.querySelectorAll("a, .nav-tab").forEach(function (link) {
      link.addEventListener("click", closeNav);
    });
  }
  if (account && accountButton) {
    accountButton.addEventListener("click", function (event) {
      event.stopPropagation();
      var open = !account.classList.contains("open");
      account.classList.toggle("open", open);
      accountButton.setAttribute("aria-expanded", String(open));
    });
  }
  document.addEventListener("click", function (event) {
    if (nav && toggle && !event.target.closest(".navbar")) closeNav();
    if (account && !account.contains(event.target)) {
      account.classList.remove("open");
      if (accountButton) accountButton.setAttribute("aria-expanded", "false");
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      closeNav();
      if (account) account.classList.remove("open");
      if (accountButton) accountButton.setAttribute("aria-expanded", "false");
    }
  });

  if (nav) {
    var firstTab = nav.querySelector('[data-desk-tab="overview"]');
    if (firstTab) {
      firstTab.classList.add("active");
      firstTab.setAttribute("aria-pressed", "true");
    }
    nav.querySelectorAll("a[href]").forEach(function (link) {
      var target;
      try { target = new URL(link.href, window.location.href); } catch (_) { return; }
      if (target.pathname === path && (!target.hash || target.hash === window.location.hash || (target.hash === "#dashboard" && !window.location.hash))) {
        nav.querySelectorAll("a").forEach(function (item) {
          item.classList.remove("active");
          item.removeAttribute("aria-current");
        });
        link.classList.add("active");
        link.setAttribute("aria-current", "page");
      }
    });
    window.addEventListener("hashchange", function () {
      nav.querySelectorAll("a[href]").forEach(function (link) {
        var target = new URL(link.href, window.location.href);
        var active = target.pathname === path && target.hash === window.location.hash;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });
    });
  }
})();
