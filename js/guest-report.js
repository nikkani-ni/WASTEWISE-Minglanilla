/* [FILE] Guest and home disposal-report form. Full map: ADJUST.txt */
(function () {
  "use strict";
  var form = document.getElementById("reportForm");
  if (!form) return;

  var placeInput = document.getElementById("placeInput");
  var locationStatus = document.getElementById("locationStatus");
  var searchButton = document.getElementById("searchLocation");
  var photoInput = document.getElementById("photoInput");
  var photoPreview = document.getElementById("photoPreview");
  var status = document.getElementById("status");
  var sendButton = document.getElementById("sendBtn");
  var mapControl = null;
  var selectedPin = null;
  var confirmedAddress = "";
  var searching = false;
  var reverseRequest = 0;
  var previewUrl = null;

  function setMessage(element, text, state) {
    element.textContent = text;
    if (state) element.dataset.state = state;
    else delete element.dataset.state;
  }

  var PLACES = [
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
  var barangayPick = document.getElementById("barangayPick");
  var purokPick = document.getElementById("purokPick");
  var subdivisionPick = document.getElementById("subdivisionPick");
  var applyingPin = false;

  function fillSelect(select, values, placeholder) {
    if (!select) return;
    select.innerHTML = "";
    if (placeholder) {
      var first = document.createElement("option");
      first.value = "";
      first.textContent = placeholder;
      select.appendChild(first);
    }
    values.forEach(function (value) {
      var option = document.createElement("option");
      var item = typeof value === "string" ? { value: value, label: value } : value;
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    });
    if (select._paintPick) select._paintPick();
  }

  function placeByName(name) {
    return PLACES.find(function (place) { return place.name === name; }) || null;
  }

  function applyPicksFromAddress(address) {
    if (!barangayPick) return;
    applyingPin = true;
    var text = String(address || "");
    var lower = text.toLowerCase();
    var ranked = PLACES.slice().sort(function (a, b) { return b.name.length - a.name.length; });
    var place = ranked.find(function (item) { return lower.indexOf(item.name.toLowerCase()) !== -1; });
    if (place) {
      barangayPick.value = place.name;
      refillAreaLists(place);
      purokPick.value = longestMatch(place.puroks, lower) || NONE;
      subdivisionPick.value = longestMatch(place.subdivisions, lower) || NONE;
    }
    applyingPin = false;
    if (barangayPick && barangayPick._paintPick) barangayPick._paintPick();
    if (purokPick && purokPick._paintPick) purokPick._paintPick();
    if (subdivisionPick && subdivisionPick._paintPick) subdivisionPick._paintPick();
  }

  function longestMatch(names, lower) {
    var ranked = names.slice().sort(function (a, b) { return b.length - a.length; });
    var hit = ranked.find(function (name) { return lower.indexOf(name.toLowerCase()) !== -1; });
    return hit || "";
  }

  var NONE = "__none__";

  function plainPlace(value) {
    return String(value || "").replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  }

  function chosenPlace(value) {
    return value && value !== NONE ? value : "";
  }

  function setAddress(address, keepPicks) {
    confirmedAddress = String(address || "").trim();
    placeInput.value = confirmedAddress;
    selectedPin = mapControl ? mapControl.getPin() : selectedPin;
    if (!keepPicks) applyPicksFromAddress(confirmedAddress);
    setMessage(locationStatus, confirmedAddress ? "Selected location: " + confirmedAddress : "Select a location inside Minglanilla.", confirmedAddress ? "success" : "error");
  }

  function refillAreaLists(place) {
    var none = { value: NONE, label: "None" };
    fillSelect(purokPick, place ? [none].concat(place.puroks) : [], "Select");
    fillSelect(subdivisionPick, place ? [none].concat(place.subdivisions) : [], "Select");
    purokPick.disabled = !place;
    subdivisionPick.disabled = !place;
    purokPick.size = 1;
    subdivisionPick.size = 1;
  }

  function pickQuery() {
    if (!barangayPick || !barangayPick.value || !purokPick || purokPick.value === "" || !subdivisionPick || subdivisionPick.value === "") return null;
    return {
      barangay: barangayPick.value,
      purok: chosenPlace(purokPick.value),
      subdivision: chosenPlace(subdivisionPick.value)
    };
  }

  function choiceLabel(choice) {
    var bits = [];
    if (choice.subdivision) bits.push(choice.subdivision);
    if (choice.purok) bits.push(choice.purok);
    bits.push(choice.barangay, "Minglanilla, Cebu");
    return bits.join(", ");
  }

  async function searchInside(query) {
    var endpoint = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&countrycodes=ph&q=" + encodeURIComponent(query);
    var response = await fetch(endpoint, { headers: { "Accept-Language": "en" } });
    if (!response.ok) throw new Error("The place list could not be searched. Click the map instead.");
    var results = await response.json();
    for (var i = 0; i < results.length; i++) {
      if (mapControl.setPin(Number(results[i].lat), Number(results[i].lon))) return results[i];
    }
    return null;
  }

  async function pinFromPicks() {
    if (applyingPin || !mapControl || !mapControl.isReady()) return;
    var choice = pickQuery();
    if (!choice) return;
    var barangay = choice.barangay;
    var purok = plainPlace(choice.purok);
    var subdivision = plainPlace(choice.subdivision);
    var queries = [];
    if (subdivision && purok) queries.push(subdivision + ", " + purok + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    if (subdivision) queries.push(subdivision + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    if (purok) queries.push(purok + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    queries.push(barangay + ", Minglanilla, Cebu, Philippines");
    searching = true;
    setMessage(locationStatus, "Placing the pin for " + choiceLabel(choice) + "…");
    try {
      var found = null;
      for (var i = 0; i < queries.length; i++) {
        found = await searchInside(queries[i]);
        if (found) break;
      }
      if (!found) {
        setMessage(locationStatus, "That choice is outside Minglanilla. Pick another place or click inside the boundary.", "error");
        return;
      }
      mapControl.map.flyTo([Number(found.lat), Number(found.lon)], 17);
      setAddress(choiceLabel(choice), true);
    } catch (error) {
      setMessage(locationStatus, error.message || "Could not place that selection.", "error");
    } finally {
      searching = false;
    }
  }

  if (barangayPick && purokPick && subdivisionPick) {
    fillSelect(barangayPick, PLACES.map(function (place) {
      return { value: place.name, label: place.label || place.name };
    }), "Select");
    barangayPick.size = 1;
    refillAreaLists(null);
    barangayPick.addEventListener("change", function () {
      refillAreaLists(placeByName(barangayPick.value));
    });
    purokPick.addEventListener("change", pinFromPicks);
    subdivisionPick.addEventListener("change", pinFromPicks);
    [barangayPick, purokPick, subdivisionPick].forEach(mountPick);
  }
  var typeInput = document.getElementById("typeInput");
  if (typeInput) mountPick(typeInput);

  function mountPick(select) {
    var wrap = document.createElement("div");
    wrap.className = "pick-menu";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "pick-menu-btn";
    button.setAttribute("aria-haspopup", "listbox");
    var list = document.createElement("div");
    list.className = "pick-menu-list";
    list.hidden = true;
    list.setAttribute("role", "listbox");
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(button);
    wrap.appendChild(list);
    select.classList.add("pick-native");
    select.setAttribute("aria-hidden", "true");
    select.tabIndex = -1;
    wrap.appendChild(select);

    function paint() {
      var current = select.options[select.selectedIndex];
      button.textContent = current ? current.textContent : "Select";
      button.disabled = select.disabled;
      button.setAttribute("aria-expanded", list.hidden ? "false" : "true");
      list.innerHTML = "";
      Array.prototype.forEach.call(select.options, function (option) {
        var item = document.createElement("button");
        item.type = "button";
        item.className = "pick-menu-item";
        item.textContent = option.textContent;
        item.setAttribute("role", "option");
        if (option.value === select.value) item.setAttribute("aria-selected", "true");
        item.addEventListener("click", function () {
          select.value = option.value;
          list.hidden = true;
          select.dispatchEvent(new Event("change"));
          paint();
        });
        list.appendChild(item);
      });
    }

    button.addEventListener("click", function () {
      if (select.disabled) return;
      var open = list.hidden;
      document.querySelectorAll(".pick-menu-list").forEach(function (menu) { menu.hidden = true; });
      list.hidden = !open;
      button.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function (event) {
      if (!wrap.contains(event.target)) list.hidden = true;
    });
    select.addEventListener("change", paint);
    select._paintPick = paint;
    paint();
  }

  function reverseLookup(lat, lng) {
    var request = ++reverseRequest;
    var url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lng) + "&zoom=18&addressdetails=1";
    fetch(url, { headers: { "Accept-Language": "en" } }).then(function (response) {
      if (!response.ok) throw new Error("Location name unavailable");
      return response.json();
    }).then(function (result) {
      if (request !== reverseRequest || !selectedPin || !selectedPin.inBounds) return;
      setAddress(result.display_name || ("Pinned Minglanilla location (" + Number(lat).toFixed(5) + ", " + Number(lng).toFixed(5) + ")"));
    }).catch(function () {
      if (request === reverseRequest && selectedPin && selectedPin.inBounds) {
        setAddress("Pinned Minglanilla location (" + Number(lat).toFixed(5) + ", " + Number(lng).toFixed(5) + ")");
      }
    });
  }

  var now = new Date();
  function pad(number) { return String(number).padStart(2, "0"); }
  document.getElementById("whenInput").value = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + "T" + pad(now.getHours()) + ":" + pad(now.getMinutes());

  WWMap.ready(function () {
    mapControl = WWMap.createPinMap({
      el: "pinMap",
      showAttribution: false,
      placeLabels: true,
      darkBase: true,
      pinColor: "#D93829",
      onPin: function (pin) {
        selectedPin = pin;
        if (!pin.inBounds) {
          confirmedAddress = "";
          placeInput.value = "";
          setMessage(locationStatus, "That point is outside Minglanilla. Choose a location within the outlined boundary.", "error");
          return;
        }
        if (!searching) reverseLookup(pin.lat, pin.lng);
      }
    });
    if (mapControl) searchButton.disabled = false;
  }, function () {
    setMessage(locationStatus, "The map service could not load. Reload the page before selecting a location.", "error");
  });

  searchButton.disabled = true;
  searchButton.addEventListener("click", async function () {
    var query = placeInput.value.trim();
    if (!query) {
      setMessage(locationStatus, "Enter a street, landmark, barangay, or Purok to search.", "error");
      placeInput.focus();
      return;
    }
    if (!mapControl || !mapControl.isReady()) {
      setMessage(locationStatus, "The Minglanilla map boundary is still loading. Please try again in a moment.", "error");
      return;
    }
    searchButton.disabled = true;
    setMessage(locationStatus, "Searching for a location in Minglanilla…");
    try {
      var endpoint = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&countrycodes=ph&q=" + encodeURIComponent(query + ", Minglanilla, Cebu, Philippines");
      var response = await fetch(endpoint, { headers: { "Accept-Language": "en" } });
      if (!response.ok) throw new Error("Search service is unavailable. You can select the location directly on the map.");
      var results = await response.json();
      var found = null;
      searching = true;
      for (var i = 0; i < results.length; i++) {
        if (mapControl.setPin(Number(results[i].lat), Number(results[i].lon))) {
          found = results[i];
          break;
        }
      }
      searching = false;
      if (!found) {
        selectedPin = null;
        confirmedAddress = "";
        setMessage(locationStatus, "No matching result was found inside Minglanilla. Try a nearby barangay, landmark, or place the pin on the map.", "error");
      } else {
        mapControl.map.flyTo([Number(found.lat), Number(found.lon)], Math.max(mapControl.map.getZoom(), 17));
        setAddress(found.display_name);
      }
    } catch (error) {
      searching = false;
      setMessage(locationStatus, error.message || "Could not search for that location.", "error");
    } finally {
      searchButton.disabled = false;
    }
  });

  placeInput.addEventListener("input", function () {
    if (confirmedAddress && placeInput.value.trim() !== confirmedAddress) {
      confirmedAddress = "";
      selectedPin = null;
      if (mapControl) mapControl.setPin(NaN, NaN);
      setMessage(locationStatus, "Search for this location or select it again on the map.");
    }
  });

  photoInput.addEventListener("change", function () {
    var file = photoInput.files && photoInput.files[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    photoPreview.hidden = true;
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      photoInput.value = "";
      setMessage(status, "Please select an image file for photo evidence.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      photoInput.value = "";
      setMessage(status, "The photo must be 5 MB or smaller.", "error");
      return;
    }
    previewUrl = URL.createObjectURL(file);
    photoPreview.src = previewUrl;
    photoPreview.hidden = false;
    setMessage(status, "Photo evidence is ready to submit.", "success");
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    setMessage(status, "");
    if (!form.reportValidity()) return;
    var file = photoInput.files && photoInput.files[0];
    if (!file) {
      setMessage(status, "Photo evidence is required before submitting.", "error");
      photoInput.focus();
      return;
    }
    if (!selectedPin || selectedPin.inBounds !== true || !confirmedAddress || !selectedPin.lat || !selectedPin.lng) {
      setMessage(status, "Select a valid location inside Minglanilla using search or the map.", "error");
      return;
    }

    var payload = new FormData();
    payload.append("reportType", document.getElementById("typeInput").value);
    payload.append("place", confirmedAddress);
    payload.append("responsibleName", document.getElementById("responsibleInput").value.trim());
    payload.append("details", document.getElementById("detailsInput").value.trim());
    payload.append("whenSeen", document.getElementById("whenInput").value);
    payload.append("lat", selectedPin.lat);
    payload.append("lng", selectedPin.lng);
    payload.append("photo", file);

    sendButton.disabled = true;
    setMessage(status, "Submitting your report…");
    try {
      var result = await WWApi.api("/api/reports/disposal", { method: "POST", body: payload });
      if (!result.ok) throw new Error(result.error || "Your report could not be submitted. Please try again.");
      form.reset();
      if (typeInput && typeInput._paintPick) typeInput._paintPick();
      photoPreview.hidden = true;
      selectedPin = null;
      confirmedAddress = "";
      if (mapControl) mapControl.setPin(NaN, NaN);
      setMessage(locationStatus, "Search for a place or click the map to pin a location inside Minglanilla.");
      setMessage(status, "Thank you. Your report and photo evidence were saved for authorized local personnel.", "success");
    } catch (error) {
      setMessage(status, error.message || "Your report could not be submitted. Please try again.", "error");
    } finally {
      sendButton.disabled = false;
    }
  });
})();
