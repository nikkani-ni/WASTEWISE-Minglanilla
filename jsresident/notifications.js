function showNotifications() {
    var list = data.notifications;
    if (list.length === 0) {
        $("groupsBox").innerHTML = '<div class="card empty">You are all caught up.</div>';
        return;
    }

    var groups = [];
    for (var i = 0; i < list.length; i++) {
        if (groups.indexOf(list[i].when) === -1) { groups.push(list[i].when); }
    }

    var html = "";
    for (var g = 0; g < groups.length; g++) {
        html += '<h3 class="group-label">' + escapeHtml(groups[g]) + '</h3><div class="card list-card">';
        for (var n = 0; n < list.length; n++) {
            if (list[n].when !== groups[g]) { continue; }
            html += '<div class="row-item' + (list[n].unread ? " unread" : "") + '">' +
                    "<div><b>" + escapeHtml(list[n].title) + "</b><p>" + escapeHtml(list[n].text) + "</p></div>" +
                    "<time>" + escapeHtml(list[n].when) + "</time></div>";
        }
        html += "</div>";
    }
    $("groupsBox").innerHTML = html;
}

$("readAllBtn").addEventListener("click", async function () {
    await WWApi.api("/api/notifications/read-all", { method: "POST", body: {} });
    await refreshData();
    updateBadges();
    showNotifications();
    showToast("All notifications marked as read");
});

document.addEventListener("ww-data-ready", showNotifications);
