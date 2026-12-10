/* [FILE] Profile editor. Full map: ADJUST.txt */
// WASTE WISE (resident) - edit and save the authenticated resident's profile.
var profileForm = $("profileEditor");
var editProfileButton = $("editBtn");
var barangayEl = $("profileBarangay");
var purokEl = $("profilePurok");
var subdivisionEl = $("profileSubdivision");
var places = window.MINGLANILLA_PLACES || [];

if (user.guest) {
    document.querySelector(".page-sub").textContent = "Sign in to save your name, email, phone, barangay, and street. An account is only required when you request a special pickup.";
    editProfileButton.textContent = "Login or register";
    editProfileButton.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.location.href = "../html/login.html?next=" + encodeURIComponent("../html-resident/my-profile.html");
    }, true);
}

function mountPick(select) {
    if (!select || select._pickMounted) return;
    select._pickMounted = true;
    var wrap = document.createElement("div");
    wrap.className = "pick-menu";
    var button = document.createElement("button");
    button.type = "button";
    button.className = "pick-menu-btn";
    var menu = document.createElement("div");
    menu.className = "pick-menu-list";
    menu.hidden = true;
    menu.setAttribute("role", "listbox");
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(button);
    wrap.appendChild(menu);
    select.classList.add("pick-native");
    select.setAttribute("aria-hidden", "true");
    select.tabIndex = -1;
    wrap.appendChild(select);

    function paint() {
        var current = select.options[select.selectedIndex];
        button.textContent = current ? current.textContent : "Select";
        button.disabled = select.disabled;
        menu.innerHTML = "";
        Array.prototype.forEach.call(select.options, function (option) {
            var item = document.createElement("button");
            item.type = "button";
            item.className = "pick-menu-item";
            item.textContent = option.textContent;
            item.setAttribute("role", "option");
            if (option.value === select.value) item.setAttribute("aria-selected", "true");
            item.addEventListener("click", function () {
                select.value = option.value;
                menu.hidden = true;
                select.dispatchEvent(new Event("change"));
                paint();
            });
            menu.appendChild(item);
        });
    }

    button.addEventListener("click", function () {
        if (select.disabled) return;
        var open = menu.hidden;
        document.querySelectorAll(".pick-menu-list").forEach(function (node) { node.hidden = true; });
        menu.hidden = !open;
    });
    document.addEventListener("click", function (event) {
        if (!wrap.contains(event.target)) menu.hidden = true;
    });
    select.addEventListener("change", paint);
    select._paintPick = paint;
    paint();
}

function fillSelect(select, values, includeNone) {
    if (!select) return;
    select.innerHTML = '<option value="">Select</option>';
    if (includeNone) {
        var noneOpt = document.createElement("option");
        noneOpt.value = "None";
        noneOpt.textContent = "None";
        select.appendChild(noneOpt);
    }
    (values || []).forEach(function (val) {
        var opt = document.createElement("option");
        if (typeof val === "object") {
            opt.value = val.name;
            opt.textContent = val.label || val.name;
        } else {
            opt.value = val;
            opt.textContent = val;
        }
        select.appendChild(opt);
    });
    if (select._paintPick) select._paintPick();
}

function findPlace(name) {
    var needle = String(name || "").trim().toLowerCase();
    return places.find(function (p) {
        return p.name.toLowerCase() === needle || (p.label || "").toLowerCase() === needle;
    }) || null;
}

function updateSubLocationOptions(selectedBarangay, prePurok, preSub) {
    var place = findPlace(selectedBarangay);
    if (!place) {
        purokEl.disabled = true;
        subdivisionEl.disabled = true;
        fillSelect(purokEl, [], false);
        fillSelect(subdivisionEl, [], false);
        return;
    }
    purokEl.disabled = false;
    subdivisionEl.disabled = false;
    fillSelect(purokEl, place.puroks || [], true);
    fillSelect(subdivisionEl, place.subdivisions || [], true);
    if (prePurok) purokEl.value = prePurok;
    if (preSub) subdivisionEl.value = preSub;
    if (purokEl._paintPick) purokEl._paintPick();
    if (subdivisionEl._paintPick) subdivisionEl._paintPick();
}

fillSelect(barangayEl, places, false);
mountPick(barangayEl);
mountPick(purokEl);
mountPick(subdivisionEl);

barangayEl.addEventListener("change", function () {
    updateSubLocationOptions(barangayEl.value);
});

