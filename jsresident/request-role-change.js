/* [FILE] Role-change form. Full map: ADJUST.txt */
$("sendBtn").addEventListener("click", async function () {
    var noRole = $("roleSelect").value === "";
    var noReason = $("reasonInput").value.trim() === "";

    $("roleSelect").classList.toggle("invalid", noRole);
    $("roleError").classList.toggle("show", noRole);
    $("reasonInput").classList.toggle("invalid", noReason);
    $("reasonError").classList.toggle("show", noReason);
    if (noRole || noReason) { return; }

    var result = await WWApi.api("/api/role-change", {
        method: "POST",
        body: {
            wantedRole: $("roleSelect").value,
            reason: $("reasonInput").value.trim()
        }
    });
    if (!result.ok) {
        showToast(result.error || "Could not send request");
        return;
    }
    setFlash("Request sent to the administrator");
    window.location.href = "settings.html";
});
