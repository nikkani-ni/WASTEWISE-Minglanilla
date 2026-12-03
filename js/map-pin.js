/* Tiny Leaflet map helper — tap the map to drop a pin */
(function (global) {
  function ensureLeaflet(callback, onError) {
    if (global.L) {
      callback();
      return;
    }
    var css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    var script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = callback;
    script.onerror = function () {
      if (typeof onError === "function") onError(new Error("Map library failed to load."));
    };
    document.head.appendChild(script);
  }

  function createPinMap(options) {
    options = options || {};
    var el = typeof options.el === "string" ? document.getElementById(options.el) : options.el;
    if (!el) return null;

    var center = options.center || [10.2320459, 123.7868002];
    var zoom = options.zoom || 15;
    var map = L.map(el).setView(center, zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(map);

    var marker = null;
    var state = { lat: options.lat || null, lng: options.lng || null };

    function setPin(lat, lng) {
      state.lat = lat;
      state.lng = lng;
      if (marker) marker.setLatLng([lat, lng]);
      else marker = L.marker([lat, lng]).addTo(map);
      if (typeof options.onPin === "function") options.onPin(state);
    }

    if (state.lat && state.lng) setPin(state.lat, state.lng);

    if (options.interactive !== false) {
      map.on("click", function (e) {
        setPin(e.latlng.lat, e.latlng.lng);
      });
    }

    if (Array.isArray(options.pins)) {
      options.pins.forEach(function (p) {
        if (p.lat == null || p.lng == null || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return;
        var title = String(p.title || "Pin").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        var note = String(p.scheduleNote || p.description || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        L.marker([Number(p.lat), Number(p.lng)]).addTo(map).bindPopup("<b>" + title + "</b><br>" + note);
      });
    }

    setTimeout(function () { map.invalidateSize(); }, 200);

    return {
      map: map,
      getPin: function () { return { lat: state.lat, lng: state.lng }; },
      setPin: setPin
    };
  }

  global.WWMap = {
    ready: ensureLeaflet,
    createPinMap: createPinMap
  };
})(window);
