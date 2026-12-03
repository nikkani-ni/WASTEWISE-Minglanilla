var id = new URLSearchParams(window.location.search).get("id");
var request = null;

var messages = [
    "Waiting for staff to verify your request.",
    "Verified. A collector will be assigned soon.",
    "Collector assigned.",
    "Your collector is on the way. Bring your waste to the collection point.",
    "Collected. Thank you for keeping your barangay clean."
];

function showRequest() {
    $("detTitle").textContent = "Request #" + request.id;
    $("detBadge").textContent = statusLabel(request);
    $("detBadge").className = "badge " + statusOf(request);

    $("dDate").textContent = weekday(request.date) + ", " + formatDate(request.date);
    $("dTime").textContent = request.time;
    $("dType").textContent = request.wasteType || request.type || "";
    $("dBags").textContent = bagsText(request.bags);
    $("rowNote").classList.toggle("hide", !request.note);
    $("dNote").textContent = request.note || "";

    if ($("dFee")) {
        $("dFee").textContent = request.feePaid ? ("Paid ₱" + request.feeAmount) : ("Unpaid ₱" + (request.feeAmount || SPECIAL_FEE));
    }
    if ($("dCollector")) {
        $("dCollector").textContent = request.collector || "Not assigned yet";
    }
    if ($("collectorBio") && request.collectorProfile) {
        $("collectorBio").textContent = request.collectorProfile.bio || "Assigned waste collector";
        $("collectorBio").classList.remove("hide");
    }

    var timeline = $("timeline");
    var items = timeline.children;

    if (request.cancelled) {
        $("detMessage").textContent = "You cancelled this request.";
        timeline.classList.add("hide");
    } else {
        timeline.classList.remove("hide");
        var message = messages[request.stage];
        if (request.stage === 2 && request.collector) { message = "Collector assigned: " + request.collector + "."; }
        $("detMessage").textContent = message;

        for (var i = 0; i < items.length; i++) {
            var done = i < request.stage || request.stage === 4;
            var current = i === request.stage && request.stage < 4;
            items[i].className = done ? "done" : current ? "current" : "";
            items[i].querySelector(".dot").textContent = done ? "✓" : "";

            var sub = items[i].querySelector("small");
            if (i > request.stage) { sub.textContent = "Upcoming"; }
            else if (i === 2 && request.collector) { sub.textContent = "Assigned to " + request.collector; }
            else { sub.textContent = sub.getAttribute("data-text"); }
        }
    }

    $("cancelBtn").classList.toggle("hide", request.cancelled || request.stage !== 0);
    if ($("payBtn")) {
        $("payBtn").classList.toggle("hide", request.cancelled || request.feePaid || request.type === "regular");
    }

    if ($("route")) {
        $("route").style.display = (!request.cancelled && request.stage === 3) ? "inline" : "none";
    }
    if ($("mapNote")) {
        if (request.stage === 3 && !request.cancelled) $("mapNote").textContent = "Your collector is on the way.";
        else if (request.stage === 4 && !request.cancelled) $("mapNote").textContent = "This pickup is complete.";
        else $("mapNote").textContent = "Live location shows once your collector is on the way.";
    }

    if (request.lat && request.lng && window.WWMap) {
        WWMap.ready(function () {
            WWMap.createPinMap({
                el: "detailMap",
                interactive: false,
                lat: request.lat,
                lng: request.lng,
                center: [request.lat, request.lng]
            });
        });
    }
}

document.addEventListener("ww-data-ready", function () {
    request = findRequest(id);

    if (request === null) {
        $("detailBox").classList.add("hide");
        $("notFound").classList.remove("hide");
        return;
    }

    var steps = $("timeline").children;
    for (var s = 0; s < steps.length; s++) {
        var small = steps[s].querySelector("small");
        small.setAttribute("data-text", small.textContent);
    }

    $("cancelBtn").addEventListener("click", async function () {
        var result = await WWApi.api("/api/requests/" + encodeURIComponent(request.dbId || request.id) + "/cancel", { method: "POST", body: {} });
        if (!result.ok) {
            showToast(result.error || "Could not cancel");
            return;
        }
        await refreshData();
        request = findRequest(id);
        showRequest();
        showToast("Request cancelled");
    });

    if ($("payBtn")) {
        $("payBtn").addEventListener("click", async function () {
            var result = await WWApi.api("/api/requests/" + encodeURIComponent(request.dbId || request.id) + "/pay", { method: "POST", body: {} });
            if (!result.ok) {
                showToast(result.error || "Payment failed");
                return;
            }
            await refreshData();
            request = findRequest(id);
            showRequest();
            showToast("Demo payment recorded");
        });
    }

    showRequest();
});
