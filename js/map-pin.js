/* Shared Leaflet map helper with imagery layers and Minglanilla pin validation. */
(function (global) {
  var boundaryPromise;
  var boundaryUrl = "/data/minglanilla-boundary.geojson";
  var boundaryAttribution = "Minglanilla boundary: PSA, NAMRIA, DILG &amp; local government";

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

  function loadBoundary() {
    if (!boundaryPromise) {
      boundaryPromise = fetch(boundaryUrl, { cache: "force-cache" }).then(function (response) {
        if (!response.ok) throw new Error("Minglanilla boundary could not be loaded.");
        return response.json();
      }).then(function (data) {
        if (!data || !data.features || !data.features[0] || !data.features[0].geometry) {
          throw new Error("Minglanilla boundary data is unavailable.");
        }
        return data.features[0].geometry;
      });
    }
    return boundaryPromise;
  }

  function pointOnSegment(point, start, end) {
    var cross = (point[1] - start[1]) * (end[0] - start[0]) -
      (point[0] - start[0]) * (end[1] - start[1]);
    if (Math.abs(cross) > 1e-10) return false;
    var dot = (point[0] - start[0]) * (end[0] - start[0]) +
      (point[1] - start[1]) * (end[1] - start[1]);
    var lengthSquared = Math.pow(end[0] - start[0], 2) + Math.pow(end[1] - start[1], 2);
    if (lengthSquared === 0) {
      return Math.abs(point[0] - start[0]) <= 1e-10 && Math.abs(point[1] - start[1]) <= 1e-10;
    }
    return dot >= 0 && dot <= lengthSquared;
  }

  function pointInRing(point, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var start = ring[j];
      var end = ring[i];
      if (pointOnSegment(point, start, end)) return true;
      var crosses = (end[1] > point[1]) !== (start[1] > point[1]) &&
        point[0] < ((start[0] - end[0]) * (point[1] - end[1])) / (start[1] - end[1]) + end[0];
      if (crosses) inside = !inside;
    }
    return inside;
  }

  function pointInPolygon(point, rings) {
    if (!rings.length || !pointInRing(point, rings[0])) return false;
    for (var i = 1; i < rings.length; i++) {
      if (pointInRing(point, rings[i])) return false;
    }
    return true;
  }

  function isInside(point, geometry) {
    if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lng))) return false;
    var lonLat = [Number(point.lng), Number(point.lat)];
    if (geometry.type === "Polygon") return pointInPolygon(lonLat, geometry.coordinates);
    if (geometry.type === "MultiPolygon") {
      return geometry.coordinates.some(function (polygon) { return pointInPolygon(lonLat, polygon); });
    }
    return false;
  }

  function createPinMap(options) {
    options = options || {};
    var el = typeof options.el === "string" ? document.getElementById(options.el) : options.el;
    if (!el) return null;

    var center = options.center || [10.2320459, 123.7868002];
    var zoom = options.zoom || 15;
    var street = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors"
    });
    var satellite = L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community"
    });
    var baseLayers = { "Satellite": satellite, "Street map": street };
    var map = L.map(el, { zoomControl: true });
    var initialLayer = options.baseLayer === "street" ? street : satellite;
    initialLayer.addTo(map);
    map.setView(center, zoom);
    L.control.layers(baseLayers, null, { collapsed: false, position: "topright" }).addTo(map);

    var marker = null;
    var boundaryLayer = null;
    var boundaryGeometry = null;
    var state = { lat: null, lng: null, inBounds: null, attempted: false };
    var status = null;

    if (options.interactive !== false) {
      status = document.createElement("p");
      status.className = "pin-map-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.textContent = "Loading Minglanilla boundary…";
      el.parentNode.insertBefore(status, el.nextSibling);
    }

    function updateStatus(message, stateName) {
      if (!status) return;
      status.textContent = message;
      status.dataset.state = stateName || "info";
    }

    function notifyPin() {
      if (typeof options.onPin === "function") options.onPin({
        lat: state.lat,
        lng: state.lng,
        inBounds: state.inBounds,
        attempted: state.attempted
      });
    }

    function setPin(lat, lng) {
      state.attempted = true;
      if (!isInside({ lat: lat, lng: lng }, boundaryGeometry)) {
        state.lat = null;
        state.lng = null;
        state.inBounds = false;
        if (marker) {
          map.removeLayer(marker);
          marker = null;
        }
        updateStatus("This pin is outside Minglanilla. Choose a place inside the outlined boundary.", "error");
        notifyPin();
        return false;
      }

      state.lat = Number(lat);
      state.lng = Number(lng);
      state.inBounds = true;
      if (marker) marker.setLatLng([state.lat, state.lng]);
      else {
        marker = L.marker([state.lat, state.lng], { draggable: options.interactive !== false }).addTo(map);
        if (options.interactive !== false) {
          marker.on("dragend", function (event) {
            var location = event.target.getLatLng();
            setPin(location.lat, location.lng);
          });
        }
      }
      if (options.pinTitle) marker.bindPopup(String(options.pinTitle));
      updateStatus("Pinned location is within Minglanilla.", "success");
      notifyPin();
      return true;
    }

    loadBoundary().then(function (geometry) {
      boundaryGeometry = geometry;
      boundaryLayer = L.geoJSON(geometry, {
        attribution: boundaryAttribution,
        interactive: false,
        style: { color: "#416d45", weight: 2, opacity: 0.95, fillColor: "#9cbe7f", fillOpacity: 0.1 }
      }).addTo(map);

      if (options.interactive !== false) {
        updateStatus("Choose a location within the outlined Minglanilla boundary.", "info");
        map.on("click", function (event) {
          setPin(event.latlng.lat, event.latlng.lng);
        });
      }

      if (options.lat != null && options.lng != null) setPin(options.lat, options.lng);
      else if (options.interactive !== false && !options.center) map.fitBounds(boundaryLayer.getBounds(), { padding: [24, 24] });
      setTimeout(function () { map.invalidateSize(); }, 200);
    }).catch(function () {
      updateStatus("The Minglanilla boundary is unavailable, so you can’t place a pin right now. Reload and try again.", "error");
    });

    if (Array.isArray(options.pins)) {
      options.pins.forEach(function (pin) {
        if (pin.lat == null || pin.lng == null || !Number.isFinite(Number(pin.lat)) || !Number.isFinite(Number(pin.lng))) return;
        var title = String(pin.title || "Pin").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        var note = String(pin.scheduleNote || pin.description || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        L.marker([Number(pin.lat), Number(pin.lng)]).addTo(map).bindPopup("<b>" + title + "</b><br>" + note);
      });
    }

    return {
      map: map,
      getPin: function () { return { lat: state.lat, lng: state.lng, inBounds: state.inBounds, attempted: state.attempted }; },
      setPin: setPin
    };
  }

  global.WWMap = {
    ready: ensureLeaflet,
    createPinMap: createPinMap,
    isInsideMinglanilla: isInside
  };
})(window);
