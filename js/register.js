/* [FILE] Register form steps and error text. Full map: ADJUST.txt */

document.addEventListener("DOMContentLoaded", function () {
    var nextQuery = new URLSearchParams(location.search).get("next") || "";
    if (/^\.\.\/html-resident\/[\w.-]+\.html$/.test(nextQuery)) {
        document.querySelectorAll('a[href="login.html"]').forEach(function (link) {
            link.href = "login.html?next=" + encodeURIComponent(nextQuery);
        });
    }

    const registerForm = document.getElementById("registerForm");

    const fullNameInput = document.getElementById("fullName");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const confirmPasswordInput = document.getElementById("confirmPassword");
    const agreeTermsInput = document.getElementById("agreeTerms");

    const formMessage = document.getElementById("formMessage");

    const nameError = document.getElementById("nameError");
    const emailError = document.getElementById("emailError");
    const passwordError = document.getElementById("passwordError");
    const confirmPasswordError = document.getElementById("confirmPasswordError");
    const termsError = document.getElementById("termsError");

    const menuToggle = document.getElementById("menuToggle");
    const navLinks = document.getElementById("navLinks");

    if (menuToggle && navLinks) {
        menuToggle.addEventListener("click", function () {
            navLinks.classList.toggle("open");

            const isExpanded = navLinks.classList.contains("open");
            menuToggle.setAttribute("aria-expanded", String(isExpanded));
        });

        navLinks.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", function () {
                navLinks.classList.remove("open");
                menuToggle.setAttribute("aria-expanded", "false");
            });
        });

        document.addEventListener("click", function (event) {
            if (
                !menuToggle.contains(event.target) &&
                !navLinks.contains(event.target)
            ) {
                navLinks.classList.remove("open");
                menuToggle.setAttribute("aria-expanded", "false");
            }
        });
    }

    function clearErrors() {
        const errorElements = [
            nameError,
            emailError,
            passwordError,
            confirmPasswordError,
            termsError
        ];

        errorElements.forEach(function (element) {
            if (element) {
                element.textContent = "";
            }
        });

        [
            fullNameInput,
            emailInput,
            passwordInput,
            confirmPasswordInput,
            agreeTermsInput
        ].forEach(function (element) {
            if (element) {
                element.removeAttribute("aria-invalid");
            }
        });

        if (formMessage) {
            formMessage.textContent = "";
            formMessage.classList.remove("success", "error");
        }
    }

    function showError(element, message, inputElement) {
        if (element) {
            element.textContent = message;
        }

        if (inputElement) {
            inputElement.setAttribute("aria-invalid", "true");
        }
    }

    function showFormMessage(message, type) {
        if (!formMessage) return;

        formMessage.textContent = message;
        formMessage.classList.remove("success", "error");
        formMessage.classList.add(type);
    }

    document.querySelectorAll(".show-password").forEach(function (button) {
        button.addEventListener("click", function () {
            const targetId = button.getAttribute("data-target");
            const targetInput = document.getElementById(targetId);

            if (!targetInput) return;

            const isPassword = targetInput.type === "password";

            targetInput.type = isPassword ? "text" : "password";

            button.setAttribute(
                "aria-label",
                isPassword ? "Hide password" : "Show password"
            );

            button.setAttribute(
                "aria-pressed",
                String(isPassword)
            );

            const eyeIcon = button.querySelector(".eye-icon");

            if (eyeIcon) {
                eyeIcon.textContent = isPassword ? "🙈" : "👁";
            }
        });
    });

    function validateFullName() {
        const fullName = fullNameInput
            ? fullNameInput.value.trim()
            : "";

        if (!fullName) {
            showError(nameError, "Please enter your full name.", fullNameInput);
            return false;
        }

        if (fullName.length < 2) {
            showError(nameError, "Name must contain at least 2 characters.", fullNameInput);
            return false;
        }

        return true;
    }

    function validateEmailOrPhone() {
        const contact = emailInput
            ? emailInput.value.trim()
            : "";

        if (!contact) {
            showError(
                emailError,
                "Please enter your email address or phone number.",
                emailInput
            );
            return false;
        }


        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


        const phonePattern = /^\+?[\d\s()-]{7,20}$/;
        const digitCount = contact.replace(/\D/g, "").length;

        const isValidEmail = emailPattern.test(contact);
        const isValidPhone =
            phonePattern.test(contact) &&
            digitCount >= 7 &&
            digitCount <= 15;

        if (!isValidEmail && !isValidPhone) {
            showError(
                emailError,
                "Please enter a valid email address or phone number.",
                emailInput
            );
            return false;
        }

        return true;
    }

    function validatePassword() {
        const password = passwordInput
            ? passwordInput.value
            : "";

        if (!password) {
            showError(passwordError, "Please create a password.", passwordInput);
            return false;
        }

        if (password.length < 8) {
            showError(
                passwordError,
                "Password must be at least 8 characters long.",
                passwordInput
            );
            return false;
        }

        if (!/[A-Za-z]/.test(password)) {
            showError(
                passwordError,
                "Password must contain at least one letter.",
                passwordInput
            );
            return false;
        }

        if (!/\d/.test(password)) {
            showError(
                passwordError,
                "Password must contain at least one number.",
                passwordInput
            );
            return false;
        }

        return true;
    }

    function validateConfirmPassword() {
        const password = passwordInput
            ? passwordInput.value
            : "";

        const confirmPassword = confirmPasswordInput
            ? confirmPasswordInput.value
            : "";

        if (!confirmPassword) {
            showError(
                confirmPasswordError,
                "Please confirm your password.",
                confirmPasswordInput
            );
            return false;
        }

        if (password !== confirmPassword) {
            showError(
                confirmPasswordError,
                "Passwords do not match.",
                confirmPasswordInput
            );
            return false;
        }

        return true;
    }

    function validateTerms() {
        if (!agreeTermsInput || !agreeTermsInput.checked) {
            showError(
                termsError,
                "Please agree to the Terms and Conditions.",
                agreeTermsInput
            );
            return false;
        }

        return true;
    }

    if (fullNameInput) {
        fullNameInput.addEventListener("input", function () {
            if (nameError) nameError.textContent = "";
            fullNameInput.removeAttribute("aria-invalid");
        });
    }

    if (emailInput) {
        emailInput.addEventListener("input", function () {
            if (emailError) emailError.textContent = "";
            emailInput.removeAttribute("aria-invalid");
        });
    }

    if (passwordInput) {
        passwordInput.addEventListener("input", function () {
            if (passwordError) passwordError.textContent = "";
            if (confirmPasswordError) {
                confirmPasswordError.textContent = "";
            }

            passwordInput.removeAttribute("aria-invalid");

            if (confirmPasswordInput) {
                confirmPasswordInput.removeAttribute("aria-invalid");
            }
        });
    }

    if (confirmPasswordInput) {
        confirmPasswordInput.addEventListener("input", function () {
            if (confirmPasswordError) {
                confirmPasswordError.textContent = "";
            }

            confirmPasswordInput.removeAttribute("aria-invalid");
        });
    }

    if (agreeTermsInput) {
        agreeTermsInput.addEventListener("change", function () {
            if (termsError) termsError.textContent = "";
            agreeTermsInput.removeAttribute("aria-invalid");
        });
    }

    var pendingEmail = "";
    var otpForm = document.getElementById("otpForm");
    var otpCodeInput = document.getElementById("otpCode");
    var otpError = document.getElementById("otpError");
    var otpMessage = document.getElementById("otpMessage");
    var devCodeBox = document.getElementById("devCodeBox");
    var otpHint = document.getElementById("otpHint");
    var formTitle = document.getElementById("formTitle");
    var formSubtitle = document.getElementById("formSubtitle");

    function setStep(step) {
        document.querySelectorAll("[data-step-indicator]").forEach(function (el) {
            el.classList.toggle("is-active", el.getAttribute("data-step-indicator") === String(step));
        });
        if (step === 1) {
            if (registerForm) registerForm.classList.remove("hide");
            if (otpForm) otpForm.classList.add("hide");
            if (formTitle) formTitle.textContent = "Create Your Account";
            if (formSubtitle) formSubtitle.textContent = "JOIN WASTEWISE FOR A CLEANER COMMUNITY";
        } else {
            if (registerForm) registerForm.classList.add("hide");
            if (otpForm) otpForm.classList.remove("hide");
            if (formTitle) formTitle.textContent = "Verify your email";
            if (formSubtitle) formSubtitle.textContent = "ENTER THE 6-DIGIT CODE TO CONTINUE";
            if (otpCodeInput) {
                otpCodeInput.value = "";
                otpCodeInput.focus();
            }
        }
    }

    function showOtpMessage(message, type) {
        if (!otpMessage) return;
        otpMessage.textContent = message;
        otpMessage.classList.remove("success", "error");
        otpMessage.classList.add(type);
    }

    function showDevCode(code) {
        if (!devCodeBox) return;
        if (!code) {
            devCodeBox.classList.add("hide");
            devCodeBox.textContent = "";
            return;
        }
        devCodeBox.classList.remove("hide");
        devCodeBox.classList.add("success");
        devCodeBox.textContent = "Your verification code: " + code + " (shown because Gmail is not configured yet)";
        if (otpCodeInput) otpCodeInput.value = code;
    }

    if (registerForm) {
        registerForm.addEventListener("submit", function (event) {
            event.preventDefault();

            clearErrors();

            const isNameValid = validateFullName();
            const isContactValid = validateEmailOrPhone();
            const isPasswordValid = validatePassword();
            const isConfirmPasswordValid = validateConfirmPassword();
            const areTermsAccepted = validateTerms();

            var verifyEmailInput = document.getElementById("verifyEmail");
            var contactValue = emailInput.value.trim();
            var needsExtraEmail = contactValue.indexOf("@") === -1;
            if (needsExtraEmail) {
                var veVal = verifyEmailInput ? verifyEmailInput.value.trim() : "";
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(veVal)) {
                    showError(
                        document.getElementById("verifyEmailError"),
                        "Add a Gmail/email so we can send your OTP code.",
                        verifyEmailInput
                    );
                    showFormMessage("OTP requires an email address.", "error");
                    return;
                }
            }

            const isFormValid =
                isNameValid &&
                isContactValid &&
                isPasswordValid &&
                isConfirmPasswordValid &&
                areTermsAccepted;

            if (!isFormValid) {
                showFormMessage(
                    "Please check the highlighted fields and try again.",
                    "error"
                );
                return;
            }

            if (typeof WW === "undefined" && typeof WWApi === "undefined") {
                showFormMessage("Registration is unavailable. Reload the page and try again.", "error");
                return;
            }

            const submitButton = document.getElementById("registerSubmit") || registerForm.querySelector('[type="submit"]');
            submitButton.disabled = true;
            showFormMessage("Sending verification code…", "success");

            var registerFn = WW && WW.register
                ? WW.register.bind(WW)
                : function (details) { return WWApi.register(details); };

            registerFn({
                fullName: fullNameInput.value.trim(),
                contact: contactValue,
                password: passwordInput.value,
                verifyEmail: verifyEmailInput ? verifyEmailInput.value.trim() : ""
            }).then(function (result) {
                if (!result.ok) {
                    if (result.field === "contact" || result.field === "email") {
                        showError(emailError, result.error, emailInput);
                    }
                    if (result.field === "verifyEmail") {
                        showError(document.getElementById("verifyEmailError"), result.error, verifyEmailInput);
                    }
                    showFormMessage(result.error || "Unable to start registration.", "error");
                    return;
                }

                // Account is NOT created until OTP is verified
                if (!result.needsVerification || !result.email) {
                    showFormMessage("Verification is required. Please try again.", "error");
                    return;
                }

                pendingEmail = result.email;
                sessionStorage.setItem("ww_pending_email", result.email);
                if (result.devCode) sessionStorage.setItem("ww_pending_dev_code", result.devCode);
                else sessionStorage.removeItem("ww_pending_dev_code");

                if (otpHint) {
                    otpHint.textContent = "We sent a 6-digit code to " + (result.emailMasked || result.email) +
                        ". Enter it below to create your account.";
                }
                showDevCode(result.devCode || "");
                showFormMessage("", "success");
                setStep(2);
                showOtpMessage(result.message || "Enter your verification code to continue.", "success");
            }).catch(function () {
                showFormMessage("Unable to reach the server. Open http://localhost:3000 and try again.", "error");
            }).finally(function () {
                submitButton.disabled = false;
            });
        });
    }

    if (otpForm) {
        otpForm.addEventListener("submit", function (event) {
            event.preventDefault();
            if (otpError) otpError.textContent = "";
            var email = pendingEmail || sessionStorage.getItem("ww_pending_email") || "";
            var code = otpCodeInput ? otpCodeInput.value.trim() : "";
            if (!email) {
                showOtpMessage("Session expired. Go back and register again.", "error");
                return;
            }
            if (!/^\d{6}$/.test(code)) {
                if (otpError) otpError.textContent = "Enter the 6-digit code.";
                showOtpMessage("", "error");
                return;
            }

            var btn = document.getElementById("otpSubmit");
            if (btn) btn.disabled = true;
            showOtpMessage("Checking code…", "success");

            WWApi.api("/api/auth/verify-otp", {
                method: "POST",
                body: { email: email, code: code }
            }).then(function (result) {
                if (!result.ok) {
                    if (otpError) otpError.textContent = result.error || "Wrong code.";
                    showOtpMessage(result.error || "Verification failed.", "error");
                    return;
                }
                WWApi.setSession(result.token, result.user, true);
                sessionStorage.removeItem("ww_pending_email");
                sessionStorage.removeItem("ww_pending_dev_code");
                showOtpMessage("Verified. Opening your dashboard…", "success");
                var next = new URLSearchParams(location.search).get("next") || "";
                window.location.href = /^\.\.\/html-resident\/[\w.-]+\.html$/.test(next) ? next : WWApi.homeForRole(result.user.role);
            }).catch(function () {
                showOtpMessage("Unable to reach the server. Try again.", "error");
            }).finally(function () {
                if (btn) btn.disabled = false;
            });
        });
    }

    var resendBtn = document.getElementById("resendBtn");
    if (resendBtn) {
        resendBtn.addEventListener("click", function () {
            var email = pendingEmail || sessionStorage.getItem("ww_pending_email") || "";
            if (!email) {
                showOtpMessage("Session expired. Go back and register again.", "error");
                return;
            }
            resendBtn.disabled = true;
            showOtpMessage("Sending a new code…", "success");
            WWApi.api("/api/auth/resend-otp", {
                method: "POST",
                body: { email: email }
            }).then(function (result) {
                if (!result.ok) {
                    showOtpMessage(result.error || "Could not resend.", "error");
                    return;
                }
                showOtpMessage(result.message || "New code sent.", "success");
                if (result.devCode) {
                    sessionStorage.setItem("ww_pending_dev_code", result.devCode);
                    showDevCode(result.devCode);
                }
            }).catch(function () {
                showOtpMessage("Unable to reach the server.", "error");
            }).finally(function () {
                resendBtn.disabled = false;
            });
        });
    }

    var backBtn = document.getElementById("backToDetails");
    if (backBtn) {
        backBtn.addEventListener("click", function () {
            setStep(1);
        });
    }

    // Resume OTP step if user refreshed mid-verification
    (function resumePendingOtp() {
        var email = sessionStorage.getItem("ww_pending_email") || "";
        var code = sessionStorage.getItem("ww_pending_dev_code") || "";
        if (!email || !otpForm) return;
        pendingEmail = email;
        if (otpHint) {
            otpHint.textContent = "Enter the 6-digit code sent to " + email + " to finish creating your account.";
        }
        showDevCode(code);
        setStep(2);
    })();

    (function setupVerifyEmailToggle() {
        var emailInputEl = document.getElementById("email");
        var group = document.getElementById("verifyEmailGroup");
        if (!emailInputEl || !group) return;
        function sync() {
            var value = emailInputEl.value.trim();
            var isEmail = value.indexOf("@") !== -1;
            group.classList.toggle("hide", isEmail || value === "");
        }
        emailInputEl.addEventListener("input", sync);
        sync();
    })();

    function openDialog(dialogId) {
        const dialog = document.getElementById(dialogId);

        if (!dialog) return;

        if (typeof dialog.showModal === "function") {
            dialog.showModal();
        } else {
            dialog.setAttribute("open", "");
        }
    }

    function closeDialog(dialog) {
        if (!dialog) return;

        if (typeof dialog.close === "function") {
            dialog.close();
        } else {
            dialog.removeAttribute("open");
        }
    }

    const termsLink = document.getElementById("termsLink");
    const privacyLink = document.getElementById("privacyLink");

    const termsDialog = document.getElementById("termsDialog");
    const privacyDialog = document.getElementById("privacyDialog");

    if (termsLink) {
        termsLink.addEventListener("click", function (event) {
            event.preventDefault();
            openDialog("termsDialog");
        });
    }

    if (privacyLink) {
        privacyLink.addEventListener("click", function (event) {
            event.preventDefault();
            openDialog("privacyDialog");
        });
    }

    document.querySelectorAll("[data-close-dialog]").forEach(function (button) {
        button.addEventListener("click", function () {
            const dialog = button.closest("dialog");

            closeDialog(dialog);
        });
    });

    [termsDialog, privacyDialog].forEach(function (dialog) {
        if (!dialog) return;

        dialog.addEventListener("click", function (event) {
            if (event.target === dialog) {
                closeDialog(dialog);
            }
        });
    });
});
