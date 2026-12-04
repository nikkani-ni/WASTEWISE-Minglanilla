/* Staff / purok / barangay / collector control room */
(function () {
  var user = WWApi.getUser();
  if (!user || !WWApi.getToken()) {
    location.replace("../html/login.html");
    return;
  }

  var roleHomes = {
    PurokHead: "purok.html",
    BarangayOfficial: "barangay.html",
    Staff: "staff.html",
    Collector: "collector.html"
  };

  var page = location.pathname.split("/").pop();
  if (roleHomes[user.role] && roleHomes[user.role] !== page) {
    location.replace(roleHomes[user.role]);
    return;
  }

  function initials(name) {
    return String(name || "W").split(" ").filter(Boolean).slice(0, 2).map(function (w) {
      return w.charAt(0).toUpperCase();
    }).join("") || "W";
  }

  document.querySelectorAll("[data-name]").forEach(function (el) { el.textContent = user.fullName; });
  document.querySelectorAll("[data-role]").forEach(function (el) { el.textContent = user.role; });
  document.querySelectorAll("[data-phone]").forEach(function (el) { el.textContent = user.phone || "Not provided"; });
  document.querySelectorAll("[data-barangay]").forEach(function (el) { el.textContent = user.barangay || "Minglanilla"; });
  document.querySelectorAll("[data-initials]").forEach(function (el) { el.textContent = initials(user.fullName); });
  document.querySelectorAll("[data-logout]").forEach(function (el) {
    el.addEventListener("click", function () {
      WWApi.logout();
      location.href = "../html/login.html";
    });
  });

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
  var toast = document.getElementById("toast");
  var latestRequests = [];
  var opsMapApi = null;
  var opsLayer = null;

  // Keep operational dashboards compact as records grow. Each list reveals
  // more items on demand while preserving access to every record.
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

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = String(value);
  }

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
    if (!["Staff", "BarangayOfficial", "PurokHead"].includes(user.role)) return;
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
    if (!list || user.role !== "Staff") return;
    var res = await WWApi.api("/api/collectors");
    if (!res.ok) {
      list.innerHTML = '<tr><td colspan="4" class="muted">' + esc(res.error || "Could not load collectors.") + "</td></tr>";
      setText("collectorCount", "Unavailable");
      return;
    }
    var collectors = res.collectors || [];
    setText("collectorCount", collectors.length + (collectors.length === 1 ? " collector" : " collectors"));
    setText("statCollectors", collectors.length);
    if (!collectors.length) {
      list.innerHTML = '<tr><td colspan="4" class="muted">No waste collectors have accounts yet.</td></tr>';
      return;
    }
    list.innerHTML = collectors.map(function (collector) {
      var openJobs = Number(collector.openJobs || 0);
      return "<tr><td>" + esc(collector.fullName) + "</td><td>" + esc(collector.barangay || "Unassigned") +
        "</td><td>" + openJobs + "</td><td><span class='status-tag " + (openJobs === 0 ? "available" : "assigned") +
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

  function buildActions(r, collectors) {
    var actions = "";
    if (user.role === "BarangayOfficial" && r.type === "regular" && r.barangayStatus === "pending") {
      actions += '<input class="remark-input" data-remark-for="' + r.id + '" placeholder="Remark (required to reject)">';
      actions += '<label class="confirm-location"><input type="checkbox" data-confirm-pin="' + r.id + '"> I confirm the pinned collection location</label>';
      actions += '<button class="btn btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="approved">Approve location</button>';
      actions += '<button class="btn btn-light btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="rejected">Reject</button>';
    }
    if (user.role === "Staff" && r.stage === 0 && !r.cancelled && r.staffStatus !== "rejected") {
      actions += '<input class="remark-input" data-remark-for="' + r.id + '" placeholder="Verification remark">';
      actions += '<button class="btn btn-small" data-act="verify" data-id="' + r.id + '" data-decision="approved">Approve</button>';
      actions += '<button class="btn btn-light btn-small" data-act="verify" data-id="' + r.id + '" data-decision="needs_info">Need info</button>';
      actions += '<button class="btn btn-light btn-small" data-act="verify" data-id="' + r.id + '" data-decision="rejected">Reject</button>';
    }
    if (user.role === "Staff" && r.stage === 1 && !r.cancelled) {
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
      '<p class="req-meta">' + esc(r.wasteType) + " · " + esc(r.bags) + " bag(s)</p>" +
      '<p class="req-meta">' + esc(r.date) + " · " + esc(r.time) + "</p>" +
      (r.pinLabel ? '<p class="req-meta">' + esc(r.pinLabel) + "</p>" : "") +
      (r.lat != null && r.lng != null ? '<p><a class="text-link" href="https://www.openstreetmap.org/?mlat=' + encodeURIComponent(r.lat) + '&mlon=' + encodeURIComponent(r.lng) + '" target="_blank" rel="noopener">View pinned location</a></p>' : "") +
      (r.staffRemark ? '<p class="req-meta">Remark: ' + esc(r.staffRemark) + "</p>" : "") +
      (r.failedReason ? '<p class="req-meta">Failed: ' + esc(r.failedReason) + "</p>" : "") +
      "</div></div>" +
      stageTrack(r.stage, r.cancelled || r.failed) +
      '<div class="pill-row">' + pills + "</div>" +
      (actions ? '<div class="action-row">' + actions + "</div>" : "") +
      "</article>";
  }

  async function loadRequests() {
    if (!listEl) return;
    showLoading(listEl);
    var res = await WWApi.api("/api/requests");
    if (!res.ok) {
      listEl.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      setPanelCount("requestCount", 0, "request", "requests");
      return;
    }
    latestRequests = res.requests || [];
    updateStats(latestRequests);
    setPanelCount("requestCount", latestRequests.length, "request", "requests");

    var collectors = [];
    if (user.role === "Staff") {
      var c = await WWApi.api("/api/collectors");
      collectors = c.ok ? c.collectors : [];
    }

    if (!latestRequests.length) {
      listEl.innerHTML = "<div class='empty-state'>No requests yet. Quiet day in Minglanilla.</div>";
      return;
    }

    var actionable = [];
    var rest = [];
    latestRequests.forEach(function (r) {
      if (buildActions(r, collectors)) actionable.push(r);
      else rest.push(r);
    });
    setPagedContent(listEl, actionable.concat(rest), function (r) {
      return renderRequestCard(r, collectors);
    }, "requests");
  }

  async function loadReports() {
    if (!reportEl) return;
    if (!["PurokHead", "BarangayOfficial", "Staff"].includes(user.role)) return;
    showLoading(reportEl);
    var res = await WWApi.api("/api/reports/disposal");
    if (!res.ok) {
      reportEl.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      setPanelCount("reportCount", 0, "report", "reports");
      return;
    }
    var reports = res.reports || [];
    setPanelCount("reportCount", reports.length, "report", "reports");
    if (!reports.length) {
      reportEl.innerHTML = "<div class='empty-state'>No disposal reports yet.</div>";
      return;
    }
    setPagedContent(reportEl, reports, function (r) {
      var actions = "";
      if (user.role === "Staff" || user.role === "BarangayOfficial") {
        actions =
          '<div class="action-row">' +
          '<input class="remark-input" data-report-note="' + esc(r.id) + '" placeholder="Review note / resolution">' +
          '<button class="btn btn-small" data-report-act="reviewing" data-id="' + esc(r.id) + '">Reviewing</button>' +
          '<button class="btn btn-light btn-small" data-report-act="referred" data-id="' + esc(r.id) + '">Refer</button>' +
          '<button class="btn btn-small" data-report-act="resolved" data-id="' + esc(r.id) + '">Resolve</button>' +
          "</div>";
      }
      return '<article class="req-card' + (actions ? " has-action" : "") + '"><h3>' + esc(r.reportType) + "</h3>" +
        '<p class="req-meta">' + esc(r.place) + "</p>" +
        '<p class="req-meta">' + esc(r.details || "No extra details") + "</p>" +
        '<div class="pill-row">' +
        '<span class="soft-pill ' + (r.status === "resolved" ? "ok" : r.status === "reviewing" ? "info" : "warn") + '">' +
        esc(r.status || "open") + "</span>" +
        (r.recurring ? '<span class="soft-pill danger">Recurring (' + esc(r.nearbyCount) + ")</span>" : "") +
        "</div>" +
        (r.photoUrl ? '<p><a class="text-link" href="' + esc(r.photoUrl) + '" target="_blank" rel="noopener">View photo</a></p>' : "") +
        (r.lat != null && r.lng != null ? '<p><a class="text-link" href="https://www.openstreetmap.org/?mlat=' + encodeURIComponent(r.lat) + '&mlon=' + encodeURIComponent(r.lng) + '" target="_blank" rel="noopener">View report location</a></p>' : "") +
        (r.reviewNote ? '<p class="req-meta">Note: ' + esc(r.reviewNote) + "</p>" : "") +
        actions +
        "</article>";
    }, "reports");
  }

  async function loadSchedules() {
    var list = document.getElementById("scheduleList");
    if (!list || user.role !== "Staff") return;
    var res = await WWApi.api("/api/schedules");
    if (!res.ok) {
      list.innerHTML = "<div class='empty-state'>" + esc(res.error) + "</div>";
      return;
    }
    var schedules = (res.schedules || []).filter(function (s) { return s.active; });
    setPanelCount("scheduleCount", schedules.length, "active day", "active days");
    if (!schedules.length) {
      list.innerHTML = "<div class='empty-state'>No active schedules yet. Add the first official collection day.</div>";
      return;
    }
    setPagedContent(list, schedules, function (s) {
      return '<div class="schedule-row">' +
        "<div><h3>" + esc(s.dayOfWeek) + " · " + esc(s.area) + "</h3>" +
        '<p class="req-meta">' + esc(s.wasteCategory) + " · " + esc(s.timeWindow) + "</p>" +
        (s.notes ? "<p>" + esc(s.notes) + "</p>" : "") +
        "</div>" +
        '<button class="btn btn-light btn-small" data-sched-deactivate="' + esc(s.id) + '">Deactivate</button>' +
        "</div>";
    }, "schedules");
  }

  async function loadOpsMap() {
    var el = document.getElementById("opsMap");
    if (!el || typeof WWMap === "undefined") return;
    var res = await WWApi.api("/api/ops/map");
    if (!res.ok) return;

    WWMap.ready(function () {
      if (!opsMapApi) {
        opsMapApi = WWMap.createPinMap({
          el: "opsMap",
          interactive: false,
          zoom: 14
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

      (res.pickups || []).forEach(function (p) {
        if (p.lat == null || p.lng == null) return;
        var m = L.marker([p.lat, p.lng], {
          icon: colorIcon(p.overdue ? "#C97A72" : "#2F6B4F")
        }).bindPopup(
          "<b>#" + esc(p.code) + "</b><br>" + esc(p.statusLabel) + "<br>" + esc(p.wasteType) +
          (p.pinLabel ? "<br>" + esc(p.pinLabel) : "")
        );
        opsLayer.addLayer(m);
        group.push(m.getLatLng());
      });

      (res.reports || []).forEach(function (r) {
        if (r.lat == null || r.lng == null) return;
        var m = L.marker([r.lat, r.lng], { icon: colorIcon("#C9A227") }).bindPopup(
          "<b>" + esc(r.reportType) + "</b><br>" + esc(r.place) +
          (r.recurring ? "<br>Recurring issue" : "")
        );
        opsLayer.addLayer(m);
        group.push(m.getLatLng());
      });

      (res.collectionPoints || []).forEach(function (p) {
        var m = L.marker([p.lat, p.lng], { icon: colorIcon("#3A6EA5") }).bindPopup(
          "<b>" + esc(p.title) + "</b><br>" + esc(p.scheduleNote || "")
        );
        opsLayer.addLayer(m);
        group.push(m.getLatLng());
      });

      if (group.length) map.fitBounds(L.latLngBounds(group).pad(0.2));
      setTimeout(function () { map.invalidateSize(); }, 200);
    });
  }

  if (listEl) {
    listEl.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-act]");
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      var act = btn.getAttribute("data-act");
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

      if (act === "barangay") {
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

  var scheduleForm = document.getElementById("scheduleForm");
  if (scheduleForm) {
    scheduleForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var submitBtn = scheduleForm.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Saving…"; }
      var result = await WWApi.api("/api/schedules", {
        method: "POST",
        body: {
          area: document.getElementById("schedArea").value,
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
    scheduleList.addEventListener("click", async function (e) {
      var btn = e.target.closest("[data-sched-deactivate]");
      if (!btn) return;
      var id = btn.getAttribute("data-sched-deactivate");
      var result = await WWApi.api("/api/schedules/" + id, { method: "DELETE" });
      showToast(result.ok ? "Schedule deactivated" : (result.error || "Failed"));
      if (result.ok) loadSchedules();
    });
  }

  var regularForm = document.getElementById("regularForm");
  if (regularForm) {
    var pin = { lat: null, lng: null };
    var dateInput = document.getElementById("date");
    if (dateInput) {
      var d = new Date();
      d.setDate(d.getDate() + 1);
      dateInput.min = d.toISOString().slice(0, 10);
      dateInput.value = dateInput.min;
    }
    if (typeof WWMap !== "undefined") {
      WWMap.ready(function () {
        WWMap.createPinMap({
          el: "pinMap",
          onPin: function (p) { pin = p; }
        });
      });
    }
    regularForm.addEventListener("submit", async function (e) {
      e.preventDefault();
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
          bags: Number(document.getElementById("bags").value || 10),
          date: document.getElementById("date").value,
          time: document.getElementById("time").value,
          note: document.getElementById("note").value,
          lat: pin.lat,
          lng: pin.lng,
          pinLabel: document.getElementById("pinLabel").value || "Purok collection point"
        }
      });
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = "Send to barangay"; }
      showToast(result.ok ? "Regular request sent to barangay" : (result.error || "Failed"));
      if (result.ok) {
        regularForm.reset();
        if (dateInput) dateInput.value = dateInput.min;
        loadRequests();
        loadDashboardStats();
        loadRecentRequests();
      }
    });
  }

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
      if (result.ok) scatteredForm.reset();
    });
  }

  loadRequests();
  loadReports();
  loadDashboardStats();
  loadSchedules();
  loadOpsMap();
  loadCollectors();
  loadRecentRequests();
})();
