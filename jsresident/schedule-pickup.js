/* [FILE] Special pickup form. Fee text uses SPECIAL_FEE from jsresident/data.js.
   Full map: ADJUST.txt */
// Schedule a special pickup — pin the map, then (optionally) pay the demo fee
var wasteType = "Biodegradable";
var PACKS = {
    sako: "sako",
    supot: "supot",
    kaing: "kaing",
    karton: "karton",
    tali: "tali",
    timba: "timba",
    buhaghag: "buhaghag"
};
var packs = { sako: 0, supot: 0, kaing: 0, karton: 0, tali: 0, timba: 0, buhaghag: 0 };
var timeSlot = TIME_SLOTS[0];
var pin = { lat: null, lng: null };
var mapControl = null;
var PLACES = window.MINGLANILLA_PLACES || [];
var NONE = "__none__";
var searching = false;
var applyingPin = false;
var reverseRequest = 0;
var barangayPick = document.getElementById("barangayPick");
var purokPick = document.getElementById("purokPick");
var subdivisionPick = document.getElementById("subdivisionPick");
var placeInput = document.getElementById("placeInput");
var searchButton = document.getElementById("searchLocation");
var locationStatus = document.getElementById("locationStatus");

var tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 1);
$("pickDate").min = toISODate(tomorrow);
$("pickDate").value = toISODate(tomorrow);

function updateSummary() {
    var date = $("pickDate").value;
    var detail = $("wasteDetail").value.trim();
    $("sumWaste").textContent = wasteType;
    if ($("sumDetail")) $("sumDetail").textContent = detail || "Add a description";
    $("sumAmount").textContent = packSummary() || "Add a count";
    $("sumDate").textContent = date ? weekday(date) + ", " + formatDate(date) : "Choose a date";
    $("sumTime").textContent = timeSlot;
    if ($("sumFee")) $("sumFee").textContent = "₱" + SPECIAL_FEE;
    if ($("sumPin")) $("sumPin").textContent = placeLabel() || (pin.lat ? "Pinned on map" : "Tap the map to pin");
}

function pickOne(groupId, buttonClass, callback) {
    var group = $(groupId);
    group.addEventListener("click", function (event) {
        var button = event.target.closest("." + buttonClass);
        if (!button) { return; }
        var all = group.querySelectorAll("." + buttonClass);
        for (var i = 0; i < all.length; i++) { all[i].classList.remove("selected"); }
        button.classList.add("selected");
        callback(button.getAttribute("data-value"));
        updateSummary();
    });
}

pickOne("wasteChoices", "choice", function (value) { wasteType = value; });
pickOne("timeChoices", "pill", function (value) { timeSlot = value; });

function packSummary() {
    var parts = [];
    Object.keys(PACKS).forEach(function (key) {
        if (packs[key] > 0) parts.push(packs[key] + " " + PACKS[key]);
    });
    return parts.join(", ");
}

function packTotal() {
    var total = 0;
    Object.keys(packs).forEach(function (key) { total += packs[key]; });
    return total;
}

function paintPacks() {
    document.querySelectorAll("#packRows .qty").forEach(function (row) {
        var key = row.getAttribute("data-pack");
        row.querySelector("strong").textContent = packs[key] || 0;
    });
}

$("packRows").addEventListener("click", function (event) {
    var button = event.target.closest("button");
    if (!button) return;
    var row = button.closest(".qty");
    var key = row.getAttribute("data-pack");
    var next = (packs[key] || 0) + Number(button.getAttribute("data-dir"));
    if (next < 0 || next > 20) return;
    packs[key] = next;
    paintPacks();
    updateSummary();
});

$("pickDate").addEventListener("input", updateSummary);
$("wasteDetail").addEventListener("input", updateSummary);

function placeByName(name) {
    for (var i = 0; i < PLACES.length; i++) {
        if (PLACES[i].name === name) return PLACES[i];
    }
    return null;
}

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

function refillAreaLists(place) {
    var none = { value: NONE, label: "None" };
    fillSelect(purokPick, place ? [none].concat(place.puroks) : [], "Select");
    fillSelect(subdivisionPick, place ? [none].concat(place.subdivisions) : [], "Select");
    purokPick.disabled = !place;
    subdivisionPick.disabled = !place;
}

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
    });
    document.addEventListener("click", function (event) {
        if (!wrap.contains(event.target)) list.hidden = true;
    });
    select.addEventListener("change", paint);
    select._paintPick = paint;
    paint();
}

function plainPlace(value) {
    return String(value || "").replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
}

function chosenPlace(value) {
    return value && value !== NONE ? value : "";
}

function setLocationMessage(text) {
    if (locationStatus) locationStatus.textContent = text;
}

