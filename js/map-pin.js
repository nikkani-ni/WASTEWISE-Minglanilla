/* [FILE] Shared map: imagery layers and the town outline. [ADJUST] boundaryUrl below. Full map: ADJUST.txt */
(function (global) {
  var boundaryPromise;
  var labelsPromise;
  var boundaryUrl = "/data/minglanilla-boundary.geojson"; /* [ADJUST] Town outline drawn on the map */
  var boundaryAttribution = "Minglanilla boundary";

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

    var showAttribution = options.showAttribution === true;
    var darkBase = options.darkBase !== false;
    var placeLabels = options.placeLabels !== false;
    var center = options.center || [10.245, 123.796];
    var zoom = options.zoom || 13;
    var imageryUrl = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
    var labelUrl = options.darkLabels
      ? "https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png"
      : "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
    var street = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: showAttribution ? "&copy; OpenStreetMap contributors" : ""
    });
    var dark = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      maxNativeZoom: 16,
      attribution: showAttribution ? "Tiles &copy; Esri" : ""
    });
    var satellite = L.tileLayer(imageryUrl, {
      maxZoom: 19,
      maxNativeZoom: 19,
      attribution: showAttribution ? "Imagery &copy; Esri, Maxar, Earthstar Geographics" : ""
    });
    var labels = placeLabels ? null : L.tileLayer(labelUrl, {
      maxZoom: 19,
      maxNativeZoom: 19,
      pane: "overlayPane",
      subdomains: options.darkLabels ? "abcd" : "abc",
      attribution: ""
    });
    var hybrid = L.layerGroup(labels ? [satellite, labels] : [satellite]);
    var map = L.map(el, {
      zoomControl: false,
      minZoom: 12,
      maxZoom: 19,
      attributionControl: showAttribution
    });
    if (options.darkLabels && labels) {
      map.createPane("darkLabels");
      map.getPane("darkLabels").style.zIndex = 450;
      labels.options.pane = "darkLabels";
    }
    var useStreet = options.baseLayer === "street" && !darkBase;
    var base = darkBase ? dark : (useStreet ? street : hybrid);
    base.addTo(map);
    map.setView(center, zoom);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    var bases = darkBase
      ? { "Map": dark, "Satellite": hybrid }
      : { "Satellite": hybrid, "Street map": street };
    L.control.layers(bases, null, { collapsed: true, position: "topright" }).addTo(map);
    if (darkBase) {
      el.classList.add("map-base-dark");
      map.on("baselayerchange", function (event) {
        var satelliteOn = event && event.name === "Satellite";
        el.classList.toggle("map-base-dark", !satelliteOn);
        el.classList.toggle("map-base-satellite", satelliteOn);
      });
    }
    options.darkBase = darkBase;
    options.placeLabels = placeLabels;

    var marker = null;
    var boundaryLayer = null;
    var boundaryGeometry = null;
    var publicMarkers = [];
    var state = { lat: null, lng: null, inBounds: null, attempted: false };
    var status = null;

    if (options.interactive !== false) {
      status = document.createElement("p");
      status.className = "pin-map-status";
      status.setAttribute("role", "status");
      status.setAttribute("aria-live", "polite");
      status.hidden = true;
      el.parentNode.insertBefore(status, el.nextSibling);
    }

    function updateStatus(message, stateName) {
      if (!status) return;
      var kind = stateName || "info";
      status.dataset.state = kind;
      /* Keep the map clean: hide info/loading copy; show errors only */
      if (kind !== "error" || !message) {
        status.hidden = true;
        status.textContent = "";
        return;
      }
      status.hidden = false;
      status.textContent = message;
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
        var markerOpts = { draggable: options.interactive !== false };
        var fill = options.pinColor ? String(options.pinColor) : "#D93829";
        markerOpts.icon = L.divIcon({
          className: "ww-color-pin",
          html:
            '<svg viewBox="0 0 28 40" width="28" height="40" style="display:block;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))" aria-hidden="true">' +
            '<path fill="' + fill + '" d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9.1 12.5 24 12.5 24S26.5 23.1 26.5 14C26.5 7.1 20.9 1.5 14 1.5z"/>' +
            '<circle cx="14" cy="14" r="4.8" fill="#ffffff"/>' +
            "</svg>",
          iconSize: [28, 40],
          iconAnchor: [14, 39],
          popupAnchor: [0, -36]
        });
        marker = L.marker([state.lat, state.lng], markerOpts).addTo(map);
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

    function addPlaceLabels() {
      if (!options.placeLabels) return;
      var geometry = boundaryGeometry;
      if (!labelsPromise) {
        labelsPromise = fetch("/data/minglanilla-labels.json").then(function (response) {
          if (!response.ok) throw new Error("labels");
          return response.json();
        });
      }
      labelsPromise.then(function (labels) {
        if (!Array.isArray(labels) || !geometry || !map) return;
        var wards = [];
        labels.forEach(function (label) {
          if (!label || !isInside({ lat: label.lat, lng: label.lng }, geometry)) return;
          var name = String(label.name || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
          var isWard = /^Poblacion Ward/.test(label.name || "");
          if (isWard) wards.push(label);
          var icon = L.divIcon({
            className: "place-label " + (label.kind === "barangay" ? "place-label-barangay" : "place-label-local") + (isWard ? " place-label-detail" : ""),
            html: "<span>" + name + "</span>",
            iconSize: [0, 0]
          });
          L.marker([Number(label.lat), Number(label.lng)], { icon: icon, interactive: false, keyboard: false }).addTo(map);
        });
        if (wards.length) {
          var lat = 0;
          var lng = 0;
          wards.forEach(function (ward) { lat += Number(ward.lat); lng += Number(ward.lng); });
          var icon = L.divIcon({
            className: "place-label place-label-barangay place-label-poblacion",
            html: "<span>Poblacion</span>",
            iconSize: [0, 0]
          });
          L.marker([lat / wards.length, lng / wards.length], { icon: icon, interactive: false, keyboard: false }).addTo(map);
        }
        function syncLabelZoom() {
          el.classList.toggle("map-labels-detail", map.getZoom() >= 15);
        }
        map.on("zoomend", syncLabelZoom);
        syncLabelZoom();
      }).catch(function () {});
    }

    function addPublicPins() {
      if (!Array.isArray(options.pins)) return;
      options.pins.forEach(function (pin) {
        if (pin.lat == null || pin.lng == null || !isInside({ lat: pin.lat, lng: pin.lng }, boundaryGeometry)) return;
        var title = String(pin.title || "Collection point").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
        var note = String(pin.scheduleNote || pin.description || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
        var publicMarker = L.circleMarker([Number(pin.lat), Number(pin.lng)], {
          radius: 8,
          color: "#f6f3ec",
          weight: 2,
          fillColor: "#D93829",
          fillOpacity: 1
        }).addTo(map).bindPopup("<b>" + title + "</b><br>" + note);
        publicMarkers.push({ id: String(pin.id || ""), marker: publicMarker });
      });
    }

    loadBoundary().then(function (geometry) {
      boundaryGeometry = geometry;
      boundaryLayer = L.geoJSON(geometry, {
        attribution: showAttribution ? boundaryAttribution : "",
        interactive: false,
        style: options.darkBase
          ? { color: "#8fa878", weight: 2, opacity: 0.95, fillColor: "#3A4E2D", fillOpacity: 0.18, className: "minglanilla-boundary" }
          : { color: "#f4f1e8", weight: 2.5, opacity: 0.95, fillColor: "#f4f1e8", fillOpacity: 0.03 }
      }).addTo(map);
      map.setMaxBounds(boundaryLayer.getBounds().pad(0.2));
      map.options.maxBoundsViscosity = 0.85;
      addPublicPins();
      addPlaceLabels();

      if (options.interactive !== false) {
        updateStatus("", "info");
        map.on("click", function (event) {
          setPin(event.latlng.lat, event.latlng.lng);
        });
      }

      if (options.lat != null && options.lng != null) setPin(options.lat, options.lng);
      else if (placeLabels || (options.interactive !== false && !options.center)) map.fitBounds(boundaryLayer.getBounds(), { padding: [28, 28] });
      setTimeout(function () { map.invalidateSize(); }, 200);
    }).catch(function () {
      updateStatus("The Minglanilla boundary is unavailable, so you can’t place a pin right now. Reload and try again.", "error");
    });

    return {
      map: map,
      getPin: function () { return { lat: state.lat, lng: state.lng, inBounds: state.inBounds, attempted: state.attempted }; },
      setPin: setPin,
      isReady: function () { return Boolean(boundaryGeometry); },
      focusPin: function (id, note) {
        var target = publicMarkers.find(function (item) { return item.id === String(id); });
        if (!target) return false;
        if (typeof note === "string") {
          var current = target.marker.getPopup();
          var html = current ? String(current.getContent() || "") : "";
          var title = html.split("<br>")[0] || "<b>Collection point</b>";
          var safe = note.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
          target.marker.setPopupContent(title + "<br>" + safe);
        }
        var point = target.marker.getLatLng();
        map.flyTo(point, Math.max(map.getZoom(), 17));
        target.marker.openPopup();
        return true;
      }
    };
  }

  global.WWMap = {
    ready: ensureLeaflet,
    createPinMap: createPinMap,
    isInsideMinglanilla: isInside
  };
})(window);
