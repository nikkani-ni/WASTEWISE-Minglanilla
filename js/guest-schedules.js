/* [FILE] Guest schedule board. Full map: ADJUST.txt */
(function () {
  "use strict";

  var state = { schedules: [], pins: [], map: null, selected: null };
  var dayOrder = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };
  var BARANGAYS = [
    { name: "Cadulawan", puroks: ["Purok 1", "Purok 2 (Silay Bayong)", "Purok 3", "Purok 4", "Purok 5", "Purok 6", "Purok 7", "Purok 8", "Purok 9", "Purok 10", "Purok 11", "Purok 12", "Purok 13", "Purok 14", "Purok 15"], subdivisions: ["The Crescent Ville Subdivision", "Gullas Heights", "Cadulawan Barangay Hall (Briones Drive St.)", "Cadulawan Integrated School", "Happy Sip Cafe"] },
    { name: "Calajo-an", puroks: ["Purok Avocado", "Purok Cacaoan", "Purok Guyabano", "Purok Santolan (Upper Calajo-an)", "Purok Tambis (Upper Calajo-an)", "Purok Mangga", "Purok Lansones", "Purok Nangka", "Lower Calajo-an", "Sitio Sangi", "Sitio Tubod-Daku"], subdivisions: ["Georgia Residences (Sangi Road)", "Belmont One", "Anjo World Theme Park", "Minglanilla Techno-Business Park (coastal site)", "Calajo-an Elementary School", "Calajo-an Barangay Hall"] },
    { name: "Camp 7", label: "Camp 7 (Campo 7)", puroks: ["Sitio Lubas", "Sitio Calbasaan", "Sitio Camanayon", "Sitio Tagaytay", "Sitio Tuburan"], subdivisions: ["Osmeña Reforestation Project (1916 man-made forest)", "Camp 7 Elementary School", "Camp 7 Barangay Hall"] },
    { name: "Camp 8", label: "Camp 8 (Campo 8)", puroks: ["Sitio Proper", "Sitio Cogon", "Sitio Tagaytay", "Sitio Manipis boundary zone"], subdivisions: ["Camp 8 Barangay Hall", "Camp 8 Elementary School", "Manipis Falls trail area"] },
    { name: "Cuanos", puroks: ["Purok Tambis", "Purok Santol", "Purok Lemon", "Purok Mangga", "Purok Bayabas", "Sitio Sandayong", "Sitio Proper"], subdivisions: ["Kwasan Falls", "Cuanos Elementary School", "Cuanos Barangay Hall"] },
    { name: "Guindaruhan", puroks: ["Purok Gemilina", "Purok Mahogany", "Purok Narra", "Purok Acacia", "Sitio Proper", "Sitio Ilaya"], subdivisions: ["Guindaruhan Barangay Hall", "Guindaruhan Elementary School", "Barangay Guindaruhan Road"] },
    { name: "Linao", label: "Linao (Linao-Lipata)", puroks: ["Purok Neemtree (Upper Linao)", "Purok Sunflower", "Purok Nangka", "Purok Gumamela", "Purok Rose", "Purok Sampaguita", "Sitio Lipata", "Sitio Lower Linao", "Sitio Upper Linao"], subdivisions: ["Alleyna Homes (Lipata)", "Villa Estela", "Linao-Lipata Barangay Hall (Natalio Bacalso National Highway)", "Lipata Central Elementary School", "Lipata National High School"] },
    { name: "Manduang", puroks: ["Sitio Proper", "Sitio Kwasan", "Sitio Ilaya", "Sitio Cabangahan"], subdivisions: ["Hidden 7 Caves", "Kwasan Falls upper trail", "Manduang Elementary School", "Manduang Barangay Hall"] },
    { name: "Pakigne", puroks: ["Purok Pinggan-pinggan", "Purok Sambag", "Purok Talisay", "Purok Gemilina", "Lower Pakigne", "Upper Pakigne", "Sitio Tabay"], subdivisions: ["Mimosa Subdivision", "Garden Bloom South", "Pakigne Barangay Hall", "Pakigne Elementary School"] },
    { name: "Poblacion Ward I", puroks: ["Purok 1", "Purok 2", "Purok 3", "Purok 4", "Sitio Centro"], subdivisions: ["Poblacion Ward 1 Barangay Hall (Caballero St.)", "Minglanilla Municipal Police Station", "Rural Health Unit 1", "Minglanilla Central School"] },
    { name: "Poblacion Ward II", puroks: ["Purok Ipil-ipil", "Purok Acacia", "Purok Narra", "Sitio Riles 1", "Sitio Riles 2"], subdivisions: ["Telo Communities (TELO Residences)", "Poblacion Ward II Barangay Hall", "Minglanilla Public Market area"] },
    { name: "Poblacion Ward III", puroks: ["Purok Lusimba", "Purok Tiber (Sitio Tiber)", "Purok Kalubihan", "Eskina Menteryo"], subdivisions: ["Immaculate Heart of Mary Parish", "Minglanilla Sports Complex", "Poblacion Ward III Barangay Hall", "Minglanilla Public Cemetery"] },
    { name: "Poblacion Ward IV", puroks: ["Purok 1", "Purok 2", "Purok 3 (Lower Tres de Mayo)", "Purok 4", "Upper Tres de Mayo"], subdivisions: ["Villa Amores Subdivision", "Minglanilla Municipal Hall (18 de Julio St.)", "Poblacion Ward IV Barangay Hall", "Minglanilla District Hospital area"] },
    { name: "Tubod", puroks: ["Purok Garlic", "Purok Lemongrass", "Purok Ginger", "Purok Onion", "Purok Sibuyas", "Upper Tubod", "Lower Tubod"], subdivisions: ["Minglanilla Highlands (Phase 1 & Phase 2)", "Tubod Flowing Water Resort", "Tubod Barangay Hall", "Tubod Elementary School"] },
    { name: "Tulay", puroks: ["Purok Bongkawil (Upper Tulay)", "Purok Bagongon", "Purok Imbaw", "Purok Tangigue", "Purok Lapu-lapu", "Sitio Setro", "Lower Tulay"], subdivisions: ["Fonte De Versailles", "Cebu South Port", "Minglanilla Techno-Business Park (coastal site)", "Barangay Tulay Multi-Purpose Hall (A. Apostol St.)", "Tulay Elementary School"] },
    { name: "Tunghaan", puroks: ["Purok 1 (Upper Tunghaan / Gullas Drive)", "Purok 2", "Purok 3", "Purok 4", "Sitio Estaka", "Sitio Lower Tunghaan"], subdivisions: ["Velmiro Heights Minglanilla", "City Homes Minglanilla (Estaka)", "Modena Town Square Walk Up Condominium", "St. Peter Village (Rose Townhouse)", "Tunghaan Barangay Hall", "Tunghaan Elementary School", "San Vicente Chapel"] },
    { name: "Tungkil", puroks: ["Purok Azucena", "Purok Jasmine", "Purok Rosal", "Purok Dahlia", "Purok Santan", "Lower Tungkil", "Upper Tungkil"], subdivisions: ["Deca Homes Minglanilla (Phases 1, 2, & 3)", "River Breeze Budget Homes", "127 Paragon Homes", "Tungkil Barangay Hall", "Tungkil Elementary School"] },
    { name: "Tungkop", puroks: ["Purok Lipti", "Purok Halwan", "Purok Dolphin", "Purok Bangus", "Purok Kitong", "Sitio Tungkop Baluarte", "Upper Tungkop", "Lower Tungkop"], subdivisions: ["La Bienvenida Subdivision", "South City Homes Minglanilla", "Kahale Residences", "Midori Plains", "Laysho Resort", "Tungkop Barangay Hall", "Tungkop Elementary School"] },
    { name: "Vito", puroks: ["Purok Mahogany Camarin", "Purok Tamsi", "Purok Salampati", "Purok Maya", "Purok Okra (Acoy)", "Purok Talong", "Purok Kalabasa", "Sitio Ugoy", "Sitio Bayong", "Upper Vito", "Lower Vito"], subdivisions: ["Vito Ville Subdivision", "Monte Carlo Subdivision", "Luana Dos Subdivision (Upper Calajo-an Road)", "Vito Barangay Hall", "Vito Elementary School"] }
  ];
  var scheduleBoard = document.getElementById("scheduleBoard");
  var areaFilter = document.getElementById("areaFilter");
  var barangayTrigger = document.getElementById("barangayTrigger");
  var barangayMenu = document.getElementById("barangayMenu");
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

  function placeFields(place) {
    return (place.puroks || []).concat(place.subdivisions || []);
  }

  function runLabel(status) {
    if (status === "on_the_way") return "On the way";
    if (status === "collected") return "Collected";
    return "Scheduled";
  }

  function setBarangay(value, label) {
    areaFilter.value = value;
    barangayTrigger.textContent = label;
    barangayMenu.hidden = true;
    barangayTrigger.setAttribute("aria-expanded", "false");
    barangayMenu.querySelectorAll("[role='option']").forEach(function (option) {
      option.setAttribute("aria-selected", option.dataset.value === value ? "true" : "false");
    });
    areaFilter.dispatchEvent(new Event("change"));
  }

  function fillBarangays() {
    var selected = areaFilter.value;
    var choices = [{ value: "", label: "All barangays" }].concat(BARANGAYS.map(function (place) {
      return { value: place.name, label: place.label || place.name };
    }));
    barangayMenu.innerHTML = choices.map(function (choice) {
      return '<button type="button" role="option" data-value="' + esc(choice.value) + '" aria-selected="' +
        (choice.value === selected ? "true" : "false") + '">' + esc(choice.label) + "</button>";
    }).join("");
    var current = choices.find(function (choice) { return choice.value === selected; }) || choices[0];
    barangayTrigger.textContent = current.label;
  }

  function matchingBarangays(selected, query) {
    return BARANGAYS.filter(function (place) {
      if (selected && place.name !== selected) return false;
      if (!query) return true;
      return placeFields(place).some(function (field) {
        return field.toLowerCase().indexOf(query) !== -1;
      });
    });
  }

  function renderSchedules() {
    var selected = areaFilter.value;
    var query = searchInput.value.trim().toLowerCase();
    var matched = matchingBarangays(selected, query);
    var filtered = state.schedules.filter(function (item) {
      var area = String(item.area || "");
      var inBarangay = !selected || mentions(area, selected);
      if (!inBarangay) return false;
      if (!query) return true;
      var location = locationForSchedule(item);
      var direct = [item.dayOfWeek, item.area, item.timeWindow, item.notes, location && location.title, location && location.barangay].join(" ").toLowerCase().indexOf(query) !== -1;
      var viaPlace = matched.some(function (place) { return mentions(area, place.name); });
      return direct || viaPlace;
    }).sort(function (a, b) {
      return (dayOrder[a.dayOfWeek] || 8) - (dayOrder[b.dayOfWeek] || 8) ||
        String(a.area || "").localeCompare(String(b.area || ""));
    });

    document.getElementById("resultCount").textContent =
      filtered.length + (filtered.length === 1 ? " schedule" : " schedules");

    if (!filtered.length) {
      showMessage(scheduleBoard, state.schedules.length
        ? "No published schedule matches that barangay or place."
        : "There are no active collection schedules to show right now.");
      return;
    }

    scheduleBoard.innerHTML = '<div class="board-head"><span>Day</span><span>Area</span><span>Time</span><span>Collection point</span><span>Status</span></div>' +
      filtered.map(function (item) {
        var location = locationForSchedule(item);
        var status = item.runStatus === "on_the_way" || item.runStatus === "collected" ? item.runStatus : "scheduled";
        return '<button class="board-row" type="button" data-schedule-id="' + esc(item.id) + '">' +
          '<span class="board-day">' + esc(item.dayOfWeek || "TBA") + "</span>" +
          '<span>' + esc(item.area || "Collection area") + "</span>" +
          '<span>' + esc(item.timeWindow || "Time to be confirmed") + "</span>" +
          '<span class="board-point">' + (location ? esc(pinLabel(location)) : "Not published") + "</span>" +
          '<span class="run-track" data-state="' + status + '"><span class="run-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
          esc(runLabel(status)) + "</span>" +
          "</button>";
      }).join("");

    scheduleBoard.querySelectorAll("[data-schedule-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        var item = state.schedules.find(function (schedule) { return String(schedule.id) === String(button.dataset.scheduleId); });
        scheduleBoard.querySelectorAll(".board-row").forEach(function (row) {
          row.classList.toggle("is-selected", row === button);
        });
        var location = item && locationForSchedule(item);
        if (location) focusLocation(location.id, item);
        else document.getElementById("mapSelectionStatus").textContent = "No published map location is associated with this schedule yet.";
      });
    });
  }

  function locationForSchedule(item) {
    var area = String(item.area || "").toLowerCase();
    return state.pins.find(function (pin) {
      var barangay = String(pin.barangay || "").toLowerCase();
      return barangay && (area.indexOf(barangay) !== -1 || barangay.indexOf(area) !== -1);
    });
  }

  function pinLabel(pin) {
    var title = String(pin.title || "Collection point");
    var barangay = String(pin.barangay || "").trim();
    return barangay && title.toLowerCase().indexOf(barangay.toLowerCase()) === -1 ? title + " · " + barangay : title;
  }

  function scheduleLine(item) {
    return [item.dayOfWeek, item.timeWindow, item.area].filter(Boolean).join(" · ");
  }

  function focusLocation(pinId, schedule) {
    var pin = state.pins.find(function (item) { return String(item.id) === String(pinId); });
    var status = document.getElementById("mapSelectionStatus");
    state.selected = schedule || null;
    var line = schedule ? scheduleLine(schedule) : "";
    if (pin && state.map && state.map.focusPin(pin.id, line || undefined)) {
      status.textContent = schedule
        ? "Selected schedule: " + line
        : "Selected location: " + pinLabel(pin);
    } else if (status) {
      status.textContent = "This collection location cannot be shown on the map right now.";
    }
    paintPins();
  }

  function paintPins() {
    var list = document.getElementById("pinCards");
    var pins = state.pins;
    if (!pins.length) {
      showMessage(list, "No public collection points have been published yet.");
      return;
    }
    list.innerHTML = pins.map(function (pin) {
      var matched = state.selected && locationForSchedule(state.selected);
      var selectedHere = matched && String(matched.id) === String(pin.id);
      var note = selectedHere ? scheduleLine(state.selected) : (pin.scheduleNote || pin.description || "Published collection point");
      return '<article class="pin-item"><button class="pin-select" type="button" data-pin-id="' + esc(pin.id) + '">' + esc(pinLabel(pin)) + "</button>" +
        '<p>' + esc(note) + "</p>" +
        "</article>";
    }).join("");
    list.querySelectorAll("[data-pin-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        state.selected = null;
        focusLocation(button.dataset.pinId);
      });
    });
  }

  function renderPins(pins) {
    if (!pins.length) {
      document.getElementById("mapFallback").hidden = false;
      document.getElementById("mapFallback").textContent = "No collection point is available to show on the map yet.";
      paintPins();
      return;
    }
    paintPins();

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
      return '<div class="guideline-item"><b>' + esc(item.title) + "</b><span>" + esc(item.text) + "</span></div>";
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

    if (scheduleResult.ok) renderSchedules();

    loadStatus.hidden = failures.length === 0;
    if (failures.length) {
      loadStatusText.textContent = "Some board information could not load: " + failures.join(", ") + ".";
    }
    retryButton.disabled = false;
    retryButton.textContent = "Try again";
  }

  fillBarangays();
  barangayTrigger.addEventListener("click", function () {
    var open = barangayMenu.hidden;
    barangayMenu.hidden = !open;
    barangayTrigger.setAttribute("aria-expanded", open ? "true" : "false");
  });
  barangayMenu.addEventListener("click", function (event) {
    var option = event.target.closest("[role='option']");
    if (!option) return;
    setBarangay(option.dataset.value, option.textContent);
  });
  document.addEventListener("click", function (event) {
    if (!barangayTrigger.parentElement.contains(event.target)) {
      barangayMenu.hidden = true;
      barangayTrigger.setAttribute("aria-expanded", "false");
    }
  });
  areaFilter.addEventListener("change", renderSchedules);
  searchInput.addEventListener("input", renderSchedules);
  retryButton.addEventListener("click", loadBoard);
  loadBoard();
})();
