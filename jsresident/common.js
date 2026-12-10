/* [FILE] Shared resident helpers: dates, badges, toasts, profile fill.
   [ADJUST] Badge words — statusOf and statusLabel
   Full map: ADJUST.txt */

function $(id) { return document.getElementById(id); }

function formatDate(iso) {
    var d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function weekday(iso) {
    var d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-US", { weekday: "long" });
}

function toISODate(d) {
    var month = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + month + "-" + day;
}

function bagsText(n) { return n + (n === 1 ? " bag" : " bags"); }

/* [ADJUST] Which badge a request gets */
function statusOf(r) {
    if (r.staffStatus === "rejected" || (r.cancelled && r.staffStatus === "rejected")) { return "cancelled"; }
    if (r.cancelled) { return "cancelled"; }
    if (r.failed) { return "failed"; }
    if (r.staffStatus === "needs_info") { return "pending"; }
    if (r.overdue && r.stage < 4) { return "active"; }
    if (r.stage === 0) { return "pending"; }
    if (r.stage === 4) { return "completed"; }
    return "active";
}

function statusLabel(r) {
    if (r.statusLabel) { return r.statusLabel; }
    if (r.failed) { return "Failed"; }
    var s = statusOf(r);
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function badgeHtml(r) {
    var cls = statusOf(r);
    if (r.failed) { cls = "cancelled"; }
    return '<span class="badge ' + cls + '">' + escapeHtml(statusLabel(r)) + "</span>";
}

function findRequest(id) {
    for (var i = 0; i < data.requests.length; i++) {
        if (data.requests[i].id === id || data.requests[i].dbId === id || data.requests[i].code === id) {
            return data.requests[i];
        }
    }
    return null;
}

function unreadCount() {
    var n = 0;
    for (var i = 0; i < data.notifications.length; i++) {
        if (data.notifications[i].unread) { n++; }
    }
    return n;
}

function addNotification() { /* server creates notifications now */ }

function updateBadges() {
    var n = unreadCount();
    var counters = document.querySelectorAll(".count");
    for (var i = 0; i < counters.length; i++) {
        counters[i].textContent = n;
        counters[i].classList.toggle("hide", n === 0);
    }
}

function showToast(message) {
    var box = $("toast");
    if (!box) return;
    box.textContent = message;
    box.classList.add("show");
    clearTimeout(box.timer);
    box.timer = setTimeout(function () { box.classList.remove("show"); }, 2600);
}

function setFlash(message) { sessionStorage.setItem("ww_flash", message); }

function initials(name) {
    var words = String(name || "").split(" ").filter(function (w) { return w !== ""; });
    var text = "";
    for (var i = 0; i < words.length && i < 2; i++) { text += words[i].charAt(0).toUpperCase(); }
    return text || "R";
}

function logout() {
    if (window.WWApi) WWApi.logout();
    else {
        sessionStorage.removeItem("loggedInUser");
        localStorage.removeItem("loggedInUser");
    }
    window.location.href = "../html/login.html";
}

function escapeHtml(value) {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

async function saveUserProfile(changes) {
    var result = await WWApi.api("/api/auth/profile", {
        method: "PUT",
        body: {
            fullName: changes.fullName,
            email: changes.email,
            phone: changes.phone,
            barangay: changes.barangay,
            address: changes.address
        }
    });
    if (!result.ok) return result;
    var remembered = localStorage.getItem("ww_token") !== null;
    WWApi.setSession(WWApi.getToken(), result.user, remembered);
    user = result.user;
    fillPage();
    return { ok: true };
}

function fillPage() {
    if (!user) return;
    if (user.guest) {
        document.querySelectorAll("[data-name]").forEach(function (item) { item.textContent = "Not signed in"; });
        document.querySelectorAll("[data-initials]").forEach(function (item) { item.textContent = "—"; });
        document.querySelectorAll("[data-email], [data-phone]").forEach(function (item) { item.textContent = "Not provided"; });
        document.querySelectorAll("[data-address]").forEach(function (item) { item.textContent = "Barangay, street, and purok are saved after you sign in"; });
        return;
    }
    var hasEmail = (user.email || "").indexOf("@") !== -1;
    var phone = user.phone || (!hasEmail && user.email) || "Not provided";
    var email = hasEmail ? user.email : "Not provided";
    var items, i;

    items = document.querySelectorAll("[data-name]");
    for (i = 0; i < items.length; i++) { items[i].textContent = user.fullName; }
    items = document.querySelectorAll("[data-initials]");
    for (i = 0; i < items.length; i++) { items[i].textContent = initials(user.fullName); }
    items = document.querySelectorAll("[data-email]");
    for (i = 0; i < items.length; i++) { items[i].textContent = email; }
    items = document.querySelectorAll("[data-phone]");
    for (i = 0; i < items.length; i++) { items[i].textContent = phone; }
    items = document.querySelectorAll("[data-address]");
    for (i = 0; i < items.length; i++) { items[i].textContent = user.address || "Purok 4, Minglanilla, Cebu"; }
    items = document.querySelectorAll("[data-role]");
    for (i = 0; i < items.length; i++) { items[i].textContent = user.role || "Resident"; }
    items = document.querySelectorAll("[data-role-line]");
    for (i = 0; i < items.length; i++) {
        var area = user.barangay || "Minglanilla";
        items[i].textContent = (user.role || "Resident") + " · " + area;
    }
    items = document.querySelectorAll("[data-barangay]");
    for (i = 0; i < items.length; i++) { items[i].textContent = user.barangay || "Minglanilla"; }

    items = document.querySelectorAll("[data-logout]");
    for (i = 0; i < items.length; i++) {
        items[i].removeEventListener("click", logout);
        items[i].addEventListener("click", logout);
    }

    updateBadges();

    var flash = sessionStorage.getItem("ww_flash");
    if (flash) {
        sessionStorage.removeItem("ww_flash");
        showToast(flash);
    }

    if (document.body && getComputedStyle(document.body).getPropertyValue("--css-loaded").trim() !== "1") {
        if (!document.getElementById("cssMissingBanner")) {
            var box = document.createElement("div");
            box.id = "cssMissingBanner";
            box.style.cssText = "background:#fff3cd;color:#664d03;padding:12px 16px;font:14px Arial,sans-serif;border-bottom:2px solid #e0a800";
            box.textContent = "Start the app with npm start inside the server folder, then open http://localhost:3000";
            document.body.insertBefore(box, document.body.firstChild);
        }
    }
}

document.addEventListener("ww-data-ready", function () {
    fillPage();
});
fillPage();
