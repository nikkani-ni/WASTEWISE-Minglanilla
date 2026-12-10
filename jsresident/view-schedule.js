(function () {
  var list = document.getElementById("scheduleList");
  var search = document.getElementById("scheduleSearch");
  var barangayPick = document.getElementById("barangayPick");
  var places = window.MINGLANILLA_PLACES || [];
  var schedules = [];

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function mentions(text, name) {
    var hay = String(text || "").toLowerCase();
    var needle = String(name || "").toLowerCase();
    if (!needle) return false;
    var index = hay.indexOf(needle);
    while (index !== -1) {
      var after = hay.charAt(index + needle.length);
      if (!after || !/[a-z0-9]/.test(after)) return true;
      index = hay.indexOf(needle, index + 1);
    }
    return false;
  }

  function mountPick(select) {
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
      button.textContent = current ? current.textContent : "All barangays";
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
      var open = menu.hidden;
      document.querySelectorAll(".pick-menu-list").forEach(function (node) { node.hidden = true; });
      menu.hidden = !open;
    });
    document.addEventListener("click", function (event) {
      if (!wrap.contains(event.target)) menu.hidden = true;
    });
    select.addEventListener("change", paint);
    select._paintPick = paint;
    paint();
  }

  var pins = [];
  var mapApi = null;
  var selectedSchedule = null;

  function pinLabel(pin) {
    var title = String(pin.title || "Collection point");
    var barangay = String(pin.barangay || "").trim();
    return barangay && title.toLowerCase().indexOf(barangay.toLowerCase()) === -1 ? title + " · " + barangay : title;
  }

  function locationForSchedule(item) {
    var area = String(item.area || "").toLowerCase();
    return pins.find(function (pin) {
      var barangay = String(pin.barangay || "").toLowerCase();
      return barangay && (area.indexOf(barangay) !== -1 || barangay.indexOf(area) !== -1);
    });
  }

  function focusLocation(pinId, schedule) {
    var pin = pins.find(function (item) { return String(item.id) === String(pinId); });
    var status = document.getElementById("mapSelectionStatus");
    selectedSchedule = schedule || null;
    var line = schedule ? [schedule.dayOfWeek, schedule.timeWindow, schedule.area].filter(Boolean).join(" · ") : "";
    if (pin && mapApi && mapApi.focusPin(pin.id, line || undefined)) {
      status.textContent = schedule ? "Selected schedule: " + line : "Selected location: " + pinLabel(pin);
    } else if (status) {
      status.textContent = "This collection location cannot be shown on the map right now.";
    }
    paintPins();
  }

  function paintPins() {
    var cards = document.getElementById("pinCards");
    if (!cards) return;
    if (!pins.length) {
      cards.innerHTML = "<p class=\"schedule-empty\">No public collection points have been published yet.</p>";
      return;
    }
    cards.innerHTML = pins.map(function (pin) {
      var matched = selectedSchedule && locationForSchedule(selectedSchedule);
      var here = matched && String(matched.id) === String(pin.id);
      var note = here
        ? [selectedSchedule.dayOfWeek, selectedSchedule.timeWindow, selectedSchedule.area].filter(Boolean).join(" · ")
        : (pin.scheduleNote || pin.description || "Published collection point");
      return '<article class="pin-item' + (here ? " is-selected" : "") + '"><button type="button" data-pin-id="' + escapeHtml(pin.id) + '">' +
        escapeHtml(pinLabel(pin)) + "</button><p>" + escapeHtml(note) + "</p></article>";
    }).join("");
    cards.querySelectorAll("[data-pin-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        selectedSchedule = null;
        focusLocation(button.getAttribute("data-pin-id"));
      });
    });
  }

  function renderPins() {
    var fallback = document.getElementById("mapFallback");
    paintPins();
    if (!pins.length) {
      if (fallback) {
        fallback.hidden = false;
        fallback.textContent = "No collection point is available to show on the map yet.";
      }
      return;
    }
    if (mapApi || typeof WWMap === "undefined") return;
    WWMap.ready(function () {
      try {
        if (!mapApi) mapApi = WWMap.createPinMap({ el: "guestMap", interactive: false, pins: pins, darkBase: true, placeLabels: true, showAttribution: false });
        if (mapApi && fallback) fallback.hidden = true;
      } catch (err) {
        if (fallback) fallback.hidden = false;
      }
    }, function () {
      if (fallback) {
        fallback.hidden = false;
        fallback.textContent = "The map service is unavailable. Use the collection point list below.";
      }
    });
  }

  function render() {
    var selected = barangayPick.value;
    var query = (search.value || "").trim().toLowerCase();
    var matched = places.filter(function (place) {
      if (selected && place.name !== selected) return false;
      if (!query) return true;
      return place.puroks.concat(place.subdivisions).some(function (field) {
        return field.toLowerCase().indexOf(query) !== -1;
      });
    });
    var rows = schedules.filter(function (row) {
      var area = String(row.area || "");
      if (selected && !mentions(area, selected)) return false;
      if (!query) return true;
      var direct = [row.dayOfWeek, row.area, row.timeWindow, row.notes, row.wasteCategory].join(" ").toLowerCase().indexOf(query) !== -1;
      var viaPlace = matched.some(function (place) { return mentions(area, place.name); });
      return direct || viaPlace;
    });
    if (!rows.length) {
      list.innerHTML = "<p class=\"schedule-empty\">No published schedule matches that barangay or place.</p>";
      return;
    }
    list.innerHTML = rows.map(function (row, index) {
      var state = row.runStatus === "on_the_way" || row.runStatus === "collected" ? row.runStatus : "scheduled";
      var label = state === "on_the_way" ? "On the way" : state === "collected" ? "Collected" : "Scheduled";
      return '<button type="button" class="schedule-row" data-row="' + index + '"><strong>' + escapeHtml(row.dayOfWeek) + "</strong><div><b>" +
        escapeHtml(row.area) + "</b><span>" + escapeHtml(row.wasteCategory || "") + "</span></div><span>" +
        escapeHtml(row.timeWindow) + "</span><span>" + escapeHtml(row.notes || "Published collection point") +
        '</span><span class="run-state" data-state="' + state + '">' + label + "</span></button>";
    }).join("");
    list.querySelectorAll(".schedule-row").forEach(function (button) {
      button.addEventListener("click", function () {
        var row = rows[Number(button.getAttribute("data-row"))];
        var pin = locationForSchedule(row);
        if (pin) focusLocation(pin.id, row);
        else {
          selectedSchedule = row;
          var status = document.getElementById("mapSelectionStatus");
          if (status) status.textContent = "No published collection point matches " + row.area + ".";
          paintPins();
        }
      });
    });
  }

  places.forEach(function (place) {
    var option = document.createElement("option");
    option.value = place.name;
    option.textContent = place.label || place.name;
    barangayPick.appendChild(option);
  });
  mountPick(barangayPick);
  barangayPick.addEventListener("change", render);
  search.addEventListener("input", render);

  Promise.all([
    WWApi.api("/api/public/schedules"),
    WWApi.api("/api/public/pins")
  ]).then(function (results) {
    var scheduleResult = results[0];
    schedules = scheduleResult && scheduleResult.ok ? scheduleResult.schedules || [] : [];
    pins = results[1] && results[1].ok ? results[1].pins || [] : [];
    if (!scheduleResult || !scheduleResult.ok) {
      list.innerHTML = "<p class=\"schedule-empty\">Schedules could not be loaded.</p>";
    } else {
      render();
    }
    renderPins();
  }).catch(function () {
    list.innerHTML = "<p class=\"schedule-empty\">Schedules could not be loaded.</p>";
  });
})();
