/* [FILE] Admin management desk: overview, resident special pickups & payments,
   users & roles, role requests, announcements. */
(function () {
  var user = WWApi.getUser();
  if (!user || !WWApi.getToken()) {
    location.replace("../html/login.html");
    return;
  }
  if (user.role !== "Admin") {
    location.replace(WWApi.homeForRole(user.role));
    return;
  }

  document.querySelectorAll("[data-name]").forEach(function (el) { el.textContent = user.fullName || "System Admin"; });
  document.querySelectorAll("[data-barangay]").forEach(function (el) { el.textContent = user.barangay || "Municipal"; });
  document.querySelectorAll("[data-logout]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      WWApi.logout();
      location.href = "../html/login.html";
    });
  });

  var toast = document.getElementById("toast");
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    setTimeout(function () { toast.classList.remove("show"); }, 2600);
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function stageLabel(r) {
    if (r.statusLabel) return r.statusLabel;
    if (r.cancelled) return "Cancelled";
    if (r.failed) return "Failed";
    return ["Sent", "Verified", "Assigned", "On the way", "Collected"][r.stage] || ("Stage " + r.stage);
  }

  function formatPhp(n) {
    return "₱" + Number(n || 0).toLocaleString("en-PH");
  }

  /* 1. Admin Overview */
  async function loadOverview() {
    var box = document.getElementById("adminOverview");
    if (!box) return;
    var res = await WWApi.api("/api/admin/overview");
    if (!res.ok || !res.overview) return;
    var o = res.overview;
    var set = function (id, val) {
      var el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set("statUsers", o.totalUsers);
    set("statSpecial", o.specialTotal);
    set("statRevenue", formatPhp(o.revenuePhp));
    set("statUnpaid", o.specialUnpaid);
    set("statRoleReq", o.pendingRoles);
    set("statOpenReports", o.openReports);

    var roleBox = document.getElementById("roleBreakdown");
    if (roleBox) {
      var roles = ["Resident", "PurokHead", "BarangayOfficial", "Staff", "Collector", "Admin"];
      roleBox.innerHTML = roles.map(function (role) {
        return '<div class="stat-card"><strong>' + (o.usersByRole[role] || 0) + "</strong><span>" + esc(role) + "</span></div>";
      }).join("");
    }
  }

  /* 2. Resident Special Pickups & Payments */
  var specialView = "all";
  var specialMapApi = null;
  var specialLayer = null;
  var cachedCollectors = [];

  async function loadSpecialPickups() {
    var listEl = document.getElementById("specialList");
    if (!listEl) return;
    var results = await Promise.all([
      WWApi.api("/api/admin/special-pickups"),
      WWApi.api("/api/collectors")
    ]);
    var res = results[0];
    if (results[1] && results[1].ok) cachedCollectors = results[1].collectors || [];
    if (!res.ok) {
      listEl.innerHTML = '<div class="empty-state">' + esc(res.error || "Could not load special pickups.") + "</div>";
      return;
    }

    var all = res.requests || [];
    var paidCount = 0;
    var unpaidCount = 0;
    var paidSum = 0;
    all.forEach(function (r) {
      if (r.feePaid) { paidCount++; paidSum += Number(r.feeAmount || 0); }
      else if (!r.cancelled && !r.failed) { unpaidCount++; }
    });
    var set = function (id, val) { var el = document.getElementById(id); if (el) el.textContent = val; };
    set("spTotal", all.length);
    set("spPaid", paidCount);
    set("spUnpaid", unpaidCount);
    set("spRevenue", formatPhp(paidSum));

    var filtered = all.filter(function (r) {
      if (specialView === "paid") return r.feePaid;
      if (specialView === "unpaid") return !r.feePaid && !r.cancelled && !r.failed;
      if (specialView === "open") return !r.cancelled && !r.failed && r.stage < 4;
      if (specialView === "done") return r.stage >= 4 || r.cancelled || r.failed;
      return true;
    });

    paintSpecialMap(filtered);

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state">No special pickup requests match this filter.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (r) {
      var payPill = r.feePaid
        ? '<span class="soft-pill ok">Paid ' + formatPhp(r.feeAmount) + (r.paymentMethod ? " · " + esc(r.paymentMethod) : "") + "</span>"
        : '<span class="soft-pill warn">' + (r.paymentMethod === "cash" ? "Cash on pickup · Unpaid " : "Unpaid · ") + formatPhp(r.feeAmount) + "</span>";
      var stagePill = '<span class="soft-pill ' + (r.stage >= 4 ? "ok" : r.cancelled || r.failed ? "danger" : "info") + '">' + esc(stageLabel(r)) + "</span>";
      var collectorName = r.collector && r.collector.fullName ? r.collector.fullName : "Unassigned";

      var actions = "";
      if (r.lat != null && r.lng != null) {
        actions += '<button class="btn btn-light btn-small" type="button" data-sp-act="focus" data-lat="' + r.lat + '" data-lng="' + r.lng + '" data-code="' + esc(r.code) + '" data-label="' + esc(r.pinLabel || r.requesterName || "") + '">View on map</button>';
      }
      if (!r.feePaid && !r.cancelled && !r.failed) {
        actions += '<button class="btn btn-small" type="button" data-sp-act="mark-paid" data-id="' + r.id + '">Confirm payment</button>';
      }
      if ((r.feePaid || r.paymentMethod === "cash") && r.stage === 0 && !r.cancelled && !r.failed) {
        actions += '<button class="btn btn-small" type="button" data-sp-act="verify" data-id="' + r.id + '">Verify pickup</button>';
      }
      if (r.stage === 1 && !r.cancelled && !r.failed && cachedCollectors.length) {
        actions += '<select data-sp-collector="' + r.id + '" aria-label="Choose collector"><option value="">Choose collector</option>' +
          cachedCollectors.map(function (c) {
            return '<option value="' + c.id + '">' + esc(c.fullName) + " (" + (c.openJobs || 0) + " open)</option>";
          }).join("") +
          "</select>";
        actions += '<button class="btn btn-small" type="button" data-sp-act="assign" data-id="' + r.id + '">Assign</button>';
      }

      return '<article class="sp-card">' +
        '<div class="sp-card-top">' +
          '<div class="sp-card-who">' +
            '<div class="sp-card-title">' +
              '<span class="sp-code">#' + esc(r.code) + '</span>' +
              '<h3>' + esc(r.requesterName || "Resident") + '</h3>' +
            '</div>' +
            '<p class="sp-sub">' + esc(r.requesterEmail || r.requesterPhone || "No contact") +
            (r.requesterBarangay ? " &middot; " + esc(r.requesterBarangay) : "") + '</p>' +
          '</div>' +
          '<div class="sp-card-pills">' + payPill + stagePill + '</div>' +
        '</div>' +
        '<div class="sp-card-grid">' +
          '<div class="sp-field"><span>Waste &amp; Load</span><strong>' + esc(r.wasteType) + ' &middot; ' + esc(r.bags) + ' bag(s)</strong></div>' +
          '<div class="sp-field"><span>Schedule</span><strong>' + esc(r.date) + ' &middot; ' + esc(r.time) + '</strong></div>' +
          '<div class="sp-field"><span>Location</span><strong>' + esc(r.pinLabel || r.requesterBarangay || "Minglanilla, Cebu") + '</strong></div>' +
          '<div class="sp-field"><span>Collector' + (r.paymentSession ? ' &amp; Ref' : '') + '</span><strong>' + esc(collectorName) + (r.paymentSession ? ' &middot; ' + esc(r.paymentSession) : '') + '</strong></div>' +
        '</div>' +
        (r.note ? '<div class="sp-card-note"><span>Note</span><p>' + esc(r.note) + '</p></div>' : '') +
        (actions ? '<div class="sp-card-actions">' + actions + '</div>' : '') +
      '</article>';
    }).join("");
  }

  function paintSpecialMap(rows) {
    var mapEl = document.getElementById("opsMap");
    if (!mapEl || typeof WWMap === "undefined") return;
    WWMap.ready(function () {
      if (!specialMapApi) {
        specialMapApi = WWMap.createPinMap({
          el: "opsMap",
          interactive: false,
          zoom: 14,
          darkBase: true,
          placeLabels: true,
          showAttribution: false
        });
      }
      var map = specialMapApi.map;
      if (specialLayer) map.removeLayer(specialLayer);
      specialLayer = L.layerGroup().addTo(map);
      var group = [];
      rows.forEach(function (r) {
        if (r.lat == null || r.lng == null) return;
        var color = r.feePaid ? "#2ECC71" : "#E74C3C";
        var icon = L.divIcon({
          className: "",
          html: '<div style="width:14px;height:14px;border-radius:50%;background:' + color + ';border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>',
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        });
        var m = L.marker([r.lat, r.lng], { icon: icon }).bindPopup(
          "<b>#" + esc(r.code) + " · " + esc(r.requesterName || "Resident") + "</b><br>" +
          (r.feePaid ? "Paid " : "Unpaid ") + formatPhp(r.feeAmount) +
          (r.pinLabel ? "<br>" + esc(r.pinLabel) : "")
        );
        specialLayer.addLayer(m);
        group.push(m.getLatLng());
      });
      if (group.length) map.fitBounds(L.latLngBounds(group).pad(0.2));
      setTimeout(function () { map.invalidateSize(); }, 80);
    });
  }

  document.querySelectorAll("[data-special-view]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      specialView = btn.getAttribute("data-special-view") || "all";
      document.querySelectorAll("[data-special-view]").forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
      loadSpecialPickups();
    });
  });

  var specialList = document.getElementById("specialList");
  if (specialList) {
    specialList.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-sp-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-sp-act");
      var id = btn.getAttribute("data-id");

      if (act === "focus") {
        var lat = Number(btn.getAttribute("data-lat"));
        var lng = Number(btn.getAttribute("data-lng"));
        var code = btn.getAttribute("data-code") || "";
        var lbl = btn.getAttribute("data-label") || "";
        var mapEl = document.getElementById("opsMap");
        if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        if (specialMapApi && specialMapApi.map && Number.isFinite(lat) && Number.isFinite(lng)) {
          specialMapApi.map.setView([lat, lng], 16, { animate: true });
          L.popup().setLatLng([lat, lng]).setContent("<b>#" + esc(code) + "</b>" + (lbl ? "<br>" + esc(lbl) : "")).openOn(specialMapApi.map);
        }
        return;
      }

      btn.disabled = true;
      var res = null;
      if (act === "mark-paid") {
        res = await WWApi.api("/api/admin/special-pickups/" + id + "/mark-paid", {
          method: "POST",
          body: { method: "Admin verified" }
        });
      } else if (act === "verify") {
        res = await WWApi.api("/api/requests/" + id + "/verify", {
          method: "POST",
          body: { decision: "approved", remark: "Verified by Admin" }
        });
      } else if (act === "assign") {
        var sel = document.querySelector('[data-sp-collector="' + id + '"]');
        res = await WWApi.api("/api/requests/" + id + "/assign", {
          method: "POST",
          body: { collectorId: sel ? sel.value : "" }
        });
      }
      btn.disabled = false;
      if (!res || !res.ok) showToast((res && res.error) || "Action failed");
      else {
        showToast("Updated successfully");
        loadSpecialPickups();
      }
    });
  }

  /* 3. Users & Roles Management */
  var allUsers = [];
  var roleFilter = "all";

  async function loadUsers() {
    var listEl = document.getElementById("adminUserList");
    if (!listEl) return;
    var res = await WWApi.api("/api/admin/users");
    if (!res.ok) {
      listEl.innerHTML = '<div class="empty-state">' + esc(res.error || "Could not load users.") + "</div>";
      return;
    }
    allUsers = res.users || [];
    renderUsers();
  }

  function renderUsers() {
    var listEl = document.getElementById("adminUserList");
    if (!listEl) return;
    var qEl = document.getElementById("userSearch");
    var q = qEl ? qEl.value.trim().toLowerCase() : "";
    var filtered = allUsers.filter(function (u) {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        String(u.fullName || "").toLowerCase().indexOf(q) !== -1 ||
        String(u.email || "").toLowerCase().indexOf(q) !== -1 ||
        String(u.barangay || "").toLowerCase().indexOf(q) !== -1 ||
        String(u.role || "").toLowerCase().indexOf(q) !== -1
      );
    });
    var cnt = document.getElementById("userCount");
    if (cnt) cnt.textContent = filtered.length + " user" + (filtered.length === 1 ? "" : "s");

    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state">No users match this filter.</div>';
      return;
    }

    var roles = ["Resident", "PurokHead", "BarangayOfficial", "Staff", "Collector", "Admin"];
    listEl.innerHTML = filtered.map(function (u) {
      var opts = roles.map(function (r) {
        return '<option value="' + r + '"' + (u.role === r ? " selected" : "") + ">" + r + "</option>";
      }).join("");
      var initials = String(u.fullName || "U").trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join("") || "U";
      return '<article class="usr-card">' +
        '<div class="usr-card-top">' +
          '<div class="usr-who">' +
            '<span class="usr-avatar" aria-hidden="true">' + esc(initials) + '</span>' +
            '<div class="usr-info">' +
              '<h3>' + esc(u.fullName) + '</h3>' +
              '<p class="usr-meta">' + esc(u.email || "No email") + (u.phone ? " &middot; " + esc(u.phone) : "") + '</p>' +
              '<p class="usr-meta usr-loc">' + esc(u.barangay || "Unassigned") + (u.address ? " &middot; " + esc(u.address) : "") + '</p>' +
            '</div>' +
          '</div>' +
          '<span class="soft-pill info">' + esc(u.role) + '</span>' +
        '</div>' +
        '<div class="usr-card-controls">' +
          '<div class="usr-ctrl"><span>Role</span><select data-user-role="' + u.id + '" aria-label="Role">' + opts + '</select></div>' +
          '<label class="usr-ctrl"><span>Barangay</span><input data-user-brgy="' + u.id + '" list="minglanillaBrgyList" value="' + esc(u.barangay || "") + '" placeholder="Barangay"></label>' +
          '<button class="usr-save-btn" type="button" data-user-save="' + u.id + '">Save role</button>' +
        '</div>' +
      '</article>';
    }).join("");
    listEl.querySelectorAll("select[data-user-role]").forEach(mountAdminPick);
  }

  document.querySelectorAll("[data-role-filter]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      roleFilter = btn.getAttribute("data-role-filter") || "all";
      document.querySelectorAll("[data-role-filter]").forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
      renderUsers();
    });
  });

  var userSearch = document.getElementById("userSearch");
  if (userSearch) userSearch.addEventListener("input", renderUsers);

  var userListEl = document.getElementById("adminUserList");
  if (userListEl) {
    userListEl.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-user-save]");
      if (!btn) return;
      var id = btn.getAttribute("data-user-save");
      var roleSel = document.querySelector('[data-user-role="' + id + '"]');
      var brgyIn = document.querySelector('[data-user-brgy="' + id + '"]');
      btn.disabled = true;
      var res = await WWApi.api("/api/admin/users/" + id + "/role", {
        method: "PUT",
        body: {
          role: roleSel ? roleSel.value : undefined,
          barangay: brgyIn ? brgyIn.value.trim() : undefined
        }
      });
      btn.disabled = false;
      if (!res.ok) showToast(res.error || "Could not update user");
      else {
        showToast("User role updated");
        loadUsers();
      }
    });
  }

  var createUserForm = document.getElementById("createUserForm");
  if (createUserForm) {
    createUserForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(createUserForm);
      var res = await WWApi.api("/api/admin/users", {
        method: "POST",
        body: {
          fullName: fd.get("fullName"),
          email: fd.get("email"),
          phone: fd.get("phone"),
          password: fd.get("password"),
          role: fd.get("role"),
          barangay: fd.get("barangay"),
          address: fd.get("address")
        }
      });
      if (!res.ok) {
        showToast(res.error || "Could not create user");
        return;
      }
      createUserForm.reset();
      showToast("User created");
      loadUsers();
    });
  }

  /* 4. Role Change Requests */
  async function loadRoleRequests() {
    var listEl = document.getElementById("roleRequestList");
    if (!listEl) return;
    var res = await WWApi.api("/api/role-change");
    if (!res.ok) {
      listEl.innerHTML = '<div class="empty-state">' + esc(res.error || "Could not load role requests.") + "</div>";
      return;
    }
    var rows = res.requests || [];
    if (!rows.length) {
      listEl.innerHTML = '<div class="empty-state">No role change requests yet.</div>';
      return;
    }
    listEl.innerHTML = rows.map(function (r) {
      var pillClass = r.status === "approved" ? "ok" : r.status === "rejected" ? "danger" : "warn";
      var actions = r.status === "pending"
        ? '<div class="card-actions">' +
            '<button class="btn btn-small" type="button" data-rc-act="approved" data-id="' + r.id + '">Approve role</button>' +
            '<button class="btn btn-light btn-small" type="button" data-rc-act="rejected" data-id="' + r.id + '">Reject</button>' +
          "</div>"
        : "";
      return '<article class="item-card">' +
        '<div class="item-head"><div>' +
          "<h3>" + esc(r.fullName) + " → " + esc(r.wantedRole) + "</h3>" +
          '<p class="item-meta">Current: ' + esc(r.currentRole) + " · " + esc(r.email || "No email") +
          (r.barangay ? " · " + esc(r.barangay) : "") + "</p>" +
          '<p class="item-meta">Reason: ' + esc(r.reason) + "</p>" +
        '</div><div class="pill-row"><span class="soft-pill ' + pillClass + '">' + esc(r.status) + "</span></div></div>" +
        actions +
      "</article>";
    }).join("");
  }

  var roleReqList = document.getElementById("roleRequestList");
  if (roleReqList) {
    roleReqList.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-rc-act]");
      if (!btn) return;
      btn.disabled = true;
      var res = await WWApi.api("/api/role-change/" + btn.getAttribute("data-id") + "/review", {
        method: "POST",
        body: { decision: btn.getAttribute("data-rc-act") }
      });
      btn.disabled = false;
      if (!res.ok) showToast(res.error || "Could not review request");
      else {
        showToast("Role request updated");
        loadRoleRequests();
      }
    });
  }

  /* 5. System Announcements */
  async function loadAnnouncements() {
    var listEl = document.getElementById("announcementList");
    if (!listEl) return;
    var res = await WWApi.api("/api/public/announcements");
    if (!res.ok) return;
    var rows = res.announcements || [];
    if (!rows.length) {
      listEl.innerHTML = '<div class="empty-state">No announcements published yet.</div>';
      return;
    }
    listEl.innerHTML = rows.map(function (a) {
      return '<article class="item-card">' +
        '<div class="item-head"><div>' +
          "<h3>" + esc(a.title) + "</h3>" +
          '<p class="item-meta">' + esc(a.month || "") + " " + esc(a.day || "") + "</p>" +
          "<p>" + esc(a.body) + "</p>" +
        "</div></div>" +
        '<div class="card-actions"><button class="btn btn-light btn-small" type="button" data-ann-del="' + a.id + '">Delete</button></div>' +
      "</article>";
    }).join("");
  }

  var annForm = document.getElementById("announcementForm");
  if (annForm) {
    annForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var fd = new FormData(annForm);
      var res = await WWApi.api("/api/admin/announcements", {
        method: "POST",
        body: { title: fd.get("title"), body: fd.get("body") }
      });
      if (!res.ok) { showToast(res.error || "Could not publish announcement"); return; }
      annForm.reset();
      showToast("Announcement published to all users");
      loadAnnouncements();
    });
  }

  var annList = document.getElementById("announcementList");
  if (annList) {
    annList.addEventListener("click", async function (e) {
      var btn = e.target.closest("button[data-ann-del]");
      if (!btn) return;
      btn.disabled = true;
      var res = await WWApi.api("/api/admin/announcements/" + btn.getAttribute("data-ann-del"), { method: "DELETE" });
      btn.disabled = false;
      if (!res.ok) showToast(res.error || "Could not delete");
      else {
        showToast("Announcement deleted");
        loadAnnouncements();
      }
    });
  }

  /* 6. Live tracker on admin overview */
  var trackMapEl = document.getElementById("deskTrackMap");
  if (trackMapEl && typeof WWMap !== "undefined" && window.WWTrack) {
    WWMap.ready(function () {
      var mapApi = WWMap.createPinMap({
        el: "deskTrackMap",
        interactive: false,
        zoom: 14,
        darkBase: true,
        placeLabels: true,
        showAttribution: false
      });
      if (!mapApi || !mapApi.map) return;
      var ctrl = WWTrack.attach(mapApi.map, {
        statusEl: "deskTrackStatus",
        emptyText: "No collectors are sharing a live route right now."
      });
      var refreshBtn = document.getElementById("deskTrackRefresh");
      var routeBtn = document.getElementById("deskOpenRouteBtn");
      if (refreshBtn) refreshBtn.addEventListener("click", function () { ctrl.refresh(); });
      if (routeBtn) routeBtn.addEventListener("click", function () { ctrl.focusCollector(); });
    });
  }

  /* Custom dark .pick-menu dropdowns for Admin selects */
  function mountAdminPick(sel) {
    if (!sel || sel.dataset.pickMounted === "1") return;
    sel.dataset.pickMounted = "1";
    var wrap = document.createElement("div");
    wrap.className = "pick-menu";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pick-menu-btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    var list = document.createElement("div");
    list.className = "pick-menu-list";
    list.setAttribute("role", "listbox");
    list.hidden = true;

    function sync() {
      var cur = sel.options[sel.selectedIndex];
      btn.textContent = cur ? cur.textContent : "Select";
      list.innerHTML = "";
      Array.prototype.forEach.call(sel.options, function (opt) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "pick-menu-item";
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(opt.value === sel.value));
        item.textContent = opt.textContent;
        item.addEventListener("click", function () {
          sel.value = opt.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          list.hidden = true;
          btn.setAttribute("aria-expanded", "false");
          sync();
        });
        list.appendChild(item);
      });
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var wasHidden = list.hidden;
      document.querySelectorAll(".pick-menu-list").forEach(function (l) { l.hidden = true; });
      document.querySelectorAll(".pick-menu-btn").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
      list.hidden = !wasHidden;
      btn.setAttribute("aria-expanded", String(wasHidden));
    });

    sel.parentNode.insertBefore(wrap, sel);
    sel.hidden = true;
    wrap.appendChild(sel);
    wrap.appendChild(btn);
    wrap.appendChild(list);
    sync();
  }

  if (!document._adminPickOutside) {
    document._adminPickOutside = true;
    document.addEventListener("click", function () {
      document.querySelectorAll(".pick-menu-list").forEach(function (l) { l.hidden = true; });
      document.querySelectorAll(".pick-menu-btn").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
    });
  }

  var cuRoleEl = document.getElementById("cuRole");
  if (cuRoleEl) mountAdminPick(cuRoleEl);

  loadOverview();
  loadSpecialPickups();
  loadUsers();
  loadRoleRequests();
  loadAnnouncements();

  /* Admin sub-page enhancements: live search, status filters, barangay datalist, quick templates */
  function wireAdminSearch(inputId, containerId) {
    var inp = document.getElementById(inputId);
    var box = document.getElementById(containerId);
    if (!inp || !box || inp._wired) return;
    inp._wired = true;
    inp.addEventListener("input", function () {
      var q = (inp.value || "").trim().toLowerCase();
      Array.prototype.forEach.call(box.children, function (card) {
        if (card.classList && card.classList.contains("empty-state")) return;
        card.style.display = (!q || (card.textContent || "").toLowerCase().indexOf(q) !== -1) ? "" : "none";
      });
    });
  }
  wireAdminSearch("adminSpecialSearch", "specialList");
  wireAdminSearch("adminRoleSearch", "roleRequestList");
  wireAdminSearch("adminAnnSearch", "announcementList");

  var brgyDataList = document.getElementById("minglanillaBrgyList");
  if (brgyDataList && Array.isArray(window.MINGLANILLA_PLACES)) {
    brgyDataList.innerHTML = window.MINGLANILLA_PLACES.map(function (b) {
      return '<option value="' + esc(b.name) + '"></option>';
    }).join("");
  }

  var roleTabs = document.getElementById("adminRoleStatusTabs");
  if (roleTabs && !roleTabs._wired) {
    roleTabs._wired = true;
    roleTabs.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-rolereq-status]");
      var box = document.getElementById("roleRequestList");
      if (!btn || !box) return;
      var status = (btn.getAttribute("data-rolereq-status") || "all").toLowerCase();
      roleTabs.querySelectorAll("button[data-rolereq-status]").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      Array.prototype.forEach.call(box.children, function (card) {
        if (card.classList && card.classList.contains("empty-state")) return;
        var txt = (card.textContent || "").toLowerCase();
        var show = status === "all" || txt.indexOf(status) !== -1;
        card.style.display = show ? "" : "none";
      });
    });
  }

  var annTemplates = document.getElementById("adminAnnTemplates");
  if (annTemplates && !annTemplates._wired) {
    annTemplates._wired = true;
    annTemplates.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-ann-title]");
      if (!btn) return;
      var t = document.getElementById("annTitle");
      var b = document.getElementById("annBody");
      if (t) t.value = btn.getAttribute("data-ann-title") || "";
      if (b) b.value = btn.getAttribute("data-ann-body") || "";
      if (t) t.focus();
    });
  }

  setInterval(function () {
    if (document.hidden) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    loadOverview();
    loadSpecialPickups();
    loadRoleRequests();
  }, 20000);
})();
