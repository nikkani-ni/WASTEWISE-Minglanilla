/* WASTEWISE — little messenger that talks to the server brain */
(function (global) {
  var TOKEN_KEY = "ww_token";
  var USER_KEY = "loggedInUser";

  function apiBase() {
    if (global.WW_API_BASE) return global.WW_API_BASE;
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
    var res = await fetch(apiBase() + path, Object.assign({}, options, { headers: headers }));
    var data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = { ok: false, error: "Server sent a weird answer." };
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
