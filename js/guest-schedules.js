(function () {
  "use strict";

  var state = { schedules: [], categories: [], pins: [], map: null };
  var dayOrder = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };
  var scheduleBoard = document.getElementById("scheduleBoard");
  var areaFilter = document.getElementById("areaFilter");
  var categoryFilter = document.getElementById("categoryFilter");
  var searchInput = document.getElementById("scheduleSearch");
  var loadStatus = document.getElementById("loadStatus");
  var loadStatusText = document.getElementById("loadStatusText");
  var retryButton = document.getElementById("retryButton");

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showMessage(element, message) {
    element.innerHTML = '<p class="empty-state">' + esc(message) + "</p>";
  }

  function fillFilter(select, values, firstLabel) {
    var selected = select.value;
    select.innerHTML = '<option value="">' + esc(firstLabel) + "</option>";
    values.forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    });
    if (values.indexOf(selected) !== -1) select.value = selected;
  }

  function renderSchedules() {
    var area = areaFilter.value.trim().toLowerCase();
    var category = categoryFilter.value.trim().toLowerCase();
    var query = searchInput.value.trim().toLowerCase();
    var filtered = state.schedules.filter(function (item) {
      var matchesArea = !area || String(item.area || "").toLowerCase() === area;
      var matchesCategory = !category || String(item.wasteCategory || "").toLowerCase() === category;
      var text = [item.dayOfWeek, item.area, item.wasteCategory, item.timeWindow, item.notes].join(" ").toLowerCase();
      return matchesArea && matchesCategory && (!query || text.indexOf(query) !== -1);
    }).sort(function (a, b) {
      return (dayOrder[a.dayOfWeek] || 8) - (dayOrder[b.dayOfWeek] || 8) ||
        String(a.area || "").localeCompare(String(b.area || ""));
    });

    document.getElementById("resultCount").textContent =
      filtered.length + (filtered.length === 1 ? " schedule" : " schedules");

    if (!filtered.length) {
      showMessage(scheduleBoard, state.schedules.length
        ? "No schedules match these filters. Try clearing one or more filters."
        : "There are no active collection schedules to show right now.");
      return;
    }

    scheduleBoard.innerHTML = filtered.map(function (item) {
      return '<article class="schedule-card">' +
        '<div class="schedule-day"><span>Pickup day</span><b>' + esc(item.dayOfWeek || "TBA") + "</b></div>" +
        '<div class="schedule-details"><h3>' + esc(item.area || "Collection area") + "</h3>" +
        '<div class="schedule-meta"><span class="category-pill">' + esc(item.wasteCategory || "Waste collection") + "</span>" +
        '<span>' + esc(item.timeWindow || "Time to be confirmed") + "</span></div>" +
        (item.notes ? '<p class="schedule-note">' + esc(item.notes) + "</p>" : "") +
        "</div></article>";
    }).join("");
  }

  function renderCategories(categories) {
    var list = document.getElementById("categoryList");
    if (!categories.length) {
      showMessage(list, "Waste categories are not available right now.");
      return;
    }
    list.innerHTML = categories.map(function (item) {
      return '<article class="category-item"><h3>' + esc(item.id) + "</h3><p>" +
        esc(item.examples) + "</p></article>";
    }).join("");
    fillFilter(categoryFilter, categories.map(function (item) { return item.id; }), "All waste types");
  }

  function renderPins(pins) {
    var list = document.getElementById("pinCards");
    if (!pins.length) {
      showMessage(list, "No public collection points have been published yet.");
      document.getElementById("mapFallback").hidden = false;
      document.getElementById("mapFallback").textContent = "No collection point is available to show on the map yet.";
      return;
    }

    list.innerHTML = pins.map(function (pin) {
      var coords = pin.lat != null && pin.lng != null;
      var mapLink = coords
        ? '<a href="https://www.openstreetmap.org/?mlat=' + encodeURIComponent(pin.lat) + "&mlon=" + encodeURIComponent(pin.lng) +
          '" target="_blank" rel="noopener">Open larger map</a>'
        : "";
      return '<article class="pin-item"><h3>' + esc(pin.title || "Collection point") + "</h3>" +
        '<p>' + esc(pin.scheduleNote || pin.description || "Published collection point") + "</p>" +
        (pin.barangay ? '<p>' + esc(pin.barangay) + "</p>" : "") + mapLink + "</article>";
    }).join("");

    if (state.map || typeof WWMap === "undefined") return;
    WWMap.ready(function () {
      try {
        if (!state.map) {
          state.map = WWMap.createPinMap({ el: "guestMap", interactive: false, pins: pins });
        }
        if (state.map) document.getElementById("mapFallback").hidden = true;
      } catch (_) {
        document.getElementById("mapFallback").hidden = false;
      }
    }, function () {
      document.getElementById("mapFallback").hidden = false;
      document.getElementById("mapFallback").textContent = "The map service is unavailable. Use the collection point details below.";
    });
  }

  function renderGuidelines(guidelines) {
    var list = document.getElementById("guideList");
    if (!guidelines.length) {
      showMessage(list, "Pickup guidance is not available right now.");
      return;
    }
    list.innerHTML = guidelines.map(function (item) {
      return '<div class="guideline-item"><span class="guideline-check" aria-hidden="true">✓</span><span><b>' +
        esc(item.title) + "</b> — " + esc(item.text) + "</span></div>";
    }).join("");
  }

  function renderAnnouncements(announcements) {
    var list = document.getElementById("newsList");
    if (!announcements.length) {
      showMessage(list, "There are no community announcements right now.");
      return;
    }
    list.innerHTML = announcements.map(function (item) {
      return '<article class="announcement-item"><div class="announcement-date"><b>' + esc(item.day || "•") +
        '</b><span>' + esc(item.month || "") + "</span></div><div><h3>" + esc(item.title) +
        "</h3><p>" + esc(item.body) + "</p></div></article>";
    }).join("");
  }

  async function loadBoard() {
    retryButton.disabled = true;
    retryButton.textContent = "Loading…";
    var results = await Promise.all([
      WWApi.api("/api/public/schedules"),
      WWApi.api("/api/public/pins"),
      WWApi.api("/api/public/guidelines"),
      WWApi.api("/api/public/announcements")
    ]);

    var failures = [];
    var scheduleResult = results[0];
    if (scheduleResult.ok) {
      state.schedules = scheduleResult.schedules || [];
      state.categories = scheduleResult.categories || [];
      var areas = Array.from(new Set(state.schedules.map(function (item) { return item.area; }).filter(Boolean)));
      areas.sort(function (a, b) { return a.localeCompare(b); });
      fillFilter(areaFilter, areas, "All areas");
      renderCategories(state.categories);
      renderSchedules();
    } else {
      failures.push("collection schedules");
      showMessage(scheduleBoard, scheduleResult.error || "Collection schedules could not be loaded.");
      document.getElementById("resultCount").textContent = "Unavailable";
    }

    if (results[1].ok) {
      state.pins = results[1].pins || [];
      renderPins(state.pins);
    } else {
      failures.push("collection points");
      showMessage(document.getElementById("pinCards"), results[1].error || "Collection points could not be loaded.");
      document.getElementById("mapFallback").hidden = false;
      document.getElementById("mapFallback").textContent = "Collection points could not be loaded.";
    }

    if (results[2].ok) renderGuidelines(results[2].guidelines || []);
    else { failures.push("pickup guidance"); showMessage(document.getElementById("guideList"), results[2].error || "Pickup guidance could not be loaded."); }

    if (results[3].ok) renderAnnouncements(results[3].announcements || []);
    else { failures.push("announcements"); showMessage(document.getElementById("newsList"), results[3].error || "Announcements could not be loaded."); }

    loadStatus.hidden = failures.length === 0;
    if (failures.length) {
      loadStatusText.textContent = "Some board information could not load: " + failures.join(", ") + ".";
    }
    retryButton.disabled = false;
    retryButton.textContent = "Try again";
  }

  areaFilter.addEventListener("change", renderSchedules);
  categoryFilter.addEventListener("change", renderSchedules);
  searchInput.addEventListener("input", renderSchedules);
  retryButton.addEventListener("click", loadBoard);
  loadBoard();
})();
