/* [FILE] Resident session, pickup times, and the fee shown on the form.
   [ADJUST] TIME_SLOTS and SPECIAL_FEE (keep SPECIAL_FEE equal to server/index.js)
   Full map: ADJUST.txt */
var TIME_SLOTS = ["8:00 AM – 10:00 AM", "10:00 AM – 12:00 NN", "1:00 PM – 3:00 PM"]; /* [ADJUST] Pickup time choices */
var SPECIAL_FEE = 200; /* [ADJUST] Fee shown on the form. Must match SPECIAL_FEE in server/index.js */

function getLoggedInUser() {
    return window.WWApi ? WWApi.getUser() : null;
}

var user = getLoggedInUser();
var needsAuth = !/\/html\/(home|about|contact|login|register)\.html$/i.test(location.pathname)
    && !/guest-/i.test(location.pathname)
    && location.pathname.indexOf("/html-guest/") === -1;

if (!user || !(window.WWApi && WWApi.getToken())) {
    user = { id: "guest", fullName: "", email: "", phone: "", role: "Resident", guest: true };
}

var data = {
    requests: [],
    notifications: [],
    emailOn: true,
    pushOn: true
};

function mapApiRequest(r) {
    return {
        id: r.code || r.id,
        dbId: r.id,
        code: r.code,
        type: r.type,
        date: r.date,
        time: r.time,
        wasteType: r.wasteType,
        typeLabel: r.wasteType,
        bags: r.bags,
        stage: r.stage,
        note: r.note || "",
        collector: r.collector ? r.collector.fullName : "",
        collectorProfile: r.collector || null,
        cancelled: Boolean(r.cancelled),
        failed: Boolean(r.failed),
        failedReason: r.failedReason || "",
        staffStatus: r.staffStatus || "",
        staffRemark: r.staffRemark || "",
        statusLabel: r.statusLabel || "",
        overdue: Boolean(r.overdue),
        lat: r.lat,
        lng: r.lng,
        pinLabel: r.pinLabel || "",
        feeAmount: r.feeAmount,
        feePaid: Boolean(r.feePaid),
        paymentMethod: r.paymentMethod || "",
        barangayStatus: r.barangayStatus
    };
}

async function refreshData() {
    if (!window.WWApi || !WWApi.getToken()) return data;
    var reqs = await WWApi.api("/api/requests");
    var notes = await WWApi.api("/api/notifications");
    data.requests = (reqs.ok && reqs.requests ? reqs.requests : []).map(mapApiRequest);
    data.notifications = (notes.ok && notes.notifications ? notes.notifications : []).map(function (n) {
        return { id: n.id, title: n.title, text: n.text, when: n.when, unread: n.unread };
    });
    return data;
}

function saveData() {
    /* server is the real memory now — kept so old calls do not crash */
}

async function whenDataReady(callback) {
    try {
        await refreshData();
    } catch (e) {
        console.warn("Could not refresh data", e);
    }
    function publish() {
        if (typeof callback === "function") callback();
        document.dispatchEvent(new CustomEvent("ww-data-ready"));
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", publish);
    else publish();
}

whenDataReady();
