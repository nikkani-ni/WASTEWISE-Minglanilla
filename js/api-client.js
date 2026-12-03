/* WASTEWISE — little messenger that talks to the server brain */
(function (global) {
  var TOKEN_KEY = "ww_token";
  var USER_KEY = "loggedInUser";

  function apiBase() {
    if (global.WW_API_BASE) return global.WW_API_BASE;
    // If you open the site with Live Server / file:// on this computer, still talk to the real brain.
    // For forwarded or LAN addresses, use the current origin so another device does not
    // try to reach its own localhost.
    try {
      var port = String(location.port || "");
      var protocol = location.protocol || "";
      var hostname = String(location.hostname || "").toLowerCase();
      var isLocalhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
      if (protocol === "file:" || (isLocalhost && port && port !== "3000")) {
        return "http://localhost:3000";
      }
    } catch (e) { /* ignore */ }
    return "";
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function setSession(token, user, remember) {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(USER_KEY);
    var store = remember ? localStorage : sessionStorage;
    if (token) store.setItem(TOKEN_KEY, token);
    if (user) store.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getUser() {
    try {
      var raw = sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  async function api(path, options) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    var token = getToken();
    if (token) headers.Authorization = "Bearer " + token;
    if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(options.body);
    }
    var url = apiBase() + path;
    var res;
    try {
      res = await fetch(url, Object.assign({}, options, { headers: headers }));
    } catch (e) {
      return {
        ok: false,
        error: "Cannot reach the server. Start it with npm start in the server folder, then open http://localhost:3000",
        status: 0
      };
    }
    var text = "";
    try {
      text = await res.text();
    } catch (e) {
      return { ok: false, error: "Server sent an empty answer.", status: res.status };
    }
    var data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      return {
        ok: false,
        error: "Server did not return JSON. Open the app at http://localhost:3000 (not Live Server).",
        status: res.status
      };
    }
    if (!res.ok && data && !data.error) data.error = "Request failed (" + res.status + ")";
    if (!data) data = { ok: false, error: "Empty answer from server." };
    data.status = res.status;
    return data;
  }

  function homeForRole(role) {
    if (role === "PurokHead") return "/html-staff/purok.html";
    if (role === "BarangayOfficial") return "/html-staff/barangay.html";
    if (role === "Staff") return "/html-staff/staff.html";
    if (role === "Collector") return "/html-staff/collector.html";
    return "/html-resident/dashboard.html";
  }

  global.WWApi = {
    api: api,
    getToken: getToken,
    getUser: getUser,
    setSession: setSession,
    clearSession: clearSession,
    homeForRole: homeForRole,
    register: function (details) {
      return api("/api/auth/register", { method: "POST", body: details });
    },
    login: function (contact, password, remember) {
      return api("/api/auth/login", { method: "POST", body: { contact: contact, password: password } }).then(function (result) {
        if (result.ok) setSession(result.token, result.user, remember);
        return result;
      });
    },
    logout: function () {
      clearSession();
    }
  };
})(window);