function longestMatch(names, lower) {
    var ranked = names.slice().sort(function (a, b) { return b.length - a.length; });
    var hit = ranked.find(function (name) { return lower.indexOf(name.toLowerCase()) !== -1; });
    return hit || "";
}

function applyPicksFromAddress(address) {
    if (!barangayPick) return;
    applyingPin = true;
    var lower = String(address || "").toLowerCase();
    var ranked = PLACES.slice().sort(function (a, b) { return b.name.length - a.name.length; });
    var place = ranked.find(function (item) { return lower.indexOf(item.name.toLowerCase()) !== -1; });
    if (place) {
        barangayPick.value = place.name;
        refillAreaLists(place);
        purokPick.value = longestMatch(place.puroks, lower) || NONE;
        subdivisionPick.value = longestMatch(place.subdivisions, lower) || NONE;
    }
    applyingPin = false;
    if (barangayPick._paintPick) barangayPick._paintPick();
    if (purokPick._paintPick) purokPick._paintPick();
    if (subdivisionPick._paintPick) subdivisionPick._paintPick();
}

function placeLabel() {
    if (!barangayPick || !barangayPick.value || purokPick.value === "" || subdivisionPick.value === "") return "";
    var bits = [];
    if (chosenPlace(subdivisionPick.value)) bits.push(chosenPlace(subdivisionPick.value));
    if (chosenPlace(purokPick.value)) bits.push(chosenPlace(purokPick.value));
    bits.push(barangayPick.value, "Minglanilla, Cebu");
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
    if (!barangayPick.value || purokPick.value === "" || subdivisionPick.value === "") return;
    var barangay = barangayPick.value;
    var purok = plainPlace(chosenPlace(purokPick.value));
    var subdivision = plainPlace(chosenPlace(subdivisionPick.value));
    var queries = [];
    if (subdivision && purok) queries.push(subdivision + ", " + purok + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    if (subdivision) queries.push(subdivision + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    if (purok) queries.push(purok + ", " + barangay + ", Minglanilla, Cebu, Philippines");
    queries.push(barangay + ", Minglanilla, Cebu, Philippines");
    searching = true;
    setLocationMessage("Placing the pin for " + placeLabel() + "…");
    try {
        var found = null;
        for (var i = 0; i < queries.length; i++) {
            found = await searchInside(queries[i]);
            if (found) break;
        }
        if (!found) {
            setLocationMessage("That choice is outside Minglanilla. Pick another place or click inside the boundary.");
        } else {
            mapControl.map.flyTo([Number(found.lat), Number(found.lon)], 17);
            setLocationMessage("Selected location: " + placeLabel());
        }
    } catch (error) {
        setLocationMessage(error.message || "Could not place that selection.");
    } finally {
        searching = false;
    }
    updateSummary();
}

function reverseLookup(lat, lng) {
    var request = ++reverseRequest;
    var url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lng) + "&zoom=18&addressdetails=1";
    fetch(url, { headers: { "Accept-Language": "en" } }).then(function (response) {
        if (!response.ok) throw new Error("Location name unavailable");
        return response.json();
    }).then(function (result) {
        if (request !== reverseRequest || !pin.inBounds) return;
        var address = result.display_name || ("Pinned Minglanilla location (" + Number(lat).toFixed(5) + ", " + Number(lng).toFixed(5) + ")");
        if (placeInput) placeInput.value = address;
        applyPicksFromAddress(address);
        setLocationMessage("Selected location: " + (placeLabel() || address));
        updateSummary();
    }).catch(function () {
        if (request === reverseRequest && pin.inBounds) {
            setLocationMessage("Pinned Minglanilla location (" + Number(lat).toFixed(5) + ", " + Number(lng).toFixed(5) + ")");
        }
    });
}

if (barangayPick && purokPick && subdivisionPick) {
    fillSelect(barangayPick, PLACES.map(function (place) {
        return { value: place.name, label: place.label || place.name };
    }), "Select");
    refillAreaLists(null);
    barangayPick.addEventListener("change", function () {
        refillAreaLists(placeByName(barangayPick.value));
        updateSummary();
    });
    purokPick.addEventListener("change", pinFromPicks);
    subdivisionPick.addEventListener("change", pinFromPicks);
    [barangayPick, purokPick, subdivisionPick].forEach(mountPick);
}

WWMap.ready(function () {
    mapControl = WWMap.createPinMap({
        el: "pinMap",
        onPin: function (p) {
            pin = p;
            if (!p.inBounds) {
                setLocationMessage("That point is outside Minglanilla. Choose a location within the outlined boundary.");
                updateSummary();
                return;
            }
            if (!searching) reverseLookup(p.lat, p.lng);
            else updateSummary();
        }
    });
    if (searchButton) searchButton.disabled = false;
}, function () {
    setLocationMessage("The map service could not load. Reload the page before selecting a location.");
});

if (searchButton) {
    searchButton.disabled = true;
    searchButton.addEventListener("click", async function () {
        var query = placeInput ? placeInput.value.trim() : "";
        if (!query) {
            setLocationMessage("Enter a street, landmark, barangay, or Purok to search.");
            if (placeInput) placeInput.focus();
            return;
        }
        if (!mapControl || !mapControl.isReady()) {
            setLocationMessage("The Minglanilla map boundary is still loading. Please try again in a moment.");
            return;
        }
        searchButton.disabled = true;
        setLocationMessage("Searching for a location in Minglanilla…");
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
                pin = { lat: null, lng: null };
                setLocationMessage("No matching result was found inside Minglanilla. Try a nearby barangay, landmark, or place the pin on the map.");
            } else {
                mapControl.map.flyTo([Number(found.lat), Number(found.lon)], Math.max(mapControl.map.getZoom(), 17));
                if (placeInput) placeInput.value = found.display_name;
                applyPicksFromAddress(found.display_name);
                setLocationMessage("Selected location: " + (placeLabel() || found.display_name));
            }
            updateSummary();
        } catch (error) {
            searching = false;
            setLocationMessage(error.message || "Could not search for that location.");
        } finally {
            searchButton.disabled = false;
        }
    });
}

