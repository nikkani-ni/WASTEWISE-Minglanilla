/* [FILE] Sidebar and desk menus. Search for [ADJUST]. Full map: ADJUST.txt */
(function () {
  "use strict";
  var nav = document.getElementById("navLinks");
  var toggle = document.getElementById("menuToggle");
  var account = document.querySelector(".account-menu");
  var accountButton = document.getElementById("accountBtn");
  var path = window.location.pathname.replace(/\\/g, "/");
  var page = path.split("/").pop();

  var CHEV =
    '<span class="nav-chev" aria-hidden="true"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 2.5 8 6 4 9.5"/></svg></span>';
  var ICONS = {
    home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z"/>',
    book: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v16H7.5A2.5 2.5 0 0 0 5 21.5V5.5Z"/><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M8 3.5V7M16 3.5V7M3.5 10h17"/>',
    truck: '<path d="M3 7.5h10.5V16H3V7.5Z"/><path d="M13.5 10.5H17l3.2 3.2V16H13.5v-5.5Z"/><circle cx="7" cy="17.6" r="1.5"/><circle cx="17.2" cy="17.6" r="1.5"/>',
    list: '<path d="M8 7h12M8 12h12M8 17h12"/><circle cx="4.5" cy="7" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17" r="1"/>',
    flag: '<path d="M5 21V4.5h9.5l-1.2 3.2 1.2 3.3H5"/>',
    map: '<path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5 9 4.5Z"/><path d="M9 4.5v13M15 6.5v13"/>',
    users: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3.5 19.5c1.2-3 3.2-4.5 5.5-4.5s4.3 1.5 5.5 4.5"/><path d="M14.5 19.2c.7-1.7 1.9-2.7 3.4-2.7 1.2 0 2.2.6 2.9 1.7"/>',
    leave: '<path d="M10 7V5.5A1.5 1.5 0 0 1 11.5 4h7A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 10 18.5V17"/><path d="M14 12H4m0 0 3-3M4 12l3 3"/>',
    check: '<path d="M9 11.5 11 13.5 15.5 9"/><rect x="3.5" y="4" width="17" height="16" rx="2"/>'
  };

  function ico(key) {
    return (
      '<span class="nav-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">' +
      (ICONS[key] || ICONS.list) +
      "</svg></span>"
    );
  }

  function navItem(label, href, icon) {
    return (
      '<a class="nav-item" href="' +
      href +
      '" data-tip="' +
      label +
      '">' +
      ico(icon) +
      '<span class="nav-label">' +
      label +
      "</span></a>"
    );
  }

  function navGroup(key, label, icon, childrenHtml, open) {
    return (
      '<div class="nav-group' +
      (open ? " is-open" : "") +
      '" data-nav-group="' +
      key +
      '">' +
      '<button class="nav-group-toggle" type="button" aria-expanded="' +
      (open ? "true" : "false") +
      '" data-tip="' +
      label +
      '">' +
      ico(icon) +
      '<span class="nav-label">' +
      label +
      "</span>" +
      CHEV +
      "</button>" +
      '<div class="nav-tree">' +
      childrenHtml +
      "</div></div>"
    );
  }

  function leaveGroup() {
    return navGroup(
      "leave",
      "Leave",
      "leave",
      '<button class="nav-item nav-text" type="button" data-logout data-tip="Log out">' +
        ico("leave") +
        '<span class="nav-label">Log out</span></button>',
      false
    );
  }

  function ensureRailCollapse() {
    if (document.getElementById("railCollapse")) return;
    var header = document.querySelector("header.navbar");
    if (!header || !nav) return;
    var btn = document.createElement("button");
    btn.className = "rail-collapse";
    btn.id = "railCollapse";
    btn.type = "button";
    btn.setAttribute("aria-label", "Collapse sidebar");
    btn.setAttribute("aria-expanded", "true");
    btn.title = "Collapse sidebar";
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6 9 12l5.5 6"/></svg>';
    header.insertBefore(btn, nav);
  }

  function wireAcademyChrome(storageKey) {
    ensureRailCollapse();
    nav.querySelectorAll(".nav-group-toggle").forEach(function (button) {
      button.addEventListener("click", function () {
        var group = button.closest(".nav-group");
        if (!group) return;
        var open = !group.classList.contains("is-open");
        group.classList.toggle("is-open", open);
        button.setAttribute("aria-expanded", String(open));
      });
    });

    var railBtn = document.getElementById("railCollapse");
    var collapsed = false;
    try {
      collapsed = window.localStorage.getItem(storageKey) === "1";
    } catch (_) {}
    function setRail(collapsedState) {
      document.body.classList.toggle("rail-collapsed", collapsedState);
      if (railBtn) {
        railBtn.setAttribute("aria-expanded", String(!collapsedState));
        railBtn.setAttribute("aria-label", collapsedState ? "Expand sidebar" : "Collapse sidebar");
        railBtn.title = collapsedState ? "Expand sidebar" : "Collapse sidebar";
      }
      try {
        window.localStorage.setItem(storageKey, collapsedState ? "1" : "0");
      } catch (_) {}
    }
    setRail(collapsed);
    if (railBtn) {
      railBtn.addEventListener("click", function () {
        setRail(!document.body.classList.contains("rail-collapsed"));
      });
    }
  }

  /* [ADJUST] Resident sidebar links */
  if (nav && path.indexOf("/html-resident/") !== -1) {
    document.body.classList.add("resident-workspace");
    if (page === "dashboard.html") document.body.classList.add("page-overview");
    var signedIn = window.WWApi && WWApi.getToken();
    nav.querySelectorAll("[data-logout]").forEach(function (item) {
      item.hidden = !signedIn;
    });
    nav.querySelectorAll(".guest-only").forEach(function (item) {
      item.hidden = !!signedIn;
    });
    nav.classList.add("nav-ready");
    if (!signedIn) {
      var drop = document.querySelector(".account-dropdown");
      if (drop && !drop.children.length) {
        drop.innerHTML = '<a href="../html/login.html">Login</a><a href="../html/register.html">Register</a>';
      }
    }
    wireAcademyChrome("ww_resident_rail");
  } else if (nav && path.indexOf("/html-staff/") !== -1) {
    /* [ADJUST] Staff / purok / barangay / collector — same Academy rail format as resident */
    document.body.classList.add("desk-workspace", "desk-" + page.replace(".html", ""));
    var html = "";

    if (page.indexOf("admin") === 0) {
      document.body.classList.add("desk-local", "desk-admin");
      html =
        navItem("Overview", "admin.html", "home") +
        navGroup(
          "mgmt",
          "Management",
          "users",
          navItem("Special & Payments", "admin-special.html", "check") +
            navItem("Users & Roles", "admin-users.html", "users") +
            navItem("Role Requests", "admin-roles.html", "list") +
            navItem("Announcements", "admin-announcements.html", "flag"),
          true
        ) +
        navGroup(
          "ops",
          "Operations",
          "truck",
          navItem("All Requests", "admin-requests.html", "list") +
            navItem("Ops Map & Reports", "admin-ops.html", "map"),
          true
        ) +
        leaveGroup();
    } else if (page.indexOf("staff") === 0) {
      document.body.classList.add("desk-local", "desk-staff");
      html =
        navItem("Overview", "staff.html", "home") +
        navGroup(
          "ops",
          "Operations",
          "truck",
          navItem("Requests", "staff-requests.html", "list") +
            navItem("Schedule", "staff-schedule.html", "calendar") +
            navItem("Collectors", "staff-collectors.html", "users") +
            navItem("Reports", "staff-reports.html", "flag") +
            navItem("Map", "staff-map.html", "map"),
          true
        ) +
        leaveGroup();
    } else if (page.indexOf("purok") === 0) {
      document.body.classList.add("desk-local", "desk-purok");
      html =
        navItem("Overview", "purok.html", "home") +
        navGroup(
          "pickup",
          "Pickup",
          "truck",
          navItem("Schedule", "purok-schedule.html", "calendar") +
            navItem("New pickup", "purok-request.html", "truck") +
            navItem("Requests", "purok-requests.html", "list"),
          true
        ) +
        navGroup("report", "Report", "flag", navItem("Reports", "purok-reports.html", "flag"), true) +
        leaveGroup();
    } else if (page.indexOf("barangay") === 0) {
      document.body.classList.add("desk-local", "desk-barangay");
      html =
        navItem("Overview", "barangay.html", "home") +
        navGroup(
          "desk",
          "Desk",
          "check",
          navItem("Review", "barangay-review.html", "check") +
            navItem("Requests", "barangay-requests.html", "list") +
            navItem("Reports", "barangay-reports.html", "flag") +
            navItem("Schedule", "barangay-schedule.html", "calendar"),
          true
        ) +
        leaveGroup();
    } else if (page.indexOf("collector") === 0) {
      document.body.classList.add("desk-local", "desk-collector");
      html =
        navItem("Overview", "collector.html", "home") +
        navGroup(
          "route",
          "Route",
          "truck",
          navItem("Assignments", "collector-jobs.html", "list") +
            navItem("Map", "collector-map.html", "map") +
            navItem("Report", "collector-report.html", "flag"),
          true
        ) +
        leaveGroup();
    }

    if (html) {
      nav.innerHTML = html;
      nav.classList.add("nav-ready");
      var footLogout = document.querySelector(".nav-foot [data-logout]");
      if (footLogout) footLogout.remove();
      wireAcademyChrome("ww_desk_rail");
    }
  } else if (nav && document.body.classList.contains("home-landing")) {
    /* Public Home & Auth pages — exact same Academy collapsible left rail as Resident */
    document.body.classList.add("desk-local", "desk-home");
    var isAuthPage = document.body.classList.contains("auth-page");
    var homeBase = isAuthPage ? "home.html" : "";
    var homeHtml =
      navItem("Home", homeBase + "#home", "home") +
      navGroup(
        "general",
        "General",
        "book",
        navItem("About", homeBase + "#about", "book") +
          navItem("Guidelines", homeBase + "#guidelines", "book"),
        !isAuthPage
      ) +
      navGroup(
        "regular",
        "Regular pickup",
        "calendar",
        navItem("Schedule", homeBase + "#schedule", "calendar"),
        !isAuthPage
      ) +
      navGroup(
        "special",
        "Special pickup",
        "truck",
        navItem("Request", homeBase + "#special-pickup", "truck"),
        !isAuthPage
      ) +
      navGroup(
        "report",
        "Report",
        "flag",
        navItem("Submit report", homeBase + "#report", "flag"),
        !isAuthPage
      ) +
      navGroup(
        "account",
        "Account",
        "users",
        navItem("Login", "login.html", "users") +
          navItem("Register", "register.html", "users"),
        isAuthPage
      );
    nav.innerHTML = homeHtml;
    nav.classList.add("nav-ready");
    var navEnd = document.querySelector(".site-nav .nav-end");
    if (navEnd) navEnd.remove();
    wireAcademyChrome("ww_home_rail");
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
    nav.querySelectorAll("a, .nav-tab, .nav-item").forEach(function (link) {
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
    function currentNavHash() {
      if (window.location.hash) return window.location.hash;
      if (/\/about\.html$/i.test(path)) return "#about";
      return "";
    }
    function markActiveNav() {
      var hash = currentNavHash();
      nav.querySelectorAll("a[href]").forEach(function (link) {
        var target;
        try {
          target = new URL(link.href, window.location.href);
        } catch (_) {
          return;
        }
        var samePage = target.pathname === path;
        var active =
          samePage &&
          (target.hash === hash ||
            (!target.hash && !hash) ||
            (target.hash === "#dashboard" && !window.location.hash));
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });
      nav.querySelectorAll(".nav-item.active, .nav-item[aria-current='page']").forEach(function (link) {
        var group = link.closest(".nav-group");
        if (!group) return;
        group.classList.add("is-open");
        var toggleBtn = group.querySelector(".nav-group-toggle");
        if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "true");
      });
    }
    markActiveNav();
    window.addEventListener("hashchange", markActiveNav);
  }
})();
