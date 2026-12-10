/* [FILE] Resident request list. Full map: ADJUST.txt */
var filter = "all";
var requestPageSize = 10;
var visibleRequestCount = requestPageSize;

function countFor(name) {
    if (name === "all") { return data.requests.length; }
    var n = 0;
    for (var i = 0; i < data.requests.length; i++) {
        if (statusOf(data.requests[i]) === name) { n++; }
    }
    return n;
}

function showRequests() {
    var chips = document.querySelectorAll(".chip");
    for (var c = 0; c < chips.length; c++) {
        var name = chips[c].getAttribute("data-filter");
        var label = name.charAt(0).toUpperCase() + name.slice(1);
        chips[c].textContent = label + " (" + countFor(name) + ")";
        chips[c].classList.toggle("selected", name === filter);
    }

    var cards = [];
    for (var i = 0; i < data.requests.length; i++) {
        var r = data.requests[i];
        if (filter !== "all" && statusOf(r) !== filter) { continue; }
        var waste = r.wasteType || r.type || "";
        cards.push('<article class="request-summary">' +
            '<div class="request-summary-main"><b>#' + escapeHtml(r.code || r.id) + '</b><span>' +
            escapeHtml(waste) + ' · ' + escapeHtml(bagsText(r.bags)) + '</span></div>' +
            '<div class="request-summary-date"><b>' + escapeHtml(formatDate(r.date)) + '</b><span>' +
            escapeHtml(r.time) + '</span></div>' +
            '<div class="request-summary-action">' + badgeHtml(r) +
            '<a class="btn btn-light btn-small" href="request-details.html?id=' + encodeURIComponent(r.id) + '">View details</a></div>' +
            '</article>');
    }

    if (cards.length === 0) {
        $("tableCard").classList.add("hide");
        $("emptyCard").classList.remove("hide");
        $("emptyText").textContent = (!window.WWApi || !WWApi.getToken())
            ? "No request to track yet. A special pickup appears here after you pay ₱200."
            : "No " + (filter === "all" ? "" : filter + " ") + "requests yet.";
    } else {
        $("tableCard").classList.remove("hide");
        $("emptyCard").classList.add("hide");
        visibleRequestCount = Math.min(visibleRequestCount, cards.length);
        $("requestCards").innerHTML = cards.slice(0, visibleRequestCount).join("") +
            (cards.length > visibleRequestCount ? '<div class="list-pagination"><span>Showing ' + visibleRequestCount + ' of ' + cards.length + ' requests</span><button type="button" class="btn btn-light btn-small" data-request-more>Show 10 more</button></div>' :
            (cards.length > requestPageSize ? '<div class="list-pagination"><span>All ' + cards.length + ' requests shown</span><button type="button" class="text-link" data-request-less>Show fewer</button></div>' : ""));
    }
}

$("chips").addEventListener("click", function (event) {
    var chip = event.target.closest(".chip");
    if (!chip) { return; }
    filter = chip.getAttribute("data-filter");
    visibleRequestCount = requestPageSize;
    showRequests();
});

$("requestCards").addEventListener("click", function (event) {
    if (event.target.closest("[data-request-more]")) visibleRequestCount += requestPageSize;
    else if (event.target.closest("[data-request-less]")) visibleRequestCount = requestPageSize;
    else return;
    showRequests();
});

document.addEventListener("ww-data-ready", showRequests);