var payMethod = "gcash";
var draftKey = "ww-special-draft";

function formReady() {
    var date = $("pickDate").value;
    var invalid = date === "" || date < $("pickDate").min;
    var noPin = !pin.lat || !pin.lng;
    $("pickDate").classList.toggle("invalid", invalid);
    $("dateError").classList.toggle("show", invalid);
    if ($("pinError")) {
        $("pinError").textContent = pin.attempted && pin.inBounds === false
            ? "Choose a place inside Minglanilla."
            : "Tap the map to drop your pin.";
        $("pinError").classList.toggle("show", noPin);
    }
    var detailShort = $("wasteDetail").value.trim().length < 8;
    var placeMissing = !placeLabel();
    var noPack = packTotal() < 1;
    if ($("packError")) $("packError").classList.toggle("show", noPack);
    $("wasteDetail").classList.toggle("invalid", detailShort);
    $("wasteError").classList.toggle("show", detailShort);
    if ($("placeError")) $("placeError").classList.toggle("show", placeMissing);
    if (pin.attempted && pin.inBounds === false) {
        showToast("Pickup locations must be within Minglanilla. Choose a place inside the outlined boundary.");
        return false;
    }
    return !invalid && !noPin && !detailShort && !placeMissing && !noPack;
}

function requestNote() {
    var lines = [
        "Packing: " + packSummary(),
        "Trash: " + $("wasteDetail").value.trim()
    ];
    if (placeLabel()) lines.push("Place: " + placeLabel());
    if ($("notes").value.trim()) lines.push($("notes").value.trim());
    return lines.join("\n");
}

function draftPayload() {
    return {
        wasteType: wasteType,
        packs: packs,
        detail: $("wasteDetail").value.trim(),
        barangay: barangayPick ? barangayPick.value : "",
        purok: purokPick ? purokPick.value : "",
        subdivision: subdivisionPick ? subdivisionPick.value : "",
        date: $("pickDate").value,
        time: timeSlot,
        note: $("notes").value.trim(),
        lat: pin.lat,
        lng: pin.lng
    };
}

function paintPayGuide() {
    var guide = $("payGuide");
    var button = $("payBtn");
    if (payMethod === "cash") {
        guide.textContent = "Pay ₱" + SPECIAL_FEE + " in cash when the collector arrives. Stays unpaid until the collector confirms cash received.";
        button.textContent = "Select cash on pickup · ₱" + SPECIAL_FEE;
    } else if (payMethod === "gcash") {
        guide.textContent = "Opens GCash so you can pay ₱" + SPECIAL_FEE + ".";
        button.textContent = "Open GCash · ₱" + SPECIAL_FEE;
    } else {
        guide.textContent = "Opens PayMongo checkout so you can pay ₱" + SPECIAL_FEE + ".";
        button.textContent = "Open PayMongo · ₱" + SPECIAL_FEE;
    }
}

$("payMethods").addEventListener("click", function (event) {
    var button = event.target.closest("[data-method]");
    if (!button) return;
    payMethod = button.getAttribute("data-method");
    var all = $("payMethods").querySelectorAll("[data-method]");
    for (var i = 0; i < all.length; i++) all[i].classList.toggle("selected", all[i] === button);
    paintPayGuide();
});

