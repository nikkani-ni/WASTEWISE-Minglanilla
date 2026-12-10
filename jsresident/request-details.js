/* [FILE] One resident request. Full map: ADJUST.txt */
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
        $("dFee").textContent = request.feePaid
            ? ("Paid ₱" + request.feeAmount)
            : (request.paymentMethod === "cash"
                ? ("Cash on pickup · Unpaid ₱" + (request.feeAmount || SPECIAL_FEE))
                : ("Unpaid ₱" + (request.feeAmount || SPECIAL_FEE)));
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
    if ($("payActions")) {
        $("payActions").classList.toggle("hide", request.cancelled || request.feePaid || request.type === "regular");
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
            var mapApi = WWMap.createPinMap({
                el: "detailMap",
                interactive: false,
                lat: request.lat,
                lng: request.lng,
                center: [request.lat, request.lng],
                darkBase: true,
                placeLabels: true,
                showAttribution: false
            });
            if (!window.WWTrack || !mapApi || !mapApi.map) return;
            var track = WWTrack.attach(mapApi.map, {
                statusEl: "detailTrackStatus",
                emptyText: "Collector is not sharing a live location yet.",
                fit: false
            });
            var trackBtn = document.getElementById("detailTrackBtn");
            var routeBtn = document.getElementById("detailRouteBtn");
            function openDetailRoute() {
                var list = track.getCollectors();
                var match = list.find(function (c) {
                    return (c.jobs || []).some(function (j) {
                        return String(j.id) === String(request.dbId || request.id) || String(j.code) === String(request.id);
                    });
                }) || list[0];
                if (match && match.lat != null && match.lng != null) {
                    track.openRoute({
                        fromLat: match.lat,
                        fromLng: match.lng,
                        toLat: request.lat,
                        toLng: request.lng,
                        requestId: request.dbId || request.id,
                        collectorId: match.collectorId,
                        label: (match.fullName || "Collector") + " → stop"
                    });
                    return;
                }
                var stLabel = match && match.trackingStatusLabel ? match.trackingStatusLabel : "Inactive";
                track.setStatus("Collector GPS: " + stLabel + " — live route will appear once the collector shares their GPS location.");
            }
            if (trackBtn) {
                trackBtn.addEventListener("click", async function () {
                    await track.refresh();
                    var mapEl = document.getElementById("detailMap") || document.querySelector(".pin-map");
                    if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    openDetailRoute();
                });
            }
            if (routeBtn) routeBtn.addEventListener("click", openDetailRoute);
            if (request.stage >= 2 && !request.cancelled) track.refresh();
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

    if ($("payActions")) {
        $("payActions").addEventListener("click", async function (event) {
            var button = event.target.closest("[data-method]");
            if (!button) return;
            button.disabled = true;
            var result = await WWApi.api("/api/requests/" + encodeURIComponent(request.dbId || request.id) + "/pay", {
                method: "POST",
                body: { method: button.getAttribute("data-method"), page: "request-details.html" }
            });
            button.disabled = false;
            if (!result.ok) {
                showToast(result.error || "Could not start payment");
                return;
            }
            if (result.paid || result.cashPending) {
                await refreshData();
                request = findRequest(id);
                showRequest();
                showToast(result.cashPending ? "Cash on pickup selected — collector will mark paid upon receiving cash" : "Payment recorded");
                return;
            }
            if (result.checkoutUrl && result.hosted) {
                window.location.href = result.checkoutUrl;
                return;
            }
            if (result.checkoutUrl) {
                window.open(result.checkoutUrl, "_blank", "noopener");
                showToast(button.getAttribute("data-method") === "gcash" ? "GCash is open in a new tab." : "PayMongo is open in a new tab.");
            }
        });
    }

    (function confirmCheckoutReturn() {
        var params = new URLSearchParams(window.location.search);
        if (!window.WWApi || !WWApi.getToken()) return;
        if (params.get("checkout") === "cancel") {
            showToast("Payment cancelled. The request stays unpaid.");
            return;
        }
        if (params.get("checkout") !== "success") return;
        var requestKey = request.dbId || request.id;
        WWApi.api("/api/requests/" + encodeURIComponent(requestKey) + "/confirm-payment", { method: "POST", body: {} })
            .then(async function (result) {
                if (!result.ok) {
                    showToast(result.error || "Payment is not confirmed yet.");
                    return;
                }
                await refreshData();
                request = findRequest(id);
                showRequest();
                showToast("Payment confirmed");
            });
    })();

    showRequest();
});
