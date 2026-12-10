/* [FILE] Resident dashboard cards. Full map: ADJUST.txt */
document.addEventListener("ww-data-ready", function () {
    var hour = new Date().getHours();
    var greeting = hour < 12 ? "Good morning," : hour < 18 ? "Good afternoon," : "Good evening,";
    var guest = !window.WWApi || !WWApi.getToken();
    $("greeting").textContent = guest ? "Overview" : greeting;
    $("firstName").textContent = guest ? "No pickup to track yet" : (user.fullName || "Friend").split(" ")[0];

    var next = null;
    for (var i = 0; i < data.requests.length; i++) {
        var r = data.requests[i];
        if (!r.cancelled && !r.failed && r.stage < 4) {
            if (next === null || r.date < next.date) { next = r; }
        }
    }

    if (next === null) {
        $("heroLabel").textContent = "";
        $("heroDate").textContent = guest ? "Track stays empty until you request a pickup" : "No pickups yet";
        $("heroInfo").textContent = guest
            ? "Browse the schedule and guidelines without an account. An account is only needed when you send a special pickup."
            : "Need your waste collected? It only takes a minute.";
        $("heroBtn").textContent = "Schedule a pickup";
        $("heroBtn").href = "schedule-pickup.html";
        $("heroSteps").classList.add("hide");
    } else {
        var shortDate = formatDate(next.date).replace(/, \d{4}$/, "");
        $("heroDate").textContent = weekday(next.date) + ", " + shortDate;
        $("heroInfo").textContent = next.time + " · " + bagsText(next.bags) + " of " + String(next.wasteType || next.type || "").toLowerCase();
        $("heroBtn").href = "request-details.html?id=" + encodeURIComponent(next.id);
        $("heroSteps").classList.remove("hide");

        var steps = $("heroSteps").children;
        for (var s = 0; s < steps.length; s++) {
            if (s < next.stage) { steps[s].className = "done"; }
            else if (s === next.stage) { steps[s].className = "current"; }
            else { steps[s].className = ""; }
        }
    }

    var openCount = 0;
    var completed = 0;
    for (var k = 0; k < data.requests.length; k++) {
        var status = statusOf(data.requests[k]);
        if (status === "pending" || status === "active") { openCount++; }
        if (status === "completed") { completed++; }
    }
    $("statTotal").textContent = data.requests.length;
    $("statOpen").textContent = openCount;
    $("statDone").textContent = completed;

    var html = "";
    for (var n = 0; n < data.notifications.length && n < 3; n++) {
        var note = data.notifications[n];
        html += '<div class="row-item' + (note.unread ? " unread" : "") + '">' +
                "<div><b>" + escapeHtml(note.title) + "</b><p>" + escapeHtml(note.text) + "</p></div>" +
                "<time>" + escapeHtml(note.when) + "</time></div>";
    }
    $("updatesList").innerHTML = html || '<p class="empty">No updates yet.</p>';

    var searchForm = document.getElementById("heroSearchForm");
    if (searchForm) {
        searchForm.addEventListener("submit", function (e) {
            e.preventDefault();
            var q = (document.getElementById("heroSearchInput").value || "").trim().toLowerCase();
            if (!q) return;
            if (q.indexOf("report") !== -1) location.href = "report-disposal.html";
            else if (q.indexOf("special") !== -1 || q.indexOf("request") !== -1) location.href = "my-requests.html";
            else if (q.indexOf("guide") !== -1 || q.indexOf("about") !== -1) location.href = "about.html#guidelines";
            else if (q.indexOf("notif") !== -1) location.href = "notifications.html";
            else location.href = "view-schedule.html";
        });
    }

    if (typeof WWMap !== "undefined" && document.getElementById("residentMap")) {
        WWApi.api("/api/public/pins").then(function (result) {
            WWMap.ready(function () {
                var mapApi = WWMap.createPinMap({
                    el: "residentMap",
                    interactive: false,
                    pins: result && result.pins ? result.pins : [],
                    darkBase: true,
                    placeLabels: true,
                    showAttribution: false
                });
                if (!window.WWTrack || !mapApi || !mapApi.map) return;
                var track = WWTrack.attach(mapApi.map, {
                    statusEl: "residentTrackStatus",
                    emptyText: "No collector truck is sharing location right now. When a collector shares GPS, they appear here.",
                    fit: true
                });
                var trackBtn = document.getElementById("residentTrackBtn");
                var routeBtn = document.getElementById("residentRouteBtn");
                async function residentFollow() {
                    await track.refresh();
                    var mapEl = document.getElementById("residentMap");
                    if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    await track.focusCollector();
                }
                if (trackBtn) trackBtn.addEventListener("click", residentFollow);
                if (routeBtn) routeBtn.addEventListener("click", residentFollow);
            });
        });
    }
});