$("sendBtn").addEventListener("click", function () {
    if (!formReady()) return;
    sessionStorage.setItem(draftKey, JSON.stringify(draftPayload()));
    if (!window.WWApi || !WWApi.getToken()) {
        var next = encodeURIComponent("../html-resident/schedule-pickup.html");
        window.location.href = "../html/login.html?next=" + next;
        return;
    }
    $("payPanel").hidden = false;
    $("payPanel").scrollIntoView({ behavior: "smooth", block: "start" });
});

$("payBtn").addEventListener("click", async function () {
    if (!window.WWApi || !WWApi.getToken()) {
        sessionStorage.setItem(draftKey, JSON.stringify(draftPayload()));
        window.location.href = "../html/login.html?next=" + encodeURIComponent("../html-resident/schedule-pickup.html");
        return;
    }
    if (!formReady()) return;
    $("payBtn").disabled = true;
    var result = await WWApi.api("/api/requests", {
        method: "POST",
        body: {
            type: "special",
            wasteType: wasteType,
            bags: packTotal(),
            date: $("pickDate").value,
            time: timeSlot,
            note: requestNote(),
            lat: pin.lat,
            lng: pin.lng,
            pinLabel: placeLabel() || "Resident pin"
        }
    });
    if (!result.ok) {
        $("payBtn").disabled = false;
        showToast(result.error || "Could not send request");
        return;
    }
    var pay = await WWApi.api("/api/requests/" + result.request.id + "/pay", {
        method: "POST",
        body: { method: payMethod, page: "schedule-pickup.html" }
    });
    $("payBtn").disabled = false;
    if (!pay.ok) {
        showToast(pay.error || "Could not start payment. The request is saved under My requests.");
        return;
    }
    if (pay.paid || pay.cashPending) {
        sessionStorage.removeItem(draftKey);
        window.location.href = "dashboard.html";
        return;
    }
    if (pay.checkoutUrl && pay.hosted) {
        window.location.href = pay.checkoutUrl;
        return;
    }
    if (pay.checkoutUrl) {
        window.open(pay.checkoutUrl, "_blank", "noopener");
        showToast(payMethod === "gcash" ? "GCash is open in a new tab." : "PayMongo is open in a new tab.");
    }
});

(function confirmCheckoutReturn() {
    var params = new URLSearchParams(window.location.search);
    var checkout = params.get("checkout");
    var requestId = params.get("request");
    if (!checkout || !requestId || !window.WWApi || !WWApi.getToken()) return;
    if (checkout === "cancel") {
        showToast("Payment cancelled. The request stays unpaid.");
        return;
    }
    WWApi.api("/api/requests/" + encodeURIComponent(requestId) + "/confirm-payment", { method: "POST", body: {} })
        .then(function (result) {
            if (result.ok && result.request && result.request.feePaid) {
                sessionStorage.removeItem(draftKey);
                window.location.href = "dashboard.html";
                return;
            }
            showToast(result.error || "Payment is not confirmed yet.");
        });
})();

try {
    var saved = JSON.parse(sessionStorage.getItem(draftKey) || "null");
    if (saved && window.WWApi && WWApi.getToken()) {
        wasteType = saved.wasteType || wasteType;
        if (saved.packs) packs = saved.packs;
        timeSlot = saved.time || timeSlot;
        paintPacks();
        if (saved.date) $("pickDate").value = saved.date;
        $("notes").value = saved.note || "";
        if (saved.detail) $("wasteDetail").value = saved.detail;
        if (saved.barangay && barangayPick) {
            barangayPick.value = saved.barangay;
            refillAreaLists(placeByName(saved.barangay));
            if (saved.purok) purokPick.value = saved.purok;
            if (saved.subdivision) subdivisionPick.value = saved.subdivision;
            if (barangayPick._paintPick) barangayPick._paintPick();
            if (purokPick._paintPick) purokPick._paintPick();
            if (subdivisionPick._paintPick) subdivisionPick._paintPick();
        }
        pin = { lat: saved.lat, lng: saved.lng };
        var wasteButtons = $("wasteChoices").querySelectorAll(".choice");
        for (var w = 0; w < wasteButtons.length; w++) {
            wasteButtons[w].classList.toggle("selected", wasteButtons[w].getAttribute("data-value") === wasteType);
        }
        var timeButtons = $("timeChoices").querySelectorAll(".pill");
        for (var t = 0; t < timeButtons.length; t++) {
            timeButtons[t].classList.toggle("selected", timeButtons[t].getAttribute("data-value") === timeSlot);
        }
        $("payPanel").hidden = false;
    }
} catch (error) {
    sessionStorage.removeItem(draftKey);
}

paintPayGuide();
updateSummary();
