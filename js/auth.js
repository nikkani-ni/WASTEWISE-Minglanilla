/* [FILE] Browser login and register calls.
   Password rules that the server enforces are in server/index.js isValidPassword.
   Full map: ADJUST.txt */
const WW = (function () {
    function isValidContact(value) {
        const input = String(value || "").trim();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) return true;
        const digits = (input.match(/\d/g) || []).length;
        return /^\+?[\d\s()-]{7,20}$/.test(input) && digits >= 7 && digits <= 15;
    }

    function getSession() {
        return window.WWApi ? WWApi.getUser() : null;
    }

    async function register(details) {
        if (!window.WWApi) return { ok: false, error: "API helper missing. Reload the page." };
        const result = await WWApi.register({
            fullName: details.fullName,
            contact: details.contact,
            password: details.password,
            verifyEmail: details.verifyEmail || ""
        });
        if (result.ok && result.token && result.user) {
            WWApi.setSession(result.token, result.user, true);
        }
        return result;
    }

    async function login(contact, password, remember) {
        if (!window.WWApi) return { ok: false, error: "API helper missing. Reload the page." };
        return WWApi.login(contact, password, remember);
    }

    async function changePassword(userId, currentPassword, newPassword) {
        if (!window.WWApi) return { ok: false, error: "API helper missing. Reload the page." };
        return WWApi.api("/api/auth/change-password", {
            method: "POST",
            body: { currentPassword: currentPassword, newPassword: newPassword }
        });
    }

    function homeForUser(user) {
        if (window.WWApi && user) return WWApi.homeForRole(user.role);
        return "../html-resident/dashboard.html";
    }

    return {
        RESIDENT_HOME: "../html-resident/dashboard.html",
        isValidContact: isValidContact,
        register: register,
        login: login,
        changePassword: changePassword,
        getSession: getSession,
        homeForUser: homeForUser,
        ensureDemo: async function () { /* demo users live in the server seed now */ }
    };
})();
