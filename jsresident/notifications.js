/* [FILE] Notification list. Full map: ADJUST.txt */
var notificationPageSize = 20;
var visibleNotificationCount = notificationPageSize;

function showNotifications() {
    var list = data.notifications;
    if (list.length === 0) {
        var guest = !window.WWApi || !WWApi.getToken();
        $("groupsBox").innerHTML = '<div class="card empty">' +
            (guest ? "Pickup updates appear here after you request a special pickup and sign in." : "You are all caught up.") +
            "</div>";
        return;
    }

    var visibleList = list.slice(0, visibleNotificationCount);
    var groups = [];
    for (var i = 0; i < visibleList.length; i++) {
        if (groups.indexOf(visibleList[i].when) === -1) { groups.push(visibleList[i].when); }
    }

    var html = "";
    for (var g = 0; g < groups.length; g++) {
        html += '<h3 class="group-label">' + escapeHtml(groups[g]) + '</h3><div class="card list-card">';
        for (var n = 0; n < visibleList.length; n++) {
            if (visibleList[n].when !== groups[g]) { continue; }
            html += '<div class="row-item' + (visibleList[n].unread ? " unread" : "") + '">' +
                    "<div><b>" + escapeHtml(visibleList[n].title) + "</b><p>" + escapeHtml(visibleList[n].text) + "</p></div>" +
                    "<time>" + escapeHtml(visibleList[n].when) + "</time></div>";
        }
        html += "</div>";
    }
    if (list.length > visibleList.length) {
        html += '<div class="list-pagination"><span>Showing ' + visibleList.length + ' of ' + list.length + ' notifications</span><button type="button" class="btn btn-light btn-small" data-notification-more>Show 20 more</button></div>';
    } else if (list.length > notificationPageSize) {
        html += '<div class="list-pagination"><span>All ' + list.length + ' notifications shown</span><button type="button" class="text-link" data-notification-less>Show fewer</button></div>';
    }
    $("groupsBox").innerHTML = html;
}

$("groupsBox").addEventListener("click", function (event) {
    if (event.target.closest("[data-notification-more]")) visibleNotificationCount += notificationPageSize;
    else if (event.target.closest("[data-notification-less]")) visibleNotificationCount = notificationPageSize;
    else return;
    showNotifications();
});

$("readAllBtn").addEventListener("click", async function () {
    await WWApi.api("/api/notifications/read-all", { method: "POST", body: {} });
    await refreshData();
    updateBadges();
    showNotifications();
    showToast("All notifications marked as read");
});

document.addEventListener("ww-data-ready", showNotifications);
