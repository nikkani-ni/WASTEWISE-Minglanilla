// Schedule a special pickup — pin the map, then (optionally) pay the demo fee
var wasteType = "Biodegradable";
var bags = 2;
var timeSlot = TIME_SLOTS[0];
var pin = { lat: null, lng: null };

var tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 1);
$("pickDate").min = toISODate(tomorrow);
$("pickDate").value = toISODate(tomorrow);

function updateSummary() {
    var date = $("pickDate").value;
    $("sumWaste").textContent = wasteType;
    $("sumAmount").textContent = bagsText(bags);
    $("sumDate").textContent = date ? weekday(date) + ", " + formatDate(date) : "Choose a date";
    $("sumTime").textContent = timeSlot;
    if ($("sumFee")) $("sumFee").textContent = "₱" + SPECIAL_FEE + " (demo pay)";
    if ($("sumPin")) $("sumPin").textContent = pin.lat ? "Pinned on map" : "Tap the map to pin";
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

$("bagsMinus").addEventListener("click", function () {
    if (bags > 1) { bags--; }
    $("bagsCount").textContent = bags;
    updateSummary();
});

$("bagsPlus").addEventListener("click", function () {
    if (bags < 20) { bags++; }
    $("bagsCount").textContent = bags;
    updateSummary();
});

$("pickDate").addEventListener("input", updateSummary);

WWMap.ready(function () {
    WWMap.createPinMap({
        el: "pinMap",
        onPin: function (p) {
            pin = p;
            updateSummary();
        }
    });
});

$("sendBtn").addEventListener("click", async function () {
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
    if (pin.attempted && pin.inBounds === false) {
        showToast("Pickup locations must be within Minglanilla. Choose a place inside the outlined boundary.");
        return;
    }
    if (invalid || noPin) { return; }

    $("sendBtn").disabled = true;
    var result = await WWApi.api("/api/requests", {
        method: "POST",
        body: {
            type: "special",
            wasteType: wasteType,
            bags: bags,
            date: date,
            time: timeSlot,
            note: $("notes").value.trim(),
            lat: pin.lat,
            lng: pin.lng,
            pinLabel: $("notes").value.trim() || "Resident pin"
        }
    });
    $("sendBtn").disabled = false;

    if (!result.ok) {
        showToast(result.error || "Could not send request");
        return;
    }

    var pay = await WWApi.api("/api/requests/" + result.request.id + "/pay", { method: "POST", body: {} });
    if (!pay.ok) {
        setFlash("Request created, but payment failed: " + (pay.error || "try again"));
    } else {
        setFlash("Request sent and demo fee paid. Track it here.");
    }
    window.location.href = "request-details.html?id=" + encodeURIComponent(result.request.code);
});

updateSummary();
