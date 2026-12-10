/* [FILE] Staff, purok, barangay, and collector desks.
   Search for [ADJUST]. Full map: ADJUST.txt
   [ADJUST] Request card buttons — buildActions
   [ADJUST] Ops map pin colors — loadOpsMap
   [SECTION] Header, tabs, paging, dashboard numbers, lists, click handlers
   ================================================================ */
(function () {
  var user = WWApi.getUser();
  if (!user || !WWApi.getToken()) {
    location.replace("../html/login.html");
    return;
  }

  var roleHomes = {
    Admin: "admin.html",
    PurokHead: "purok.html",
    BarangayOfficial: "barangay.html",
    Staff: "staff.html",
    Collector: "collector.html"
  };
  var adminPages = {
    "admin.html": true,
    "admin-special.html": true,
    "admin-users.html": true,
    "admin-roles.html": true,
    "admin-announcements.html": true,
    "admin-requests.html": true,
    "admin-ops.html": true
  };
  var purokPages = {
    "purok.html": true,
    "purok-request.html": true,
    "purok-requests.html": true,
    "purok-reports.html": true,
    "purok-schedule.html": true
  };
  var barangayPages = {
    "barangay.html": true,
    "barangay-review.html": true,
    "barangay-requests.html": true,
    "barangay-reports.html": true,
    "barangay-schedule.html": true
  };
  var staffPages = {
    "staff.html": true,
    "staff-requests.html": true,
    "staff-schedule.html": true,
    "staff-collectors.html": true,
    "staff-reports.html": true,
    "staff-map.html": true
  };
  var collectorPages = {
    "collector.html": true,
    "collector-jobs.html": true,
    "collector-map.html": true,
    "collector-report.html": true
  };

  var page = location.pathname.split("/").pop();
  if (user.role === "Admin") {
    if (!adminPages[page]) {
      location.replace("admin.html");
      return;
    }
  } else if (user.role === "PurokHead") {
    if (!purokPages[page]) {
      location.replace("purok.html");
      return;
    }
  } else if (user.role === "BarangayOfficial") {
    if (!barangayPages[page]) {
      location.replace("barangay.html");
      return;
    }
  } else if (user.role === "Staff") {
    if (!staffPages[page]) {
      location.replace("staff.html");
      return;
    }
  } else if (user.role === "Collector") {
    if (!collectorPages[page]) {
      location.replace("collector.html");
      return;
    }
  } else if (roleHomes[user.role] && roleHomes[user.role] !== page) {
    location.replace(roleHomes[user.role]);
    return;
  }

  function initials(name) {
    return String(name || "W").split(" ").filter(Boolean).slice(0, 2).map(function (w) {
      return w.charAt(0).toUpperCase();
    }).join("") || "W";
  }

  /* [SECTION] Fill the header: name, role, logout */
  document.querySelectorAll("[data-name]").forEach(function (el) { el.textContent = user.fullName; });
  document.querySelectorAll("[data-role]").forEach(function (el) { el.textContent = user.role; });
  document.querySelectorAll("[data-phone]").forEach(function (el) { el.textContent = user.phone || "Not provided"; });
  document.querySelectorAll("[data-barangay]").forEach(function (el) { el.textContent = user.barangay || "Minglanilla"; });
  document.querySelectorAll("[data-initials]").forEach(function (el) { el.textContent = initials(user.fullName); });
  document.querySelectorAll("[data-logout]").forEach(function (el) {
    el.addEventListener("click", async function () {
      if (user && user.role === "Collector" && window.WWTrack && WWTrack.stopCollectorShare) {
        try { await WWTrack.stopCollectorShare(false); } catch (_err) {}
      }
      WWApi.logout();
      location.href = "../html/login.html";
    });
  });

  /* [SECTION] Desk tabs */
  document.querySelectorAll("[data-desk-tab]").forEach(function (tab) {
    tab.addEventListener("click", function () {
      var name = tab.getAttribute("data-desk-tab");
      document.querySelectorAll("[data-desk-tab]").forEach(function (t) {
        var selected = t.getAttribute("data-desk-tab") === name;
        t.classList.toggle("active", selected);
        t.setAttribute("aria-pressed", String(selected));
      });
      document.querySelectorAll("[data-desk-panel]").forEach(function (panel) {
        panel.classList.toggle("active", panel.getAttribute("data-desk-panel") === name);
      });
      if (name === "overview" && opsMapApi && opsMapApi.map && typeof opsMapApi.map.invalidateSize === "function") {
        setTimeout(function () { opsMapApi.map.invalidateSize(); }, 60);
      }
    });
  });
  document.querySelectorAll("[data-open-tab]").forEach(function (button) {
    button.addEventListener("click", function () {
      var tab = document.querySelector('[data-desk-tab="' + button.getAttribute("data-open-tab") + '"]');
      if (tab) tab.click();
    });
  });

  var listEl = document.getElementById("requestList");
  var reportEl = document.getElementById("reportList");
  var requestView = "all";
  var reportView = "all";
  var latestReports = [];
  var requestCollectors = [];
  var toast = document.getElementById("toast");
  var latestRequests = [];
  var opsMapApi = null;
  var opsLayer = null;

  // Keep operational dashboards compact as records grow. Each list reveals
  // more items on demand while preserving access to every record.
  /* [ADJUST] How many rows a list shows before "show more". Default pageSize is 8. */
  function setPagedContent(el, items, renderItem, noun, pageSize) {
    if (!el) return;
    pageSize = pageSize || 8;
    el._wwPage = { items: items, renderItem: renderItem, noun: noun, pageSize: pageSize, visible: pageSize };
    drawPagedContent(el);
  }

  function drawPagedContent(el) {
    var state = el && el._wwPage;
    if (!state) return;
    var visible = Math.min(state.visible, state.items.length);
    el.innerHTML = state.items.slice(0, visible).map(state.renderItem).join("") +
      (state.items.length > visible ? '<div class="list-pagination"><span>Showing ' + visible + ' of ' + state.items.length + ' ' + esc(state.noun) + '</span><button type="button" class="btn btn-light btn-small" data-list-more>Show 8 more</button></div>' :
      (state.items.length > state.pageSize ? '<div class="list-pagination"><span>All ' + state.items.length + ' ' + esc(state.noun) + ' shown</span><button type="button" class="text-link" data-list-less>Show fewer</button></div>' : ""));
  }

  document.addEventListener("click", function (event) {
    var button = event.target.closest("[data-list-more], [data-list-less]");
    if (!button) return;
    var container = button.closest("[data-paged-list]");
    if (!container || !container._wwPage) return;
    if (button.hasAttribute("data-list-less")) container._wwPage.visible = container._wwPage.pageSize;
    else container._wwPage.visible = Math.min(container._wwPage.visible + container._wwPage.pageSize, container._wwPage.items.length);
    drawPagedContent(container);
  });
  [listEl, reportEl, document.getElementById("scheduleList"), document.getElementById("workloadList")].forEach(function (el) {
    if (el) el.setAttribute("data-paged-list", "");
  });

  /* [SECTION] Small helpers: toast, status words, stage track */
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(function () { toast.classList.remove("show"); }, 2500);
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function inMyBarangay(text) {
    if (!user.barangay) return true;
    return String(text || "").toLowerCase().indexOf(String(user.barangay).toLowerCase()) !== -1;
  }

  function scopeRequests(rows) {
    if (user.role === "PurokHead") return rows.filter(function (r) { return r.requesterId === user.id; });
    if (user.role === "BarangayOfficial") {
      return rows.filter(function (r) {
        return inMyBarangay(r.pinLabel) || inMyBarangay(r.requesterBarangay);
      });
    }
    return rows;
  }

  function scopeReports(rows) {
    if (user.role === "PurokHead") {
      var placeFilterEl = document.getElementById("purokRepPlaceFilter");
      var chosenPlace = placeFilterEl ? String(placeFilterEl.value || "").trim().toLowerCase() : "";
      var userAddr = String(user.address || "").trim().toLowerCase();
      return rows.filter(function (r) {
        var placeText = String(r.place || "").toLowerCase();
        if (!inMyBarangay(placeText)) return false;
        if (chosenPlace) return placeText.indexOf(chosenPlace) !== -1;
        /* If user's saved address names a specific purok/sitio/subdivision, enforce exact purok match */
        var exactPurok = userAddr.split(",")[0].trim();
        var brgyLower = String(user.barangay || "").trim().toLowerCase();
        if (exactPurok && exactPurok !== brgyLower && exactPurok !== "minglanilla") {
          return placeText.indexOf(exactPurok) !== -1;
        }
        return true;
      });
    }
    if (user.role === "BarangayOfficial") {
      return rows.filter(function (r) { return inMyBarangay(r.place); });
    }
    return rows;
  }

  function requestMatchesView(r) {
    if (page === "barangay-review.html") return r.type === "regular" && r.barangayStatus === "pending" && !r.cancelled && !r.failed;
    if (requestView === "open") return !r.cancelled && !r.failed && r.stage < 4;
    if (requestView === "done") return r.stage >= 4 || r.cancelled || r.failed;
    if (requestView === "waiting") return r.type === "regular" && r.barangayStatus === "pending" && !r.cancelled;
    if (requestView === "moving") return r.barangayStatus === "approved" && r.stage < 4 && !r.cancelled && !r.failed;
    if (requestView === "verify") return r.stage === 0 && !r.cancelled && !r.failed && r.staffStatus !== "rejected";
    if (requestView === "assign") return r.stage === 1 && !r.cancelled && !r.failed;
    if (requestView === "route") return (r.stage === 2 || r.stage === 3) && !r.cancelled && !r.failed;
    return true;
  }

  function reportMatchesView(r) {
    var status = r.status || "open";
    if (reportView === "open") return status !== "resolved";
    if (reportView === "done") return status === "resolved";
    return true;
  }

  function stageLabel(r) {
    if (r.statusLabel) return r.statusLabel;
    if (r.cancelled) return "Cancelled";
    if (r.failed) return "Failed Pickup";
    return ["Sent", "Verified", "Assigned", "On the way", "Collected"][r.stage] || ("Stage " + r.stage);
  }

  function stagePillClass(r) {
    if (r.cancelled || r.failed || r.staffStatus === "rejected") return "danger";
    if (r.overdue) return "danger";
    if (r.stage >= 4) return "ok";
    if (r.stage === 3) return "info";
    if (r.stage === 0 || r.staffStatus === "needs_info") return "warn";
    return "neutral";
  }

  function setPanelCount(id, n, singular, plural) {
    var el = document.getElementById(id);
    if (!el) return;
    var label = n === 1 ? singular : plural;
    el.textContent = n + " " + label;
  }

  function showLoading(el) {
    if (!el) return;
    el.innerHTML =
      '<div class="loading-state" aria-busy="true" aria-label="Loading">' +
      '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>' +
      "</div>";
  }

  function stageTrack(stage, cancelled) {
    var html = '<div class="stage-track" aria-hidden="true">';
    for (var i = 0; i < 5; i++) {
      var cls = "stage-dot";
      if (cancelled) cls += " cancelled";
      else if (i < stage) cls += " done";
      else if (i === stage) cls += " current";
      html += '<span class="' + cls + '"></span>';
    }
    return html + "</div>";
  }

  function paintPurokNext(requests) {
    var el = document.getElementById("purokNext");
    var stepsEl = document.getElementById("purokHeroSteps");
    var greetEl = document.getElementById("purokGreeting");
    if (greetEl) {
      var hr = new Date().getHours();
      greetEl.textContent = hr < 12 ? "Good morning," : hr < 18 ? "Good afternoon," : "Good evening,";
    }
    if (!el) return;
    var open = (requests || []).filter(function (r) { return !r.cancelled && !r.failed && r.stage < 4; });
    if (!open.length) {
      el.innerHTML =
        '<div class="purok-live-row">' +
        '<div><p class="purok-card-kicker">ACTIVE COMMUNITY PICKUP &middot; NONE OPEN</p>' +
        '<h2>No pickup currently in progress</h2>' +
        '<p class="page-sub">File a regular pickup request for your purok, sitio, or subdivision.</p></div>' +
        '<a class="purok-primary-cta" href="purok-request.html">+ File pickup</a>' +
        '</div>';
      if (stepsEl) {
        stepsEl.querySelectorAll("li").forEach(function (li) { li.className = ""; });
      }
      return;
    }
    var current = open[0];
    var when = [current.date || "", current.time || ""].filter(Boolean).join(" · ");
    var detail = [when, current.pinLabel || current.wasteType || ""].filter(Boolean).join(" · ");
    el.innerHTML =
      '<div class="purok-live-row">' +
      '<div><p class="purok-card-kicker">ACTIVE COMMUNITY PICKUP &middot; #' + esc(current.code) + '</p>' +
      '<h2>' + esc(current.statusLabel || "Scheduled") + '</h2>' +
      '<p class="page-sub">' + esc(detail) + '</p></div>' +
      '<a class="purok-primary-cta" href="purok-requests.html">Track request &rarr;</a>' +
      '</div>';
    if (stepsEl) {
      var st = Number(current.stage || 0);
      stepsEl.querySelectorAll("li").forEach(function (li, idx) {
        li.className = idx < st ? "done" : idx === st ? "current" : "";
      });
    }
  }

  function paintPurokFeeds(requests, reports) {
    var reqBox = document.getElementById("purokRecentRequests");
    if (reqBox) {
      var list = (requests || []).slice(0, 4);
      if (!list.length) {
        reqBox.innerHTML = '<p class="purok-feed-empty">No pickup requests filed yet.</p>';
      } else {
        reqBox.innerHTML = list.map(function (r) {
          var tone = r.cancelled || r.failed ? "cancelled" : r.stage >= 4 ? "completed" : r.stage >= 1 ? "active" : "pending";
          var label = r.cancelled ? "Cancelled" : r.failed ? "Failed" : (r.statusLabel || (r.stage >= 4 ? "Collected" : r.stage >= 1 ? "In Progress" : "Pending"));
          var sub = [r.date || "", r.time || "", r.pinLabel || r.wasteType || ""].filter(Boolean).join(" · ");
          return '<a class="purok-feed-row" href="purok-requests.html"><div><b>#' + esc(r.code) + "</b><span>" + esc(sub) +
            '</span></div><span class="purok-pill ' + tone + '">' + esc(label) + "</span></a>";
        }).join("");
      }
    }
    var repBox = document.getElementById("purokRecentReports");
    if (repBox) {
      var rlist = (reports || []).slice(0, 3);
      setText("statReports", (reports || []).length);
      if (!rlist.length) {
        repBox.innerHTML = '<p class="purok-feed-empty">No disposal reports in your barangay right now.</p>';
      } else {
        repBox.innerHTML = rlist.map(function (rep) {
          var st = String(rep.status || "New");
          var tone = /resolved|clean|done|closed/i.test(st) ? "completed" : /progress|review|assigned/i.test(st) ? "active" : "pending";
          var loc = rep.location || rep.barangay || "Minglanilla";
          var waste = rep.wasteType || rep.waste_type || "Improper disposal";
          return '<a class="purok-feed-row" href="purok-reports.html"><div><b>' + esc(loc) + "</b><span>" + esc(waste) +
            '</span></div><span class="purok-pill ' + tone + '">' + esc(st) + "</span></a>";
        }).join("");
      }
    }

    var schedBox = document.getElementById("purokUpcomingSched");
    if (schedBox && !schedBox._loaded) {
      schedBox._loaded = true;
      WWApi.api("/api/schedules").then(function (sres) {
        var me = WWApi.getUser ? WWApi.getUser() : null;
        var brgy = (me && me.barangay ? String(me.barangay) : "").toLowerCase();
        var all = sres && sres.ok ? (sres.schedules || []) : [];
        var activeAll = all.filter(function (s) { return !!s.active; });
        var local = activeAll.filter(function (s) {
          if (!brgy) return true;
          return String(s.area || "").toLowerCase().indexOf(brgy) !== -1;
        });
        var scheds = local.length ? local : activeAll;
        if (!scheds.length) {
          schedBox.innerHTML = '<p class="purok-feed-empty">No collection days published yet.</p>';
          return;
        }
        var todayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
        schedBox.innerHTML = scheds.slice(0, 3).map(function (s) {
          var isToday = String(s.dayOfWeek || "").toLowerCase() === todayName.toLowerCase();
          return '<a class="purok-feed-row" href="purok-schedule.html"><div><b>' +
            esc(s.dayOfWeek || "Day") + ' &middot; ' + esc(s.wasteCategory || "Regular") +
            '</b><span>' + esc(s.area || "") + (s.timeWindow ? " &middot; " + esc(s.timeWindow) : "") +
            '</span></div><span class="purok-pill ' + (isToday ? "completed" : "active") + '">' +
            (isToday ? "Today" : (local.length ? "Scheduled" : "Town")) + '</span></a>';
        }).join("");
      }).catch(function () {
        schedBox.innerHTML = '<p class="purok-feed-empty">Could not load published schedule.</p>';
      });
    }

    var hubTabs = document.getElementById("purokHubReqTabs");
    if (hubTabs && !hubTabs._wired) {
      hubTabs._wired = true;
      hubTabs.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-hub-req]");
        if (!btn || !reqBox) return;
        var mode = btn.getAttribute("data-hub-req") || "all";
        hubTabs.querySelectorAll("button[data-hub-req]").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        reqBox.querySelectorAll(".purok-feed-row").forEach(function (row) {
          var pill = row.querySelector(".purok-pill");
          var isDone = pill && (pill.classList.contains("completed") || pill.classList.contains("cancelled"));
          var show = mode === "all" || (mode === "done" ? isDone : !isDone);
          row.style.display = show ? "" : "none";
        });
      });
    }

    var searchForm = document.getElementById("purokSearchForm");
    if (searchForm && !searchForm._wired) {
      searchForm._wired = true;
      searchForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = (document.getElementById("purokSearchInput").value || "").trim().toLowerCase();
        if (!q) return;
        if (q.indexOf("report") !== -1) location.href = "purok-reports.html";
        else if (q.indexOf("sched") !== -1) location.href = "purok-schedule.html";
        else if (q.indexOf("new") !== -1 || q.indexOf("file") !== -1) location.href = "purok-request.html";
        else location.href = "purok-requests.html";
      });
    }
  }

  function paintStaffNext(requests) {
    var greetEl = document.getElementById("purokGreeting");
    if (greetEl) {
      var hr = new Date().getHours();
      greetEl.textContent = hr < 12 ? "Good morning," : hr < 18 ? "Good afternoon," : "Good evening,";
    }
    var el = document.getElementById("staffNext");
    var feed = document.getElementById("staffQueueFeed");
    if (!requests) {
      if (el) el.innerHTML = '<p class="purok-hero-label">MUNICIPAL DISPATCH QUEUE</p><h2 class="purok-hero-title">Queue unavailable</h2><p class="purok-hero-sub">The request queue could not be loaded right now.</p>';
      if (feed) feed.innerHTML = '<p class="purok-feed-empty">Could not load queue.</p>';
      return;
    }
    var verify = requests.filter(function (r) { return r.stage === 0 && !r.cancelled && !r.failed && r.staffStatus !== "rejected"; });
    var assign = requests.filter(function (r) { return r.stage === 1 && !r.cancelled && !r.failed; });
    var pending = verify.concat(assign);
    var current = pending[0];
    if (el) {
      if (!current) {
        el.innerHTML =
          '<div class="brgy-spotlight-copy">' +
          '<p class="purok-card-kicker">DISPATCH QUEUE &middot; ALL CLEAR</p>' +
          '<h2>All pickups verified &amp; assigned</h2>' +
          '<p class="page-sub">No requests are waiting for verification or collector dispatch right now.</p>' +
          '</div>' +
          '<a class="purok-primary-cta" href="staff-reports.html">Open reports &rarr;</a>';
      } else {
        var word = current.stage === 0 ? "Needs verification" : "Needs collector";
        el.innerHTML =
          '<div class="brgy-spotlight-copy">' +
          '<p class="purok-card-kicker">NEXT IN DISPATCH QUEUE &middot; #' + esc(current.code) + '</p>' +
          '<h2>' + esc(word) + ' &middot; ' + pending.length + ' waiting</h2>' +
          '<p class="page-sub">' + esc(current.wasteType || "Pickup") + (current.pinLabel ? " &middot; " + esc(current.pinLabel) : "") + (current.date ? " &middot; " + esc(current.date) : "") + '</p>' +
          '</div>' +
          '<a class="purok-primary-cta" href="staff-requests.html">Process #' + esc(current.code) + ' &rarr;</a>';
      }
    }
    if (feed) {
      if (!pending.length) {
        feed.innerHTML = '<p class="purok-feed-empty">No pickups waiting for verification or dispatch.</p>';
      } else {
        feed.innerHTML = pending.slice(0, 4).map(function (r) {
          var isVerify = r.stage === 0;
          return '<a class="purok-feed-item" href="staff-requests.html">' +
            '<div><strong>#' + esc(r.code) + ' &middot; ' + esc(r.wasteType || "Pickup") + '</strong>' +
            '<span>' + esc(r.pinLabel || r.barangay || "Minglanilla") + (r.date ? " &middot; " + esc(r.date) : "") + '</span></div>' +
            '<span class="purok-pill ' + (isVerify ? "warn" : "info") + '">' + (isVerify ? "Verify" : "Assign") + '</span>' +
            '</a>';
        }).join("");
      }
    }
  }

  function paintCollectorNext(requests) {
    var el = document.getElementById("collectorNext");
    if (!el) return;
    var open = (requests || []).filter(function (r) { return !r.cancelled && !r.failed && r.stage < 4; });
    if (!open.length) {
      el.innerHTML =
        '<div class="brgy-spotlight-copy">' +
        '<p class="purok-card-kicker">ROUTE STATUS &middot; COMPLETE</p>' +
        '<h2>No open stops remaining</h2>' +
        '<p class="page-sub">All assigned pickups on your route are finished. Keep GPS active or report scattered waste.</p>' +
        '</div>' +
        '<a class="purok-secondary-cta" href="collector-report.html">Report waste</a>';
      return;
    }
    var current = open[0];
    var word = current.stage === 3 ? "On the way" : "Ready to start";
    el.innerHTML =
      '<div class="brgy-spotlight-copy">' +
      '<p class="purok-card-kicker">NEXT ASSIGNED STOP &middot; #' + esc(current.code) + ' &middot; ' + esc(word) + '</p>' +
      '<h2>' + esc(current.pinLabel || current.wasteType || "Assigned pickup") + '</h2>' +
      '<p class="page-sub">' + esc(current.wasteType || "") + (current.time ? " &middot; " + esc(current.time) : "") + " &middot; " + open.length + (open.length === 1 ? " stop left" : " stops left") + '</p>' +
      '</div>' +
      '<a class="purok-primary-cta" href="collector-jobs.html">Open stop &rarr;</a>';
  }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = String(value);
  }

  /* [SECTION] Dashboard number cards */
  function updateStats(requests) {
    var total = requests.length;
    var open = 0;
    var done = 0;
    requests.forEach(function (r) {
      if (r.cancelled || r.failed) return;
      if (r.stage >= 4) done++;
      else open++;
    });
    setText("statTotal", total);
    setText("statOpen", open);
    setText("statDone", done);
  }

  async function loadDashboardStats() {
    if (user.role === "Collector" && document.getElementById("statTotal") && !document.getElementById("requestList")) {
      var jobs = await WWApi.api("/api/requests");
      var jobBox = document.getElementById("collectorNext");
      if (jobs.ok) {
        updateStats(jobs.requests || []);
        paintCollectorNext(jobs.requests || []);
      } else if (jobBox) {
        jobBox.innerHTML = "<p>Assignments could not be loaded.</p>";
      }
      return;
    }
    if (!["Staff", "Admin", "BarangayOfficial", "PurokHead"].includes(user.role)) return;
    if (user.role === "PurokHead" && document.getElementById("statTotal") && !document.getElementById("requestList")) {
      var [mine, reps] = await Promise.all([
        WWApi.api("/api/requests"),
        WWApi.api("/api/reports/disposal")
      ]);
      var next = document.getElementById("purokNext");
      if (mine.ok) {
        var own = scopeRequests(mine.requests || []);
        updateStats(own);
        paintPurokNext(own);
        paintPurokFeeds(own, reps && reps.ok ? (reps.reports || []) : []);
      } else if (next) {
        next.innerHTML = '<p class="purok-hero-label">ACTIVE COMMUNITY PICKUP</p><h2 class="purok-hero-title">Open requests could not be loaded</h2><a class="purok-track-cta" href="purok-request.html">New pickup</a>';
      }
      return;
    }
    if (user.role === "BarangayOfficial" && document.getElementById("statWaiting") && !document.getElementById("requestList")) {
      var review = await WWApi.api("/api/requests");
      var filed = await WWApi.api("/api/reports/disposal");
      var box = document.getElementById("barangayNext");
      if (!review.ok) {
        if (box) box.innerHTML = '<p class="purok-hero-kicker">BARANGAY REVIEW DESK</p><h2 class="purok-hero-title">Review queue unavailable</h2><p class="purok-hero-sub">The review queue could not be loaded right now.</p>';
        return;
      }
      var local = scopeRequests(review.requests || []);
      var waiting = local.filter(function (r) { return r.type === "regular" && r.barangayStatus === "pending" && !r.cancelled && !r.failed; });
      var moving = local.filter(function (r) { return r.barangayStatus === "approved" && r.stage < 4 && !r.cancelled && !r.failed; });
      var done = local.filter(function (r) { return Number(r.stage) >= 4; });
      setText("statWaiting", waiting.length);
      setText("statMoving", moving.length);
      setText("statDone", done.length);
      var allReps = filed.ok ? scopeReports(filed.reports || []) : [];
      var openReps = allReps.filter(function (r) { return (r.status || "open") !== "resolved"; });
      setText("statReports", openReps.length);

      var greetEl = document.getElementById("purokGreeting");
      if (greetEl) {
        var hr = new Date().getHours();
        greetEl.textContent = hr < 12 ? "Good morning," : hr < 18 ? "Good afternoon," : "Good evening,";
      }
      if (box) {
        if (!waiting.length) {
          box.innerHTML =
            '<div class="brgy-spotlight-copy">' +
            '<p class="purok-card-kicker">PRIORITY REVIEW &middot; ALL CLEAR</p>' +
            '<h2>No pickups waiting for review</h2>' +
            '<p class="page-sub">All regular pickups in ' + esc(user.barangay || "your barangay") + ' are reviewed. Check open disposal reports or track collectors.</p>' +
            '</div>' +
            '<a class="purok-secondary-cta" href="barangay-reports.html">Open reports</a>';
        } else {
          var current = waiting[0];
          box.innerHTML =
            '<div class="brgy-spotlight-copy">' +
            '<p class="purok-card-kicker">NEXT LOCATION CHECK &middot; #' + esc(current.code) + '</p>' +
            '<h2>' + esc(current.wasteType || "Regular pickup") + ' &middot; ' + waiting.length + ' waiting</h2>' +
            '<p class="page-sub">' + esc(current.date || "") + (current.time ? " &middot; " + esc(current.time) : "") + (current.pinLabel ? " &middot; " + esc(current.pinLabel) : "") + '</p>' +
            '</div>' +
            '<a class="purok-primary-cta" href="barangay-review.html">Review #' + esc(current.code) + ' &rarr;</a>';
        }
      }

      var pendingFeed = document.getElementById("brgyPendingFeed");
      if (pendingFeed) {
        if (!waiting.length) {
          pendingFeed.innerHTML = '<p class="purok-feed-empty">No regular pickups waiting for location check.</p>';
        } else {
          pendingFeed.innerHTML = waiting.slice(0, 4).map(function (r) {
            return '<a class="purok-feed-item" href="barangay-review.html">' +
              '<div><strong>#' + esc(r.code) + ' &middot; ' + esc(r.wasteType || "Regular") + '</strong>' +
              '<span>' + esc(r.pinLabel || r.barangay || "Minglanilla") + (r.date ? " &middot; " + esc(r.date) : "") + '</span></div>' +
              '<span class="purok-pill warn">Review</span>' +
              '</a>';
          }).join("");
        }
      }

      var repFeed = document.getElementById("brgyReportsFeed");
      if (repFeed) {
        if (!openReps.length) {
          repFeed.innerHTML = '<p class="purok-feed-empty">No open disposal reports in ' + esc(user.barangay || "your barangay") + '.</p>';
        } else {
          repFeed.innerHTML = openReps.slice(0, 4).map(function (rep) {
            var st = String(rep.status || "open").toLowerCase();
            var pillCls = st === "reviewing" ? "info" : "warn";
            return '<a class="purok-feed-item" href="barangay-reports.html">' +
              '<div><strong>' + esc(rep.reportType || "Disposal report") + '</strong>' +
              '<span>' + esc(rep.place || rep.location || user.barangay || "Minglanilla") + '</span></div>' +
              '<span class="purok-pill ' + pillCls + '">' + esc(rep.status || "Open") + '</span>' +
              '</a>';
          }).join("");
        }
      }
      return;
    }
    if (!document.getElementById("statPending") && !document.getElementById("statOverdue")) return;
    var res = await WWApi.api("/api/dashboard/stats");
    if (!res.ok || !res.stats) return;
    var s = res.stats;
    setText("statTotal", s.total);
    setText("statPending", s.pending);
    setText("statAssigned", s.assigned + s.inProgress);
    setText("statDone", s.collected);
    setText("statOverdue", s.overdue);
    setText("statFailed", s.failed);
    setText("statOpen", s.pending + s.approved + s.assigned + s.inProgress);
    setText("statReports", s.disposalOpen || 0);
    if (user.role === "Staff" && document.getElementById("staffNext")) {
      var queue = await WWApi.api("/api/requests");
      paintStaffNext(queue.ok ? (queue.requests || []) : null);
      var staffRepFeed = document.getElementById("staffReportsFeed");
      if (staffRepFeed) {
        var repRes = await WWApi.api("/api/reports/disposal");
        var openReps = repRes.ok ? (repRes.reports || []).filter(function (r) { return (r.status || "open") !== "resolved"; }) : [];
        if (!openReps.length) {
          staffRepFeed.innerHTML = '<p class="purok-feed-empty">No open disposal reports across Minglanilla.</p>';
        } else {
          staffRepFeed.innerHTML = openReps.slice(0, 4).map(function (rep) {
            var st = String(rep.status || "open").toLowerCase();
            return '<a class="purok-feed-item" href="staff-reports.html">' +
              '<div><strong>' + esc(rep.reportType || "Disposal report") + '</strong>' +
              '<span>' + esc(rep.place || rep.location || "Minglanilla") + '</span></div>' +
              '<span class="purok-pill ' + (st === "reviewing" ? "info" : "warn") + '">' + esc(rep.status || "Open") + '</span>' +
              '</a>';
          }).join("");
        }
      }
    }

    var workloadEl = document.getElementById("workloadList");
    if (workloadEl) {
      var entries = Object.keys(s.byCollector || {});
      if (!entries.length) {
        workloadEl.innerHTML = "<div class='empty-state'>No collector assignments yet.</div>";
      } else {
        setPagedContent(workloadEl, entries, function (name) {
          var w = s.byCollector[name];
          return '<article class="req-card"><h3>' + esc(name) + "</h3>" +
            '<p class="req-meta">Open: ' + esc(w.open) + " · Done: " + esc(w.done) + "</p></article>";
        }, "collectors");
      }
    }
  }

  async function loadCollectors() {
    var list = document.getElementById("collectorList");
    if (user.role !== "Staff") return;
    if (!list && !document.getElementById("statCollectors")) return;
    var res = await WWApi.api("/api/collectors");
    if (!res.ok) {
      if (list) list.innerHTML = '<tr><td colspan="4" class="muted">' + esc(res.error || "Could not load collectors.") + "</td></tr>";
      setText("collectorCount", "Unavailable");
      return;
    }
    var collectors = res.collectors || [];
    setText("collectorCount", collectors.length + (collectors.length === 1 ? " collector" : " collectors"));
    setText("statCollectors", collectors.length);
    var freeCount = collectors.filter(function (c) { return Number(c.openJobs || 0) === 0; }).length;
    setText("staffColTotal", collectors.length);
    setText("staffColFree", freeCount);
    setText("staffColBusy", collectors.length - freeCount);
    if (!list) return;
    if (!collectors.length) {
      list.innerHTML = '<tr><td colspan="4" class="muted">No waste collectors have accounts yet.</td></tr>';
      return;
    }
    list.innerHTML = collectors.map(function (collector) {
      var openJobs = Number(collector.openJobs || 0);
      var statusKey = openJobs === 0 ? "available" : "assigned";
      return "<tr data-col-status='" + statusKey + "'><td>" + esc(collector.fullName) + "</td><td>" + esc(collector.barangay || "Unassigned") +
        "</td><td>" + openJobs + "</td><td><span class='status-tag " + statusKey +
        "'>" + (openJobs === 0 ? "Available" : "Assigned") + "</span></td></tr>";
    }).join("");
  }

  async function loadRecentRequests() {
    var list = document.getElementById("recentRequestList");
    if (!list || user.role !== "Staff") return;
    var res = await WWApi.api("/api/requests");
    if (!res.ok) {
      list.innerHTML = '<tr><td colspan="4" class="muted">' + esc(res.error || "Could not load requests.") + "</td></tr>";
      return;
    }
    var requests = res.requests || [];
    if (!requests.length) {
      list.innerHTML = '<tr><td colspan="4" class="muted">No pickup requests have been submitted yet.</td></tr>';
      return;
    }
    list.innerHTML = requests.slice(0, 6).map(function (request) {
      return "<tr><td>" + esc(request.code) + "</td><td>" + esc(request.pinLabel || "Location not pinned") +
        "</td><td>" + esc(request.date) + " · " + esc(request.time) + "</td><td><span class='status-tag'>" +
        esc(request.statusLabel || stageLabel(request)) + "</span></td></tr>";
    }).join("");
  }

  /* [ADJUST] Buttons on each request card: barangay, staff verify, assign, collector status */
  function buildActions(r, collectors) {
    var actions = "";
    if (r.lat != null && r.lng != null && document.getElementById("opsMap")) {
      actions += '<button class="btn btn-light btn-small" type="button" data-act="focus-pin" data-lat="' + r.lat + '" data-lng="' + r.lng + '" data-code="' + esc(r.code) + '" data-label="' + esc(r.pinLabel || r.wasteType || "") + '">View on map</button>';
    }
    if (user.role === "BarangayOfficial" && r.type === "regular" && r.barangayStatus === "pending") {
      actions += '<input class="remark-input" data-remark-for="' + r.id + '" placeholder="Remark (required to reject)">';
      actions += '<label class="confirm-location"><input type="checkbox" data-confirm-pin="' + r.id + '"> I confirm the pinned collection location</label>';
      actions += '<button class="btn btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="approved">Approve &amp; send to Staff</button>';
      actions += '<button class="btn btn-light btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="rejected">Reject</button>';
    }
    if ((user.role === "Staff" || user.role === "Admin") && r.stage === 0 && !r.cancelled && r.staffStatus !== "rejected") {
      actions += '<input class="remark-input" data-remark-for="' + r.id + '" placeholder="Verification remark">';
      actions += '<button class="btn btn-small" data-act="verify" data-id="' + r.id + '" data-decision="approved">Approve</button>';
      actions += '<button class="btn btn-light btn-small" data-act="verify" data-id="' + r.id + '" data-decision="needs_info">Need info</button>';
      actions += '<button class="btn btn-light btn-small" data-act="verify" data-id="' + r.id + '" data-decision="rejected">Reject</button>';
    }
    if ((user.role === "Staff" || user.role === "Admin") && r.stage === 1 && !r.cancelled) {
      actions += '<select data-collector-for="' + r.id + '" aria-label="Choose collector"><option value="">Choose collector</option>' +
        collectors.map(function (c) {
          return '<option value="' + c.id + '">' + esc(c.fullName) +
            (c.openJobs != null ? " (" + c.openJobs + " open)" : "") +
            "</option>";
        }).join("") +
        '</select>';
      actions += '<button class="btn btn-small" data-act="assign" data-id="' + r.id + '">Assign</button>';
      actions += '<button class="btn btn-light btn-small" data-act="auto-assign" data-id="' + r.id + '">Auto-assign</button>';
    }
    if (user.role === "Collector" && r.collectorId === user.id && r.type === "special" && !r.feePaid && !r.cancelled && !r.failed) {
      actions += '<button class="btn btn-small" data-act="collector-paid" data-id="' + r.id + '">Mark paid (Cash ₱' + esc(r.feeAmount) + ")</button>";
    }
    if (user.role === "Collector" && r.collectorId === user.id && r.stage === 2 && !r.failed) {
      actions += '<button class="btn btn-small" data-act="status" data-id="' + r.id + '" data-stage="3">Mark on the way</button>';
    }
    if (user.role === "Collector" && r.collectorId === user.id && r.stage === 3 && !r.failed) {
      actions += '<button class="btn btn-small" data-act="status" data-id="' + r.id + '" data-stage="4">Mark collected</button>';
      actions += '<input class="remark-input" data-fail-for="' + r.id + '" placeholder="Failed reason">';
      actions += '<button class="btn btn-light btn-small" data-act="failed" data-id="' + r.id + '">Failed pickup</button>';
    }
    if (user.role === "Collector" && r.collectorId === user.id && r.stage === 2 && !r.failed) {
      actions += '<input class="remark-input" data-fail-for="' + r.id + '" placeholder="Failed reason">';
      actions += '<button class="btn btn-light btn-small" data-act="failed" data-id="' + r.id + '">Failed pickup</button>';
    }
    if (user.role === "PurokHead" && r.requesterId === user.id && r.stage === 0 && !r.cancelled && !r.failed) {
      actions += '<button class="btn btn-light btn-small" data-act="cancel" data-id="' + r.id + '">Cancel request</button>';
    }
    return actions;
  }

  function renderRequestCard(r, collectors) {
    var actions = buildActions(r, collectors);
    var pills = '<span class="soft-pill ' + stagePillClass(r) + '">' + esc(stageLabel(r)) + "</span>";
    pills += '<span class="soft-pill neutral">' + esc(r.type) + "</span>";
    if (r.overdue) pills += '<span class="soft-pill danger">Overdue</span>';
    if (r.type === "special") {
      pills += r.feePaid
        ? '<span class="soft-pill ok">Paid ₱' + esc(r.feeAmount) + "</span>"
        : r.paymentMethod === "cash"
          ? '<span class="soft-pill warn">Cash on pickup · Unpaid ₱' + esc(r.feeAmount) + "</span>"
          : '<span class="soft-pill warn">Unpaid</span>';
    }
    if (r.type === "regular") {
      var bClass = r.barangayStatus === "approved" ? "ok" : r.barangayStatus === "rejected" ? "danger" : "warn";
      pills += '<span class="soft-pill ' + bClass + '">Barangay: ' + esc(r.barangayStatus) + "</span>";
    }
    if (r.collector && r.collector.fullName) {
      pills += '<span class="soft-pill ok">' + esc(r.collector.fullName) + "</span>";
    }
    if (r.staffRemark) {
      pills += '<span class="soft-pill neutral">Note on file</span>';
    }

    return '<article class="req-card' + (actions ? " has-action" : "") + '">' +
      '<div class="req-card-top"><div><h3>#' + esc(r.code) + "</h3>" +
      '<p class="req-meta">' + esc(r.wasteType) + (user.role === "PurokHead" ? "" : " · " + esc(r.bags) + " bag(s)") + "</p>" +
      '<p class="req-meta">' + esc(r.date) + " · " + esc(r.time) + "</p>" +
      (r.pinLabel ? '<p class="req-meta">' + esc(r.pinLabel) + "</p>" : "") +
      (r.note ? '<p class="req-meta">' + esc(r.note) + "</p>" : "") +
      (r.lat != null && r.lng != null
        ? (document.getElementById("deskTrackMap")
          ? '<p class="muted"><button type="button" class="btn btn-light btn-small" data-view-pin="1" data-lat="' + esc(r.lat) + '" data-lng="' + esc(r.lng) + '" data-code="' + esc(r.code) + '" data-label="' + esc(r.pinLabel || "Pickup stop") + '">View pin location</button></p>'
          : '<p class="muted">Pinned in Minglanilla · open the in-app map to track</p>')
        : "") +
      (r.staffRemark ? '<p class="req-meta">Remark: ' + esc(r.staffRemark) + "</p>" : "") +
      (r.failedReason ? '<p class="req-meta">Failed: ' + esc(r.failedReason) + "</p>" : "") +
      "</div></div>" +
      stageTrack(r.stage, r.cancelled || r.failed) +
      '<div class="pill-row">' + pills + "</div>" +
      (actions ? '<div class="action-row">' + actions + "</div>" : "") +
      "</article>";
  }

  /* [SECTION] Load the pickup list */
  async function loadRequests() {
    if (!listEl) return;
    showLoading(listEl);
    var res = await WWApi.api("/api/requests");
    if (!res.ok) {
      listEl.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      setPanelCount("requestCount", 0, "request", "requests");
      return;
    }
    latestRequests = scopeRequests(res.requests || []);
    updateStats(latestRequests);
    var collectors = [];
    if (user.role === "Staff" || user.role === "Admin") {
      var c = await WWApi.api("/api/collectors");
      collectors = c.ok ? c.collectors : [];
    }
    requestCollectors = collectors;
    paintRequestList(requestCollectors);
  }

  function paintRequestList(collectors) {
    collectors = collectors || [];
    var shown = latestRequests.filter(requestMatchesView);
    setPanelCount("requestCount", shown.length, "request", "requests");

    if (!shown.length) {
      var empty = page === "barangay-review.html"
        ? "Nothing in " + (user.barangay || "your barangay") + " is waiting for review."
        : "No requests in this view.";
      listEl.innerHTML = "<div class='empty-state'>" + esc(empty) + "</div>";
      return;
    }

    var actionable = [];
    var rest = [];
    shown.forEach(function (r) {
      if (buildActions(r, collectors)) actionable.push(r);
      else rest.push(r);
    });
    setPagedContent(listEl, actionable.concat(rest), function (r) {
      return renderRequestCard(r, collectors);
    }, "requests");
  }

  /* [SECTION] Load disposal reports */
  async function loadReports() {
    if (!reportEl) return;
    if (!["PurokHead", "BarangayOfficial", "Staff", "Admin"].includes(user.role)) return;
    showLoading(reportEl);
    var res = await WWApi.api("/api/reports/disposal");
    if (!res.ok) {
      reportEl.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      setPanelCount("reportCount", 0, "report", "reports");
      return;
    }
    latestReports = scopeReports(res.reports || []);
    paintReportList();
  }

  function paintReportList() {
    var totalCount = latestReports.length;
    var doneCount = latestReports.filter(function (r) { return String(r.status || "").toLowerCase() === "resolved"; }).length;
    var openCount = totalCount - doneCount;
    setText("repTotalCount", totalCount);
    setText("repOpenCount", openCount);
    setText("repDoneCount", doneCount);

    var reports = latestReports.filter(reportMatchesView);
    setPanelCount("reportCount", reports.length, "report", "reports");
    if (!reports.length) {
      reportEl.innerHTML = "<div class='empty-state'>No reports in this view.</div>";
      return;
    }
    setPagedContent(reportEl, reports, function (r) {
      var actions = "";
      if ((user.role === "Staff" || user.role === "Admin" || user.role === "BarangayOfficial") && r.status !== "resolved") {
        actions =
          '<div class="brgy-note-chips" aria-label="Quick notes">' +
          '<button type="button" class="brgy-note-chip" data-note-target="' + esc(r.id) + '" data-note-text="Verified on site by Barangay Official">Verified on site</button>' +
          '<button type="button" class="brgy-note-chip" data-note-target="' + esc(r.id) + '" data-note-text="Referred to Municipal Staff / MENRO">Referred to MENRO</button>' +
          '<button type="button" class="brgy-note-chip" data-note-target="' + esc(r.id) + '" data-note-text="Area inspected and cleared">Area cleaned</button>' +
          '</div>' +
          '<div class="action-row">' +
          '<input class="remark-input" data-report-note="' + esc(r.id) + '" placeholder="Review note / resolution">' +
          '<button class="btn btn-small" data-report-act="reviewing" data-id="' + esc(r.id) + '">Reviewing</button>' +
          '<button class="btn btn-light btn-small" data-report-act="referred" data-id="' + esc(r.id) + '">Refer</button>' +
          '<button class="btn btn-small" data-report-act="resolved" data-id="' + esc(r.id) + '">Resolve</button>' +
          "</div>";
      }
      return '<article class="req-card' + (actions ? " has-action" : "") + '"><h3>' + esc(r.reportType) + "</h3>" +
        '<p class="req-meta">' + esc(r.place) + "</p>" +
        (r.responsibleName ? '<p class="req-meta">Person responsible: ' + esc(r.responsibleName) + "</p>" : "") +
        '<p class="req-meta">' + esc(r.details || "No extra details") + "</p>" +
        '<div class="pill-row">' +
        '<span class="soft-pill ' + (r.status === "resolved" ? "ok" : r.status === "reviewing" ? "info" : "warn") + '">' +
        esc(r.status || "open") + "</span>" +
        (r.recurring ? '<span class="soft-pill danger">Recurring (' + esc(r.nearbyCount) + ")</span>" : "") +
        "</div>" +
        (r.photoUrl ? '<p><a class="text-link" href="' + esc(r.photoUrl) + '" target="_blank" rel="noopener">View photo</a></p>' : "") +
        (user.role !== "PurokHead" && r.lat != null && r.lng != null
          ? (document.getElementById("opsMap")
            ? '<p class="muted"><button type="button" class="btn btn-light btn-small" data-view-report-pin="1" data-lat="' + esc(r.lat) + '" data-lng="' + esc(r.lng) + '" data-type="' + esc(r.reportType || "Disposal report") + '" data-place="' + esc(r.place || "Minglanilla") + '">View pin location</button></p>'
            : '<p class="muted">Location saved in Minglanilla · use the in-app map</p>')
          : "") +
        (r.reviewNote ? '<p class="req-meta">Note: ' + esc(r.reviewNote) + "</p>" : "") +
        actions +
        "</article>";
    }, "reports");
  }

  /* [SECTION] Load collection days (staff desk) */
  async function loadSchedules() {
    var list = document.getElementById("scheduleList");
    if (!list || !["Staff", "PurokHead", "BarangayOfficial"].includes(user.role)) return;
    var res = await WWApi.api("/api/schedules");
    if (!res.ok) {
      list.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      return;
    }
    var schedules = (res.schedules || []).filter(function (s) { return s.active; });
    var scopeBtn = document.querySelector("#purokSchedScope button.active");
    var scopeMode = scopeBtn ? scopeBtn.getAttribute("data-sched-scope") : "barangay";
    if ((user.role === "PurokHead" || user.role === "BarangayOfficial") && scopeMode !== "all") {
      schedules = schedules.filter(function (s) { return inMyBarangay(s.area); });
    }
    var dayBtn = document.querySelector("#purokDayPills button.active");
    var dayMode = dayBtn ? (dayBtn.getAttribute("data-sched-day") || "all").toLowerCase() : "all";
    if (dayMode !== "all") {
      schedules = schedules.filter(function (s) { return String(s.dayOfWeek || "").toLowerCase() === dayMode; });
    }
    setPanelCount("scheduleCount", schedules.length, "active day", "active days");
    if (!schedules.length) {
      var emptyDays = user.role === "Staff"
        ? "No active schedules yet. Add the first official collection day."
        : (scopeMode === "all"
          ? "No published collection days match this day filter."
          : "No collection day is published for " + (user.barangay || "your barangay") + " yet. Switch to All Minglanilla to browse nearby schedules.");
      list.innerHTML = "<div class='empty-state'>" + esc(emptyDays) + "</div>";
      return;
    }
    var canEditSchedule = user.role === "Staff";
    var todayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
    setPagedContent(list, schedules, function (s) {
      var statusWord = s.runStatus === "on_the_way" ? "On the way" : s.runStatus === "collected" ? "Collected" : "Scheduled";
      var todayMark = s.dayOfWeek === todayName ? '<span class="soft-pill ok">Today</span>' : "";
      var controls = canEditSchedule
        ? '<label class="run-status-field">Status<select data-run-status="' + esc(s.id) + '">' +
          '<option value="scheduled"' + (s.runStatus !== "on_the_way" && s.runStatus !== "collected" ? " selected" : "") + '>Scheduled</option>' +
          '<option value="on_the_way"' + (s.runStatus === "on_the_way" ? " selected" : "") + '>On the way</option>' +
          '<option value="collected"' + (s.runStatus === "collected" ? " selected" : "") + '>Collected</option>' +
          "</select></label>" +
          '<button class="btn btn-light btn-small" data-sched-deactivate="' + esc(s.id) + '">Deactivate</button>'
        : '<span class="soft-pill">' + esc(statusWord) + "</span>";
      return '<div class="schedule-row' + (s.dayOfWeek === todayName ? " is-today" : "") + '">' +
        "<div><h3>" + esc(s.dayOfWeek) + " · " + esc(s.area) + "</h3>" +
        '<p class="req-meta">' + esc(s.wasteCategory) + " · " + esc(s.timeWindow) + "</p>" +
        (s.notes ? "<p>" + esc(s.notes) + "</p>" : "") +
        "</div><div class=\"pill-row\">" + todayMark + controls + "</div></div>";
    }, "schedules");
  }

  function sameCalendarDay(dateStr) {
    if (!dateStr) return false;
    var d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      var parts = String(dateStr).slice(0, 10).split("-");
      if (parts.length === 3) d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }
    if (isNaN(d.getTime())) return false;
    var now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }

  /* [ADJUST] Operations map. Pin colors are set in colorIcon(...) calls below. */
  async function loadOpsMap() {
    var el = document.getElementById("opsMap") || document.getElementById("collectorRouteMap");
    if (!el || typeof WWMap === "undefined") return;
    var overviewRoute = el.id === "collectorRouteMap";
    var res = await WWApi.api("/api/ops/map");
    if (!res.ok) return;

    WWMap.ready(function () {
      if (!opsMapApi) {
        opsMapApi = WWMap.createPinMap({
          el: el.id,
          interactive: false,
          zoom: 14,
          darkBase: true,
          placeLabels: true,
          showAttribution: false
        });
      }
      var map = opsMapApi.map;
      if (opsLayer) {
        map.removeLayer(opsLayer);
      }
      opsLayer = L.layerGroup().addTo(map);
      var group = [];

      function colorIcon(color) {
        return L.divIcon({
          className: "",
          html: '<div style="width:14px;height:14px;border-radius:50%;background:' + color +
            ';border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>',
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        });
      }

      var pickups = (res.pickups || []).filter(function (p) {
        return p.lat != null && p.lng != null;
      });
      if (overviewRoute) {
        var todayPickups = pickups.filter(function (p) { return sameCalendarDay(p.date); });
        pickups = todayPickups.length ? todayPickups : pickups;
      }

      var mapPinItems = [];

      pickups.forEach(function (p) {
        var collected = Number(p.stage) >= 4;
        var color = p.overdue ? "#E74C3C" : "#2ECC71";
        var m = L.marker([p.lat, p.lng], {
          icon: colorIcon(color)
        }).bindPopup(
          "<b>#" + esc(p.code) + "</b><br>" + esc(collected ? "Collected" : p.statusLabel) + "<br>" + esc(p.wasteType) +
          (p.pinLabel ? "<br>" + esc(p.pinLabel) : "")
        );
        opsLayer.addLayer(m);
        group.push(m.getLatLng());
        mapPinItems.push({
          kind: p.overdue ? "overdue" : "pickup",
          title: "#" + p.code + " · " + (p.wasteType || "Pickup"),
          sub: p.pinLabel || "Minglanilla",
          lat: p.lat,
          lng: p.lng,
          marker: m
        });
      });

      if (!overviewRoute) {
        (res.reports || []).forEach(function (r) {
          if (r.lat == null || r.lng == null) return;
          var m = L.marker([r.lat, r.lng], { icon: colorIcon("#F39C12") }).bindPopup(
            "<b>" + esc(r.reportType) + "</b><br>" + esc(r.place) +
            (r.recurring ? "<br>Recurring issue" : "")
          );
          opsLayer.addLayer(m);
          group.push(m.getLatLng());
          mapPinItems.push({
            kind: "report",
            title: r.reportType || "Disposal report",
            sub: r.place || "Minglanilla",
            lat: r.lat,
            lng: r.lng,
            marker: m
          });
        });

        (res.collectionPoints || []).forEach(function (p) {
          var m = L.marker([p.lat, p.lng], { icon: colorIcon("#3498DB") }).bindPopup(
            "<b>" + esc(p.title) + "</b><br>" + esc(p.scheduleNote || "")
          );
          opsLayer.addLayer(m);
          group.push(m.getLatLng());
        });
      }

      var pinsListEl = document.getElementById("staffMapPinsList");
      if (pinsListEl) {
        if (!mapPinItems.length) {
          pinsListEl.innerHTML = '<p class="purok-feed-empty">No pinned pickups or reports right now.</p>';
        } else {
          pinsListEl.innerHTML = mapPinItems.slice(0, 12).map(function (item, idx) {
            return '<div class="purok-feed-row">' +
              '<div><b><span class="legend-dot ' + esc(item.kind) + '"></span> ' + esc(item.title) + '</b>' +
              '<span>' + esc(item.sub) + '</span></div>' +
              '<button type="button" class="btn btn-light btn-small" data-map-focus-idx="' + idx + '">View pin location</button>' +
              '</div>';
          }).join("");
          pinsListEl._items = mapPinItems;
          if (!pinsListEl._wired) {
            pinsListEl._wired = true;
            pinsListEl.addEventListener("click", function (e) {
              var btn = e.target.closest("button[data-map-focus-idx]");
              if (!btn) return;
              var it = (pinsListEl._items || [])[Number(btn.getAttribute("data-map-focus-idx"))];
              if (!it || !it.marker) return;
              map.setView([it.lat, it.lng], 16, { animate: true });
              it.marker.openPopup();
            });
          }
        }
      }

      if (group.length) map.fitBounds(L.latLngBounds(group).pad(0.2));
      setTimeout(function () { map.invalidateSize(); }, 80);
      setTimeout(function () { map.invalidateSize(); }, 280);
    });
  }

  /* [SECTION] Button clicks: review, assign, collect, fail */
  if (listEl) {
    listEl.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-act]");
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var act = btn.getAttribute("data-act");
      if (act === "focus-pin") {
        var lat = Number(btn.getAttribute("data-lat"));
        var lng = Number(btn.getAttribute("data-lng"));
        var code = btn.getAttribute("data-code") || "";
        var lbl = btn.getAttribute("data-label") || "";
        var mapEl = document.getElementById("opsMap");
        if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        if (opsMapApi && opsMapApi.map && Number.isFinite(lat) && Number.isFinite(lng)) {
          opsMapApi.map.setView([lat, lng], 16, { animate: true });
          L.popup().setLatLng([lat, lng]).setContent("<b>#" + esc(code) + "</b>" + (lbl ? "<br>" + esc(lbl) : "")).openOn(opsMapApi.map);
        }
        return;
      }
      var result;
      var original = btn.textContent;
      if (act === "barangay" && btn.getAttribute("data-decision") === "approved") {
        var locationCheck = document.querySelector('[data-confirm-pin="' + id + '"]');
        if (!locationCheck || !locationCheck.checked) {
          showToast("Confirm the pinned location before approving this request.");
          return;
        }
      }
      btn.disabled = true;
      btn.textContent = "Working…";

      var remarkEl = document.querySelector('[data-remark-for="' + id + '"]');
      var remark = remarkEl ? remarkEl.value.trim() : "";

      if (act === "cancel") {
        result = await WWApi.api("/api/requests/" + id + "/cancel", { method: "POST", body: {} });
      } else if (act === "barangay") {
        result = await WWApi.api("/api/requests/" + id + "/barangay-review", {
          method: "POST",
          body: { decision: btn.getAttribute("data-decision"), remark: remark }
        });
      } else if (act === "verify") {
        result = await WWApi.api("/api/requests/" + id + "/verify", {
          method: "POST",
          body: { decision: btn.getAttribute("data-decision"), remark: remark }
        });
      } else if (act === "assign") {
        var sel = document.querySelector('[data-collector-for="' + id + '"]');
        result = await WWApi.api("/api/requests/" + id + "/assign", {
          method: "POST",
          body: { collectorId: sel ? sel.value : "" }
        });
      } else if (act === "auto-assign") {
        result = await WWApi.api("/api/requests/" + id + "/assign", {
          method: "POST",
          body: { auto: true }
        });
      } else if (act === "status") {
        result = await WWApi.api("/api/requests/" + id + "/status", {
          method: "POST",
          body: { stage: Number(btn.getAttribute("data-stage")) }
        });
        if (result && result.ok && window.WWTrack) {
          if (result.shareLocation) {
            WWTrack.startCollectorShare(function (msg) {
              var statusEl = document.getElementById("collectorTrackStatus");
              if (statusEl) statusEl.textContent = msg || "Live location sharing started for residents.";
              var shareBtn = document.getElementById("shareLocationBtn");
              if (shareBtn) {
                shareBtn.classList.add("is-on");
                shareBtn.textContent = "Stop sharing";
              }
            });
          } else if (result.stopSharing && WWTrack.isSharing()) {
            WWTrack.stopCollectorShare();
            var shareBtnOff = document.getElementById("shareLocationBtn");
            if (shareBtnOff) {
              shareBtnOff.classList.remove("is-on");
              shareBtnOff.textContent = "Share my location";
            }
            var statusOff = document.getElementById("collectorTrackStatus");
            if (statusOff) statusOff.textContent = "Location sharing stopped after collection.";
          }
        }
      } else if (act === "collector-paid") {
        result = await WWApi.api("/api/requests/" + id + "/collector-mark-paid", {
          method: "POST",
          body: {}
        });
      } else if (act === "failed") {
        var failEl = document.querySelector('[data-fail-for="' + id + '"]');
        result = await WWApi.api("/api/requests/" + id + "/status", {
          method: "POST",
          body: { action: "failed", reason: failEl ? failEl.value.trim() : "" }
        });
      }

      btn.disabled = false;
      btn.textContent = original;
      if (!result || !result.ok) showToast((result && result.error) || "Action failed");
      else {
        var msg = "Updated successfully";
        if (act === "auto-assign" && result.suggestion && result.suggestion.collector) {
          msg = "Assigned to " + result.suggestion.collector.fullName;
        }
        showToast(msg);
        loadRequests();
        loadDashboardStats();
        loadOpsMap();
        loadCollectors();
        loadRecentRequests();
      }
    });
  }

  /* [SECTION] Disposal report review clicks */
  if (reportEl) {
    reportEl.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-report-act]");
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var noteEl = document.querySelector('[data-report-note="' + id + '"]');
      var note = noteEl ? noteEl.value.trim() : "";
      btn.disabled = true;
      var result = await WWApi.api("/api/reports/disposal/" + id + "/review", {
        method: "POST",
        body: {
          status: btn.getAttribute("data-report-act"),
          reviewNote: note,
          resolution: note
        }
      });
      btn.disabled = false;
      showToast(result.ok ? "Report updated" : (result.error || "Failed"));
      if (result.ok) {
        loadReports();
        loadOpsMap();
        loadDashboardStats();
        loadRecentRequests();
      }
    });
  }

  /* [SECTION] Add or turn off a collection day */
  var scheduleForm = document.getElementById("scheduleForm");
  if (scheduleForm) {
    var schedBarangay = document.getElementById("schedBarangay");
    var schedulePlaces = window.MINGLANILLA_PLACES || [];
    if (schedBarangay) {
      schedBarangay.innerHTML = '<option value="">Select a barangay</option>';
      schedulePlaces.forEach(function (place) {
        var option = document.createElement("option");
        option.value = place.name;
        option.textContent = place.label || place.name;
        schedBarangay.appendChild(option);
      });
    }
    scheduleForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var submitBtn = scheduleForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving…"; }
      var barangayField = document.getElementById("schedBarangay");
      var placeField = document.getElementById("schedArea");
      var placeText = placeField ? placeField.value.trim() : "";
      var area = barangayField && barangayField.value
        ? (placeText ? placeText + ", " + barangayField.value : barangayField.value)
        : placeText;
      if (!area) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Add schedule"; }
        showToast("Select the barangay for this collection day.");
        return;
      }
      var result = await WWApi.api("/api/schedules", {
        method: "POST",
        body: {
          area: area,
          dayOfWeek: document.getElementById("schedDay").value,
          wasteCategory: document.getElementById("schedCategory").value,
          timeWindow: document.getElementById("schedTime").value,
          notes: document.getElementById("schedNotes").value
        }
      });
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Add schedule"; }
      showToast(result.ok ? "Schedule published" : (result.error || "Failed"));
      if (result.ok) {
        scheduleForm.reset();
        document.getElementById("schedTime").value = "8:00 AM – 12:00 NN";
        loadSchedules();
      }
    });
  }

  var scheduleList = document.getElementById("scheduleList");
  if (scheduleList) {
    scheduleList.addEventListener("change", async function (e) {
      var select = e.target.closest("[data-run-status]");
      if (!select) return;
      var result = await WWApi.api("/api/schedules/" + select.getAttribute("data-run-status"), {
        method: "PUT",
        body: { runStatus: select.value }
      });
      showToast(result.ok ? "Collection status updated" : (result.error || "Failed"));
    });
    scheduleList.addEventListener("click", async function (e) {
      var btn = e.target.closest("[data-sched-deactivate]");
      if (!btn) return;
      var id = btn.getAttribute("data-sched-deactivate");
      var result = await WWApi.api("/api/schedules/" + id, { method: "DELETE" });
      showToast(result.ok ? "Schedule deactivated" : (result.error || "Failed"));
      if (result.ok) loadSchedules();
    });
  }

  /* [SECTION] Purok regular pickup form */
  var regularForm = document.getElementById("regularForm");
  if (regularForm) {
    var pin = { lat: null, lng: null };
    var mapApi = null;
    var places = window.MINGLANILLA_PLACES || [];
    var barangayPick = document.getElementById("barangayPick");
    var placePick = document.getElementById("placePick");
    var dateInput = document.getElementById("date");

    function placeRecord(name) {
      for (var i = 0; i < places.length; i++) if (places[i].name === name) return places[i];
      return null;
    }

    function fillBarangays() {
      if (!barangayPick) return;
      barangayPick.innerHTML = '<option value="">Select a barangay</option>';
      places.forEach(function (place) {
        var option = document.createElement("option");
        option.value = place.name;
        option.textContent = place.label || place.name;
        barangayPick.appendChild(option);
      });
    }

    function fillPlaces() {
      if (!placePick) return;
      var record = placeRecord(barangayPick ? barangayPick.value : "");
      placePick.innerHTML = "";
      var blank = document.createElement("option");
      blank.value = "";
      blank.textContent = record ? "Select a purok, sitio, or subdivision" : "Select a barangay first";
      placePick.appendChild(blank);
      if (!record) {
        placePick.disabled = true;
        return;
      }
      function addGroup(label, names) {
        if (!names || !names.length) return;
        var group = document.createElement("optgroup");
        group.label = label;
        names.forEach(function (name) {
          var option = document.createElement("option");
          option.value = name;
          option.textContent = name;
          group.appendChild(option);
        });
        placePick.appendChild(group);
      }
      addGroup("Purok or sitio", record.puroks);
      addGroup("Subdivision", record.subdivisions);
      placePick.disabled = false;
    }

    function placeLabel() {
      if (!barangayPick || !barangayPick.value || !placePick || !placePick.value) return "";
      return placePick.value + ", " + barangayPick.value + ", Minglanilla";
    }

    async function pinFromPlace() {
      if (!mapApi || !mapApi.isReady() || !placeLabel()) return;
      var barangay = barangayPick.value;
      var place = placePick.value;
      var queries = [
        place + ", " + barangay + ", Minglanilla, Cebu, Philippines",
        barangay + ", Minglanilla, Cebu, Philippines"
      ];
      for (var i = 0; i < queries.length; i++) {
        try {
          var response = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=ph&q=" + encodeURIComponent(queries[i]), { headers: { "Accept-Language": "en" } });
          if (!response.ok) continue;
          var results = await response.json();
          for (var j = 0; j < results.length; j++) {
            if (mapApi.setPin(Number(results[j].lat), Number(results[j].lon))) {
              mapApi.map.flyTo([Number(results[j].lat), Number(results[j].lon)], 16);
              return;
            }
          }
        } catch (_err) { /* The head can still tap the map. */ }
      }
      showToast("That place was not found inside Minglanilla. Tap the map to pin it.");
    }

    fillBarangays();
    if (barangayPick && user.barangay) {
      barangayPick.value = user.barangay;
    }
    fillPlaces();
    if (barangayPick) barangayPick.addEventListener("change", function () { fillPlaces(); });
    if (placePick) placePick.addEventListener("change", pinFromPlace);
    if (dateInput) {
      var d = new Date();
      d.setDate(d.getDate() + 1);
      dateInput.min = d.toISOString().slice(0, 10);
      dateInput.value = dateInput.min;
    }
    if (typeof WWMap !== "undefined") {
      WWMap.ready(function () {
        mapApi = WWMap.createPinMap({
          el: "pinMap",
          onPin: function (p) { pin = p; }
        });
      });
    }
    regularForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!barangayPick.value || !placePick.value) {
        showToast("Select the barangay and the purok, sitio, or subdivision.");
        return;
      }
      if (pin.attempted && pin.inBounds === false) {
        showToast("Pickup locations must be within Minglanilla. Choose a place inside the outlined boundary.");
        return;
      }
      if (!pin.lat) {
        showToast("Tap the map to pin the collection spot");
        return;
      }
      var submitBtn = regularForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Sending…"; }
      var result = await WWApi.api("/api/requests", {
        method: "POST",
        body: {
          type: "regular",
          wasteType: document.getElementById("wasteType").value,
          bags: 1,
          date: document.getElementById("date").value,
          time: document.getElementById("time").value,
          note: document.getElementById("note").value,
          lat: pin.lat,
          lng: pin.lng,
          pinLabel: placeLabel()
        }
      });
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Send pickup request"; }
      showToast(result.ok ? "Pickup request sent" : (result.error || "Failed"));
      if (result.ok) {
        regularForm.reset();
        fillBarangays();
        if (barangayPick && user.barangay) barangayPick.value = user.barangay;
        fillPlaces();
        if (dateInput) dateInput.value = dateInput.min;
        loadRequests();
        loadDashboardStats();
      }
    });
  }

  /* [SECTION] Collector scattered-waste report */
  var scatteredForm = document.getElementById("scatteredForm");
  if (scatteredForm) {
    scatteredForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var submitBtn = scatteredForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Sending…"; }
      var form = new FormData(scatteredForm);
      var result = await WWApi.api("/api/reports/scattered", { method: "POST", body: form });
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Send report to staff"; }
      showToast(result.ok ? "Scattered waste reported to staff" : (result.error || "Failed"));
      if (result.ok) {
        scatteredForm.reset();
        var gpsB = document.getElementById("colUseGpsBtn");
        if (gpsB) gpsB.textContent = "Use my GPS";
        loadReports();
      }
    });
  }

  document.querySelectorAll("[data-request-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      requestView = button.getAttribute("data-request-view") || "all";
      document.querySelectorAll("[data-request-view]").forEach(function (item) {
        var on = item === button;
        item.classList.toggle("active", on);
        item.setAttribute("aria-pressed", String(on));
      });
      if (listEl) paintRequestList(requestCollectors);
    });
  });
  document.querySelectorAll("[data-report-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      reportView = button.getAttribute("data-report-view") || "all";
      document.querySelectorAll("[data-report-view]").forEach(function (item) {
        var on = item === button;
        item.classList.toggle("active", on);
        item.setAttribute("aria-pressed", String(on));
      });
      if (reportEl) paintReportList();
    });
  });

  var activeRequest = document.querySelector("[data-request-view].active");
  if (activeRequest) requestView = activeRequest.getAttribute("data-request-view") || "all";
  var activeReport = document.querySelector("[data-report-view].active");
  if (activeReport) reportView = activeReport.getAttribute("data-report-view") || "all";

  /* [SECTION] Live tracking: collector share + desk/home route arrows */
  var trackLive = null;

  function bindCollectorShare() {
    var shareBtn = document.getElementById("shareLocationBtn");
    var routeBtn = document.getElementById("openAssignedRouteBtn");
    var statusEl = document.getElementById("collectorTrackStatus");
    if (!window.WWTrack) return;

    function setShareUi(on) {
      if (!shareBtn) return;
      shareBtn.classList.toggle("is-on", on);
      shareBtn.textContent = on ? "Stop sharing" : "Share my location";
    }

    function handleShareStatus(msg, code) {
      if (statusEl) statusEl.textContent = msg;
      if (code === "permission_denied" || code === "inactive") setShareUi(false);
      else if (code === "active") setShareUi(true);
    }

    if (user.role === "Collector" && WWTrack.isSharing()) {
      WWTrack.startCollectorShare(handleShareStatus);
    }

    if (shareBtn) {
      setShareUi(WWTrack.isSharing());
      shareBtn.addEventListener("click", function () {
        if (WWTrack.isSharing()) {
          WWTrack.stopCollectorShare();
          setShareUi(false);
          if (statusEl) statusEl.textContent = "Inactive — location tracking stopped.";
          return;
        }
        WWTrack.startCollectorShare(handleShareStatus);
        setShareUi(true);
      });
    }

    if (routeBtn) {
      routeBtn.addEventListener("click", async function () {
        if (!opsMapApi || !opsMapApi.map || !window.WWTrack) return;
        var jobs = await WWApi.api("/api/requests");
        if (!jobs.ok) {
          if (statusEl) statusEl.textContent = jobs.error || "Assignments could not be loaded.";
          return;
        }
        var open = (jobs.requests || []).find(function (r) {
          return !r.cancelled && !r.failed && r.stage < 4 && r.lat != null && r.lng != null;
        });
        if (!open) {
          if (statusEl) statusEl.textContent = "No pinned assigned stop to open a route to.";
          return;
        }
        var live = await WWApi.api("/api/tracking/live");
        var me = live.ok ? (live.collectors || []).find(function (c) { return c.collectorId === user.id; }) : null;
        var spec = me
          ? { fromLat: me.lat, fromLng: me.lng, toLat: open.lat, toLng: open.lng, requestId: open.id, collectorId: user.id, label: "You → #" + open.code }
          : { requestId: open.id, collectorId: user.id, toLat: open.lat, toLng: open.lng, label: "#" + open.code };
        if (!me && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(function (pos) {
            WWTrack.openRoute(opsMapApi.map, {
              fromLat: pos.coords.latitude,
              fromLng: pos.coords.longitude,
              toLat: open.lat,
              toLng: open.lng,
              requestId: open.id,
              label: "You → #" + open.code
            }, { statusEl: statusEl });
          }, function () {
            if (statusEl) statusEl.textContent = "Allow location access to measure distance to the pinned stop.";
          });
          return;
        }
        WWTrack.openRoute(opsMapApi.map, spec, { statusEl: statusEl });
      });
    }
  }

  function wireTrackButtons(control) {
    if (!control) return;
    var refreshBtn = document.getElementById("deskTrackRefresh");
    var openBtn = document.getElementById("deskOpenRouteBtn");
    if (refreshBtn) refreshBtn.addEventListener("click", function () { control.refresh(); });
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        var list = control.getCollectors();
        var first = list.find(function (c) {
          return (c.jobs || []).some(function (j) { return j.lat != null && j.lng != null; });
        });
        if (!first) {
          control.setStatus("No live collector route is available to open yet.");
          return;
        }
        var job = first.jobs.find(function (j) { return j.lat != null && j.lng != null; });
        control.openRoute({
          fromLat: first.lat,
          fromLng: first.lng,
          toLat: job.lat,
          toLng: job.lng,
          requestId: job.id,
          collectorId: first.collectorId,
          label: first.fullName + " → #" + job.code
        });
      });
    }
  }

  var deskTrackMapInstance = null;
  var deskFocusPin = null;

  function focusDeskPin(lat, lng, code, label) {
    if (!deskTrackMapInstance || typeof L === "undefined") {
      toast("Map is still loading — try again in a second.");
      return;
    }
    var nLat = Number(lat);
    var nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return;
    if (deskFocusPin) {
      try { deskTrackMapInstance.removeLayer(deskFocusPin); } catch (_err) {}
    }
    var icon = window.WWMapPin && typeof WWMapPin.pinIcon === "function" ? WWMapPin.pinIcon() : undefined;
    deskFocusPin = L.marker([nLat, nLng], icon ? { icon: icon } : undefined).addTo(deskTrackMapInstance);
    deskFocusPin.bindPopup("<b>#" + esc(code || "Pickup") + "</b><br>" + esc(label || "Pinned location")).openPopup();
    deskTrackMapInstance.setView([nLat, nLng], 16, { animate: true });
    var st = document.getElementById("deskTrackStatus");
    if (st) st.textContent = "Showing pin for #" + (code || "Pickup") + " · " + (label || "Minglanilla");
    var mapEl = document.getElementById("deskTrackMap");
    if (mapEl && window.innerWidth < 1080) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function bindDeskTracker() {
    if (typeof WWMap === "undefined" || !window.WWTrack) return;
    var deskEl = document.getElementById("deskTrackMap");
    if (deskEl) {
      WWMap.ready(function () {
        var mapApi = WWMap.createPinMap({ el: "deskTrackMap", interactive: false, zoom: 14 });
        if (!mapApi || !mapApi.map) return;
        deskTrackMapInstance = mapApi.map;
        trackLive = WWTrack.attach(mapApi.map, {
          statusEl: "deskTrackStatus",
          emptyText: "No collectors are sharing a live route right now."
        });
        wireTrackButtons(trackLive);
      });
      if (listEl && !listEl._pinWired) {
        listEl._pinWired = true;
        listEl.addEventListener("click", function (e) {
          var btn = e.target.closest("button[data-view-pin]");
          if (!btn) return;
          focusDeskPin(
            btn.getAttribute("data-lat"),
            btn.getAttribute("data-lng"),
            btn.getAttribute("data-code"),
            btn.getAttribute("data-label")
          );
        });
      }
      return;
    }
    if (reportEl && !reportEl._pinWired) {
      reportEl._pinWired = true;
      var reportFocusPin = null;
      reportEl.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-view-report-pin]");
        if (!btn) return;
        if (!opsMapApi || !opsMapApi.map || typeof L === "undefined") {
          toast("Map is still loading — try again in a second.");
          return;
        }
        var nLat = Number(btn.getAttribute("data-lat"));
        var nLng = Number(btn.getAttribute("data-lng"));
        if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return;
        if (reportFocusPin) {
          try { opsMapApi.map.removeLayer(reportFocusPin); } catch (_err) {}
        }
        var icon = window.WWMapPin && typeof WWMapPin.pinIcon === "function" ? WWMapPin.pinIcon() : undefined;
        reportFocusPin = L.marker([nLat, nLng], icon ? { icon: icon } : undefined).addTo(opsMapApi.map);
        reportFocusPin.bindPopup("<b>" + esc(btn.getAttribute("data-type") || "Disposal report") + "</b><br>" + esc(btn.getAttribute("data-place") || "Minglanilla")).openPopup();
        opsMapApi.map.setView([nLat, nLng], 16, { animate: true });
        var mapEl = document.getElementById("opsMap");
        if (mapEl && window.innerWidth < 1080) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    /* Staff / collector ops map: overlay live trucks after the base map loads */
    var waitOps = setInterval(function () {
      if (!opsMapApi || !opsMapApi.map) return;
      clearInterval(waitOps);
      if (trackLive) return;
      trackLive = WWTrack.attach(opsMapApi.map, {
        statusEl: document.getElementById("deskTrackStatus") || document.getElementById("collectorTrackStatus"),
        emptyText: "No collectors are sharing a live route right now.",
        fit: false
      });
      wireTrackButtons(trackLive);
    }, 400);
    setTimeout(function () { clearInterval(waitOps); }, 12000);
  }

  bindCollectorShare();
  bindDeskTracker();

  loadRequests();
  loadReports();
  loadDashboardStats();
  loadSchedules();
  loadOpsMap();
  loadCollectors();
  loadRecentRequests();

  /* Purok sub-pages: live search filters, quick date presets, and live pickup summary */
  function bindPurokExtras() {
    function wireListFilter(inputId, containerId) {
      var input = document.getElementById(inputId);
      var box = document.getElementById(containerId);
      if (!input || !box) return;
      input.addEventListener("input", function () {
        var q = (input.value || "").trim().toLowerCase();
        Array.prototype.forEach.call(box.children, function (node) {
          if (!q) { node.style.display = ""; return; }
          var text = (node.textContent || "").toLowerCase();
          node.style.display = text.indexOf(q) !== -1 ? "" : "none";
        });
      });
    }
    wireListFilter("purokSchedSearch", "scheduleList");
    wireListFilter("purokReqSearch", "requestList");
    wireListFilter("purokRepSearch", "reportList");
    wireListFilter("brgyReviewSearch", "requestList");
    wireListFilter("brgyReqSearch", "requestList");
    wireListFilter("brgyRepSearch", "reportList");
    wireListFilter("brgySchedSearch", "scheduleList");
    wireListFilter("staffReqSearch", "requestList");
    wireListFilter("staffSchedSearch", "scheduleList");
    wireListFilter("adminReqSearch", "requestList");
    wireListFilter("adminOpsRepSearch", "reportList");
    wireListFilter("staffRepSearch", "reportList");
    wireListFilter("colJobSearch", "requestList");

    var colPlaceList = document.getElementById("collectorPlaceList");
    if (colPlaceList && Array.isArray(window.MINGLANILLA_PLACES)) {
      var opts = [];
      window.MINGLANILLA_PLACES.forEach(function (b) {
        opts.push('<option value="' + esc(b.name) + ', Minglanilla"></option>');
        (b.areas || []).forEach(function (a) {
          opts.push('<option value="' + esc(a) + ', ' + esc(b.name) + '"></option>');
        });
      });
      colPlaceList.innerHTML = opts.join("");
    }

    var colGpsBtn = document.getElementById("colUseGpsBtn");
    if (colGpsBtn && !colGpsBtn._wired) {
      colGpsBtn._wired = true;
      colGpsBtn.addEventListener("click", function () {
        if (!navigator.geolocation) {
          showToast("GPS is not supported on this device");
          return;
        }
        colGpsBtn.disabled = true;
        colGpsBtn.textContent = "Locating...";
        navigator.geolocation.getCurrentPosition(function (pos) {
          colGpsBtn.disabled = false;
          colGpsBtn.textContent = "GPS attached";
          var lat = pos.coords.latitude.toFixed(6);
          var lng = pos.coords.longitude.toFixed(6);
          var latEl = document.getElementById("colRepLat");
          var lngEl = document.getElementById("colRepLng");
          var placeEl = document.getElementById("colRepPlace");
          if (latEl) latEl.value = lat;
          if (lngEl) lngEl.value = lng;
          if (placeEl && !placeEl.value.trim()) {
            placeEl.value = "Minglanilla GPS (" + lat + ", " + lng + ")";
          }
          showToast("GPS coordinates attached");
        }, function () {
          colGpsBtn.disabled = false;
          colGpsBtn.textContent = "Use my GPS";
          showToast("Could not get GPS location");
        }, { enableHighAccuracy: true, timeout: 10000 });
      });
    }

    /* Collector Report quick issue tags */
    document.addEventListener("click", function (e) {
      var tag = e.target.closest("[data-field-tag]");
      if (!tag) return;
      var area = document.getElementById("colReportDetails");
      if (area) {
        var txt = tag.getAttribute("data-field-tag") || "";
        area.value = area.value ? area.value + " — " + txt : txt;
        area.focus();
      }
    });

    var staffSearchForm = document.getElementById("staffSearchForm");
    var staffHeroSearch = document.getElementById("staffHeroSearch");
    if (staffSearchForm && staffHeroSearch) {
      staffSearchForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = String(staffHeroSearch.value || "").trim().toLowerCase();
        if (!q) return;
        if (q.indexOf("sched") !== -1 || q.indexOf("day") !== -1) location.href = "staff-schedule.html";
        else if (q.indexOf("col") !== -1 || q.indexOf("crew") !== -1 || q.indexOf("truck") !== -1) location.href = "staff-collectors.html";
        else if (q.indexOf("rep") !== -1 || q.indexOf("dispos") !== -1) location.href = "staff-reports.html";
        else if (q.indexOf("map") !== -1 || q.indexOf("gps") !== -1) location.href = "staff-map.html";
        else location.href = "staff-requests.html";
      });
    }

    /* Staff Collectors roster search & availability filter */
    var staffColSearch = document.getElementById("staffColSearch");
    var staffColFilters = document.getElementById("staffColFilters");
    if (staffColSearch || staffColFilters) {
      var activeColStatus = "all";
      function filterCollectorRows() {
        var tbody = document.getElementById("collectorList");
        if (!tbody) return;
        var q = staffColSearch ? String(staffColSearch.value || "").trim().toLowerCase() : "";
        tbody.querySelectorAll("tr[data-col-status]").forEach(function (tr) {
          var st = tr.getAttribute("data-col-status") || "";
          var matchStatus = activeColStatus === "all" || st === activeColStatus;
          var matchText = !q || (tr.textContent || "").toLowerCase().indexOf(q) !== -1;
          tr.style.display = matchStatus && matchText ? "" : "none";
        });
      }
      if (staffColSearch) staffColSearch.addEventListener("input", filterCollectorRows);
      if (staffColFilters) {
        staffColFilters.addEventListener("click", function (e) {
          var btn = e.target.closest("button[data-col-filter]");
          if (!btn) return;
          activeColStatus = btn.getAttribute("data-col-filter") || "all";
          staffColFilters.querySelectorAll("button[data-col-filter]").forEach(function (b) {
            var on = b === btn;
            b.classList.toggle("active", on);
            b.setAttribute("aria-pressed", String(on));
          });
          filterCollectorRows();
        });
      }
    }

    /* Staff Schedule quick time-window presets */
    document.addEventListener("click", function (e) {
      var preset = e.target.closest("[data-time-preset]");
      if (!preset) return;
      var timeInput = document.getElementById("schedTime");
      if (timeInput) {
        timeInput.value = preset.getAttribute("data-time-preset") || "";
        timeInput.focus();
      }
    });

    var brgySearchForm = document.getElementById("brgySearchForm");
    var brgyHeroSearch = document.getElementById("brgyHeroSearch");
    if (brgySearchForm && brgyHeroSearch) {
      brgySearchForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var q = String(brgyHeroSearch.value || "").trim().toLowerCase();
        if (!q) return;
        if (q.indexOf("rev") !== -1 || q.indexOf("approv") !== -1 || q.indexOf("check") !== -1) location.href = "barangay-review.html";
        else if (q.indexOf("rep") !== -1 || q.indexOf("dispos") !== -1) location.href = "barangay-reports.html";
        else if (q.indexOf("sched") !== -1 || q.indexOf("day") !== -1) location.href = "barangay-schedule.html";
        else location.href = "barangay-requests.html";
      });
    }

    document.addEventListener("click", function (e) {
      var chip = e.target.closest(".brgy-note-chip");
      if (!chip) return;
      var targetId = chip.getAttribute("data-note-target");
      var noteText = chip.getAttribute("data-note-text") || "";
      var input = document.querySelector('[data-report-note="' + targetId + '"]');
      if (input) {
        input.value = noteText;
        input.focus();
      }
    });

    var dateInput = document.getElementById("date");
    var summaryBox = document.getElementById("purokReqSummary");
    function paintPurokReqSummary() {
      if (!summaryBox) return;
      var brgy = (document.getElementById("barangayPick") || {}).value || "";
      var place = (document.getElementById("placePick") || {}).value || "";
      var dt = (dateInput && dateInput.value) || "";
      var tm = (document.getElementById("time") || {}).value || "";
      var wt = (document.getElementById("wasteType") || {}).value || "Biodegradable";
      var areaText = [place, brgy].filter(Boolean).join(", ") || "Select barangay & purok";
      var whenText = [dt, tm].filter(Boolean).join(" · ") || "Choose date & time";
      var aEl = document.getElementById("pSumArea");
      var wEl = document.getElementById("pSumWhen");
      var tEl = document.getElementById("pSumWaste");
      if (aEl) aEl.textContent = areaText;
      if (wEl) wEl.textContent = whenText;
      if (tEl) tEl.textContent = wt;
    }

    document.querySelectorAll("[data-quick-date]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!dateInput) return;
        var days = Number(btn.getAttribute("data-quick-date") || 1);
        var d = new Date();
        d.setDate(d.getDate() + days);
        var iso = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        dateInput.value = iso;
        dateInput.dispatchEvent(new Event("change"));
        paintPurokReqSummary();
      });
    });

    ["barangayPick", "placePick", "date", "time", "wasteType"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener("change", paintPurokReqSummary);
        el.addEventListener("input", paintPurokReqSummary);
      }
    });

    /* Mount custom Report-style dark dropdowns on Purok New Pickup & Staff Schedule selects */
    if (
      document.body.classList.contains("page-purok-request") ||
      document.body.classList.contains("page-purok-reports") ||
      document.body.classList.contains("page-staff-schedule")
    ) {
      function mountPurokPick(select) {
        if (!select || select._pickMounted) return;
        select._pickMounted = true;
        var wrap = document.createElement("div");
        wrap.className = "pick-menu";
        var button = document.createElement("button");
        button.type = "button";
        button.className = "pick-menu-btn";
        var menu = document.createElement("div");
        menu.className = "pick-menu-list";
        menu.hidden = true;
        menu.setAttribute("role", "listbox");
        select.parentNode.insertBefore(wrap, select);
        wrap.appendChild(button);
        wrap.appendChild(menu);
        select.classList.add("pick-native");
        select.setAttribute("aria-hidden", "true");
        select.tabIndex = -1;
        wrap.appendChild(select);

        function paint() {
          var current = select.options[select.selectedIndex];
          button.textContent = current ? current.textContent : "Select";
          button.disabled = select.disabled;
          menu.innerHTML = "";
          Array.prototype.forEach.call(select.options, function (option) {
            var item = document.createElement("button");
            item.type = "button";
            item.className = "pick-menu-item";
            item.textContent = option.textContent;
            item.setAttribute("role", "option");
            if (option.value === select.value) item.setAttribute("aria-selected", "true");
            item.addEventListener("click", function () {
              select.value = option.value;
              menu.hidden = true;
              select.dispatchEvent(new Event("change"));
              paint();
            });
            menu.appendChild(item);
          });
        }

        button.addEventListener("click", function () {
          if (select.disabled) return;
          var open = menu.hidden;
          document.querySelectorAll(".pick-menu-list").forEach(function (node) { node.hidden = true; });
          menu.hidden = !open;
        });
        document.addEventListener("click", function (event) {
          if (!wrap.contains(event.target)) menu.hidden = true;
        });
        select.addEventListener("change", paint);
        var obs = new MutationObserver(paint);
        obs.observe(select, { childList: true, attributes: true, attributeFilter: ["disabled"] });
        paint();
      }
      if (document.body.classList.contains("page-purok-reports") && Array.isArray(window.MINGLANILLA_PLACES)) {
        var brgyName = (user && user.barangay) ? String(user.barangay).trim() : "";
        var brgyEntry = window.MINGLANILLA_PLACES.find(function (b) {
          return b.name.toLowerCase() === brgyName.toLowerCase();
        });
        var brgyPlaces = brgyEntry
          ? [].concat(brgyEntry.puroks || [], brgyEntry.subdivisions || [])
          : [];
        var filterSel = document.getElementById("purokRepPlaceFilter");
        var formSel = document.getElementById("pRepPlacePick");
        var savedPlaceKey = "ww_purok_report_place_" + (user && user.id ? user.id : "default");
        var savedPlace = "";
        try { savedPlace = localStorage.getItem(savedPlaceKey) || ""; } catch (_err) {}
        if (filterSel) {
          filterSel.innerHTML = '<option value="">All puroks in ' + esc(brgyName || "barangay") + "</option>" +
            brgyPlaces.map(function (name) {
              return '<option value="' + esc(name) + '"' + (savedPlace === name ? " selected" : "") + ">" + esc(name) + "</option>";
            }).join("");
          filterSel.addEventListener("change", function () {
            try { localStorage.setItem(savedPlaceKey, filterSel.value || ""); } catch (_err2) {}
            loadReports();
          });
        }
        if (formSel) {
          formSel.innerHTML = '<option value="">Select a purok, sitio, or subdivision</option>' +
            brgyPlaces.map(function (name) {
              return '<option value="' + esc(name) + '"' + (savedPlace === name ? " selected" : "") + ">" + esc(name) + "</option>";
            }).join("");
        }
      }
      if (document.body.classList.contains("page-staff-schedule") && Array.isArray(window.MINGLANILLA_PLACES)) {
        var sBrgy = document.getElementById("schedBarangay");
        var sArea = document.getElementById("schedArea");
        if (sBrgy && sArea && !sBrgy._areaWired) {
          sBrgy._areaWired = true;
          function fillSchedAreas() {
            var val = (sBrgy.value || "").trim().toLowerCase();
            var entry = window.MINGLANILLA_PLACES.find(function (b) { return b.name.toLowerCase() === val; });
            if (!entry) {
              sArea.innerHTML = '<option value="">Select a barangay first</option>';
              sArea.disabled = true;
              return;
            }
            var places = [].concat(entry.puroks || [], entry.subdivisions || []);
            sArea.innerHTML = '<option value="">Whole ' + esc(entry.name) + " (all puroks)</option>" +
              places.map(function (name) {
                return '<option value="' + esc(name) + '">' + esc(name) + "</option>";
              }).join("");
            sArea.disabled = false;
          }
          sBrgy.addEventListener("change", fillSchedAreas);
          fillSchedAreas();
        }
      }
      ["placePick", "time", "wasteType", "schedBarangay", "schedArea", "schedDay", "schedCategory", "pRepType", "pRepPlacePick", "purokRepPlaceFilter"].forEach(function (id) {
        mountPurokPick(document.getElementById(id));
      });
    }

    var schedScope = document.getElementById("purokSchedScope");
    if (schedScope && !schedScope._wired) {
      schedScope._wired = true;
      schedScope.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-sched-scope]");
        if (!btn) return;
        schedScope.querySelectorAll("button[data-sched-scope]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        loadSchedules();
      });
    }

    var dayPills = document.getElementById("purokDayPills");
    if (dayPills && !dayPills._wired) {
      dayPills._wired = true;
      dayPills.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-sched-day]");
        if (!btn) return;
        dayPills.querySelectorAll("button[data-sched-day]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        loadSchedules();
      });
    }

    var noteChips = document.getElementById("purokNoteChips");
    if (noteChips && !noteChips._wired) {
      noteChips._wired = true;
      noteChips.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-quick-note]");
        var noteEl = document.getElementById("note");
        if (!btn || !noteEl) return;
        var text = btn.getAttribute("data-quick-note") || "";
        var cur = (noteEl.value || "").trim();
        noteEl.value = cur ? (cur + " " + text) : text;
        noteEl.focus();
      });
    }

    var repChips = document.getElementById("pRepQuickChips");
    if (repChips && !repChips._wired) {
      repChips._wired = true;
      repChips.addEventListener("click", function (e) {
        var btn = e.target.closest("button[data-rep-chip]");
        var detEl = document.getElementById("pRepDetails");
        if (!btn || !detEl) return;
        var text = btn.getAttribute("data-rep-chip") || "";
        var cur = (detEl.value || "").trim();
        detEl.value = cur ? (cur + " " + text) : text;
        detEl.focus();
      });
    }

    var repPhotoInput = document.getElementById("pRepPhoto");
    var repPhotoName = document.getElementById("pRepPhotoName");
    if (repPhotoInput && !repPhotoInput._wired) {
      repPhotoInput._wired = true;
      repPhotoInput.addEventListener("change", function () {
        var f = repPhotoInput.files && repPhotoInput.files[0];
        if (repPhotoName) repPhotoName.textContent = f ? f.name : "Choose a photo (JPG, PNG, WebP)";
      });
    }

    var quickRepForm = document.getElementById("purokQuickReportForm");
    if (quickRepForm && !quickRepForm._wired) {
      quickRepForm._wired = true;
      quickRepForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        var typeEl = document.getElementById("pRepType");
        var placePickEl = document.getElementById("pRepPlacePick");
        var placeEl = document.getElementById("pRepPlace");
        var detEl = document.getElementById("pRepDetails");
        var photoEl = document.getElementById("pRepPhoto");
        var submitBtn = quickRepForm.querySelector('button[type="submit"]');
        var pickedPurok = (placePickEl && placePickEl.value || "").trim();
        var extraLandmark = (placeEl && placeEl.value || "").trim();
        var brgy = (user && user.barangay) ? String(user.barangay).trim() : "";
        if (!pickedPurok) {
          toast("Select a purok, sitio, or subdivision.");
          return;
        }
        var parts = [pickedPurok];
        if (extraLandmark) parts.push(extraLandmark);
        if (brgy && parts.join(" ").toLowerCase().indexOf(brgy.toLowerCase()) === -1) parts.push(brgy);
        parts.push("Minglanilla");
        var place = parts.join(", ");
        if (submitBtn) submitBtn.disabled = true;
        var fd = new FormData();
        fd.append("reportType", typeEl ? typeEl.value : "Illegal dumping");
        fd.append("place", place);
        fd.append("details", detEl ? detEl.value.trim() : "");
        fd.append("whenSeen", new Date().toISOString().slice(0, 10));
        if (photoEl && photoEl.files && photoEl.files[0]) {
          fd.append("photo", photoEl.files[0]);
        }
        var res = await WWApi.api("/api/reports/disposal", {
          method: "POST",
          body: fd
        });
        if (submitBtn) submitBtn.disabled = false;
        if (!res.ok) {
          toast(res.error || "Could not submit report.");
          return;
        }
        toast("Disposal report submitted for barangay review.");
        quickRepForm.reset();
        if (repPhotoName) repPhotoName.textContent = "Choose a photo (JPG, PNG, WebP)";
        if (typeEl) typeEl.dispatchEvent(new Event("change", { bubbles: true }));
        loadReports();
      });
    }

    setTimeout(paintPurokReqSummary, 350);

    var brgySchedFeed = document.getElementById("brgySchedFeed");
    if (brgySchedFeed && !brgySchedFeed._loaded) {
      brgySchedFeed._loaded = true;
      WWApi.api("/api/schedules").then(function (sres) {
        var all = sres && sres.ok ? (sres.schedules || []).filter(function (s) { return !!s.active; }) : [];
        var local = all.filter(function (s) { return inMyBarangay(s.area); });
        var list = local.length ? local : all;
        if (!list.length) {
          brgySchedFeed.innerHTML = '<p class="purok-feed-empty">No collection days published yet.</p>';
          return;
        }
        var todayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
        brgySchedFeed.innerHTML = list.slice(0, 3).map(function (s) {
          var isToday = String(s.dayOfWeek || "").toLowerCase() === todayName.toLowerCase();
          return '<a class="purok-feed-row" href="barangay-schedule.html"><div><b>' +
            esc(s.dayOfWeek || "Day") + ' &middot; ' + esc(s.wasteCategory || "Regular") +
            '</b><span>' + esc(s.area || "") + (s.timeWindow ? " &middot; " + esc(s.timeWindow) : "") +
            '</span></div><span class="purok-pill ' + (isToday ? "completed" : "active") + '">' +
            (isToday ? "Today" : (local.length ? "Scheduled" : "Town")) + '</span></a>';
        }).join("");
      }).catch(function () {
        brgySchedFeed.innerHTML = '<p class="purok-feed-empty">Could not load published schedule.</p>';
      });
    }
  }
  bindPurokExtras();

  /* Live sync across all desks — only polls when visible and skips unused sections */
  setInterval(function () {
    if (document.hidden) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    loadRequests();
    loadReports();
    loadDashboardStats();
    loadSchedules();
    loadCollectors();
    loadRecentRequests();
  }, 30000);
})();
