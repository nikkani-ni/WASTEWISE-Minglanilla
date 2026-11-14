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

  document.querySelectorAll("[data-name]").forEach(function (el) { el.textContent = user.fullName; });
  document.querySelectorAll("[data-role]").forEach(function (el) { el.textContent = user.role; });
  document.querySelectorAll("[data-logout]").forEach(function (el) {
    el.addEventListener("click", function () {
      WWApi.logout();
      location.href = "../html/login.html";
    });
  });

  var listEl = document.getElementById("requestList");
  var reportEl = document.getElementById("reportList");
  var toast = document.getElementById("toast");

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

  async function loadRequests() {
    var res = await WWApi.api("/api/requests");
    if (!res.ok) {
      listEl.innerHTML = "<p class='empty'>" + esc(res.error) + "</p>";
      return;
    }
    var collectors = [];
    if (user.role === "Staff") {
      var c = await WWApi.api("/api/collectors");
      collectors = c.ok ? c.collectors : [];
    }

    if (!res.requests.length) {
      listEl.innerHTML = "<p class='empty'>No requests yet. Nice quiet day!</p>";
      return;
    }

    listEl.innerHTML = res.requests.map(function (r) {
      var actions = "";
      if (user.role === "BarangayOfficial" && r.type === "regular" && r.barangayStatus === "pending") {
        actions += '<button class="btn btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="approved">Approve</button>';
        actions += '<button class="btn btn-light btn-small" data-act="barangay" data-id="' + r.id + '" data-decision="rejected">Reject</button>';
      }
      if (user.role === "Staff" && r.stage === 0 && !r.cancelled) {
        actions += '<button class="btn btn-small" data-act="verify" data-id="' + r.id + '">Verify</button>';
      }
      if (user.role === "Staff" && r.stage === 1) {
        actions += '<select data-collector-for="' + r.id + '"><option value="">Pick collector</option>' +
          collectors.map(function (c) { return '<option value="' + c.id + '">' + esc(c.fullName) + "</option>"; }).join("") +
          '</select><button class="btn btn-small" data-act="assign" data-id="' + r.id + '">Assign</button>';
      }
      if (user.role === "Collector" && r.collectorId === user.id && r.stage === 2) {
        actions += '<button class="btn btn-small" data-act="status" data-id="' + r.id + '" data-stage="3">On the way</button>';
      }
      if (user.role === "Collector" && r.collectorId === user.id && r.stage === 3) {
        actions += '<button class="btn btn-small" data-act="status" data-id="' + r.id + '" data-stage="4">Mark collected</button>';
      }

      return '<div class="card list-card" style="margin-bottom:12px">' +
        "<div class='row-item'><div><b>#" + esc(r.code) + " · " + esc(r.type) + "</b>" +
        "<p>" + esc(r.wasteType) + " · " + esc(r.date) + " · " + esc(r.time) + "</p>" +
        "<p>Stage " + r.stage + (r.cancelled ? " · cancelled" : "") +
        (r.type === "special" ? " · " + (r.feePaid ? "paid" : "unpaid") : "") +
        (r.type === "regular" ? " · barangay: " + esc(r.barangayStatus) : "") +
        "</p></div></div>" +
        (actions ? '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">' + actions + "</div>" : "") +
        "</div>";
    }).join("");
  }

  async function loadReports() {
    if (!reportEl) return;
    if (!["PurokHead", "BarangayOfficial", "Staff"].includes(user.role)) return;
    var res = await WWApi.api("/api/reports/disposal");
    if (!res.ok) {
      reportEl.innerHTML = "<p class='empty'>" + esc(res.error) + "</p>";
      return;
    }
    if (!res.reports.length) {
      reportEl.innerHTML = "<p class='empty'>No disposal reports yet.</p>";
      return;
    }
    reportEl.innerHTML = res.reports.map(function (r) {
      return '<div class="card" style="margin-bottom:10px"><b>' + esc(r.reportType) + "</b>" +
        "<p>" + esc(r.place) + "</p><p class='muted'>" + esc(r.details || "") + "</p>" +
        (r.photoUrl ? '<p><a class="text-link" href="' + esc(r.photoUrl) + '" target="_blank">Photo</a></p>' : "") +
        "</div>";
    }).join("");
  }

  listEl.addEventListener("click", async function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var id = btn.getAttribute("data-id");
    var act = btn.getAttribute("data-act");
    var result;
    if (act === "barangay") {
      result = await WWApi.api("/api/requests/" + id + "/barangay-review", {
        method: "POST",
        body: { decision: btn.getAttribute("data-decision") }
      });
    } else if (act === "verify") {
      result = await WWApi.api("/api/requests/" + id + "/verify", { method: "POST", body: {} });
    } else if (act === "assign") {
      var sel = document.querySelector('[data-collector-for="' + id + '"]');
      result = await WWApi.api("/api/requests/" + id + "/assign", {
        method: "POST",
        body: { collectorId: sel ? sel.value : "" }
      });
    } else if (act === "status") {
      result = await WWApi.api("/api/requests/" + id + "/status", {
        method: "POST",
        body: { stage: Number(btn.getAttribute("data-stage")) }
      });
    }
    if (!result || !result.ok) showToast((result && result.error) || "Action failed");
    else {
      showToast("Updated!");
      loadRequests();
    }
  });

  var regularForm = document.getElementById("regularForm");
  if (regularForm) {
    var pin = { lat: null, lng: null };
    WWMap.ready(function () {
      WWMap.createPinMap({
        el: "pinMap",
        onPin: function (p) { pin = p; }
      });
    });
    regularForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      if (!pin.lat) {
        showToast("Tap the map to pin the spot first");
        return;
      }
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
      showToast(result.ok ? "Regular request sent to barangay" : (result.error || "Failed"));
      if (result.ok) {
        regularForm.reset();
        loadRequests();
      }
    });
  }

  var scatteredForm = document.getElementById("scatteredForm");
  if (scatteredForm) {
    scatteredForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      var form = new FormData(scatteredForm);
      var result = await WWApi.api("/api/reports/scattered", { method: "POST", body: form });
      showToast(result.ok ? "Scattered waste reported" : (result.error || "Failed"));
      if (result.ok) scatteredForm.reset();
    });
  }

  loadRequests();
  loadReports();
})();