function populateProfileForm() {
	$("profileName").value = user.fullName || "";
	$("profileEmail").value = (user.email || "").indexOf("@") !== -1 ? user.email : "";
	$("profilePhone").value = user.phone || ((user.email || "").indexOf("@") === -1 ? user.email : "");

    var place = findPlace(user.barangay || "");
	barangayEl.value = place ? place.name : (user.barangay || "");
    if (barangayEl._paintPick) barangayEl._paintPick();

	var addressDetails = user.addressDetails || "";
	if (!addressDetails && user.address) {
		addressDetails = user.address.split(",").map(function (part) { return part.trim(); })
			.filter(function (part) { return !/^(minglanilla|cebu(?:\s+6046)?|philippines)$/i.test(part) && part.toLowerCase() !== String(user.barangay || "").toLowerCase(); })
            .join(", ");
	}

    var prePurok = "";
    var preSub = "";
    var remaining = [];
    if (place && addressDetails) {
        addressDetails.split(",").map(function (s) { return s.trim(); }).filter(Boolean).forEach(function (part) {
            var pMatch = (place.puroks || []).find(function (p) { return p.toLowerCase() === part.toLowerCase(); });
            var sMatch = (place.subdivisions || []).find(function (s) { return s.toLowerCase() === part.toLowerCase(); });
            if (pMatch && !prePurok) prePurok = pMatch;
            else if (sMatch && !preSub) preSub = sMatch;
            else remaining.push(part);
        });
    } else if (addressDetails) {
        remaining.push(addressDetails);
    }

    updateSubLocationOptions(barangayEl.value, prePurok, preSub);
	$("profileAddressDetails").value = remaining.join(", ");
	$("profileFormStatus").textContent = "";
}

function openProfileEditor(focusEmail) {
	populateProfileForm();
	profileForm.classList.remove("hide");
	editProfileButton.setAttribute("aria-expanded", "true");
	if (focusEmail) { $("profileEmail").focus(); }
}

function closeProfileEditor() {
	profileForm.classList.add("hide");
	editProfileButton.setAttribute("aria-expanded", "false");
	profileForm.reset();
	["profileName", "profileEmail", "profilePhone", "profileBarangay"].forEach(function (id) {
		$(id).classList.remove("invalid");
	});
	document.querySelectorAll("#profileEditor .error-text").forEach(function (error) {
		error.classList.remove("show");
	});
	$("profileFormStatus").textContent = "";
}

editProfileButton.addEventListener("click", function () {
	if (profileForm.classList.contains("hide")) { openProfileEditor(false); }
	else { closeProfileEditor(); }
});

$("cancelEditBtn").addEventListener("click", closeProfileEditor);

profileForm.addEventListener("submit", function (event) {
	event.preventDefault();

	var name = $("profileName").value.trim();
	var email = $("profileEmail").value.trim();
	var phone = $("profilePhone").value.trim();
	var barangay = barangayEl.value;
    var purok = purokEl.value && purokEl.value !== "None" ? purokEl.value : "";
    var subdivision = subdivisionEl.value && subdivisionEl.value !== "None" ? subdivisionEl.value : "";
	var extra = $("profileAddressDetails").value.trim();
    var detailParts = [extra, purok, subdivision].filter(Boolean);
    var addressDetails = detailParts.join(", ");
	var address = (addressDetails ? addressDetails + ", " : "") + barangay + ", Minglanilla, Cebu 6046";

	var emailInvalid = email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
	var phoneDigits = phone.replace(/\D/g, "").length;
	var phoneInvalid = (phone !== "" && (phoneDigits < 7 || phoneDigits > 15)) || (email === "" && phone === "");
	var nameInvalid = name.length < 2;
	var barangayInvalid = barangay === "";

	$("profileName").classList.toggle("invalid", nameInvalid);
	$("profileNameError").classList.toggle("show", nameInvalid);
	$("profileEmail").classList.toggle("invalid", emailInvalid);
	$("profileEmailError").classList.toggle("show", emailInvalid);
	$("profilePhone").classList.toggle("invalid", phoneInvalid);
	$("profilePhoneError").classList.toggle("show", phoneInvalid);
	barangayEl.classList.toggle("invalid", barangayInvalid);
	$("profileBarangayError").classList.toggle("show", barangayInvalid);

	if (nameInvalid || emailInvalid || phoneInvalid || barangayInvalid) {
		$("profileFormStatus").textContent = "Please correct the highlighted information.";
		return;
	}

	saveUserProfile({
		fullName: name,
		email: email || phone,
		phone: phone,
		barangay: barangay,
		addressDetails: addressDetails,
		address: address
	}).then(function (saved) {
		if (!saved.ok) {
			$("profileFormStatus").textContent = saved.error;
			return;
		}
		closeProfileEditor();
		showToast("Profile updated");
	});
});

if (window.location.hash === "#edit" || window.location.hash === "#edit-email") {
	openProfileEditor(window.location.hash === "#edit-email");
}
