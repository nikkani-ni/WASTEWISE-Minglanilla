/* [FILE] Resident disposal report form. Full map: ADJUST.txt */
var reportType = "";
var pin = { lat: null, lng: null };

var now = new Date();
$("whenInput").value = toISODate(now) + "T" + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");

$("typeChoices").addEventListener("click", function (event) {
    var button = event.target.closest(".choice");
    if (!button) { return; }
    var all = $("typeChoices").querySelectorAll(".choice");
    for (var i = 0; i < all.length; i++) { all[i].classList.remove("selected"); }
    button.classList.add("selected");
    reportType = button.getAttribute("data-value");
    $("typeChoices").classList.remove("invalid");
    $("typeError").classList.remove("show");
});

$("photoInput").addEventListener("change", function () {
    var file = $("photoInput").files[0];
    if (!file) { return; }
    if (file.size > 5 * 1024 * 1024) {
        $("photoError").classList.add("show");
        $("photoInput").value = "";
        return;
    }
    $("photoError").classList.remove("show");
    var reader = new FileReader();
    reader.onload = function () {
        $("uploadBox").innerHTML = '<img src="' + reader.result + '" alt="Photo preview"><span class="hint">Click to change the photo</span>';
    };
    reader.readAsDataURL(file);
});

if ($("pinMap") && window.WWMap) {
    WWMap.ready(function () {
        WWMap.createPinMap({
            el: "pinMap",
            onPin: function (p) { pin = p; }
        });
    });
}

$("sendBtn").addEventListener("click", async function () {
    var noType = reportType === "";
    var noPlace = $("placeInput").value.trim() === "";

    $("typeChoices").classList.toggle("invalid", noType);
    $("typeError").classList.toggle("show", noType);
    $("placeInput").classList.toggle("invalid", noPlace);
    $("placeError").classList.toggle("show", noPlace);
    if (noType || noPlace) { return; }
    if (pin.attempted && pin.inBounds === false) {
        showToast("This report can only be pinned within Minglanilla. Choose a place inside the outlined boundary.");
        return;
    }

    var form = new FormData();
    form.append("reportType", reportType);
    form.append("place", $("placeInput").value.trim());
    form.append("details", $("detailsInput").value.trim());
    form.append("whenSeen", $("whenInput").value);
    if (pin.lat) form.append("lat", pin.lat);
    if (pin.lng) form.append("lng", pin.lng);
    if ($("photoInput").files[0]) form.append("photo", $("photoInput").files[0]);

    $("sendBtn").disabled = true;
    var result = await WWApi.api("/api/reports/disposal", { method: "POST", body: form });
    $("sendBtn").disabled = false;

    if (!result.ok) {
        showToast(result.error || "Could not send report");
        return;
    }

    setFlash("Report sent" + (user && user.id !== "guest" ? "" : " anonymously"));
    window.location.href = user && WWApi.getToken() ? "dashboard.html" : "../html-guest/schedules.html";
});
