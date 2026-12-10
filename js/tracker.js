/* [FILE] Real-time collector GPS tracking (SSE + Leaflet smooth markers + OSRM route arrows). */
(function (global) {
  "use strict";

  var SHARE_KEY = "ww_collector_share";
  var shareWatchId = null;
  var shareHeartbeat = null;
  var lastSent = null;
  var lastSentAt = 0;
  var activeStatusCb = null;
  var netListenersBound = false;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLng = (lng2 - lng1) * toRad;
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(km) {
    if (km == null || !isFinite(km)) return "—";
    if (km < 1) return Math.round(km * 1000) + " m";
    return km.toFixed(km < 10 ? 1 : 0) + " km";
  }

  function formatDuration(min) {
    if (min == null || !isFinite(min)) return "—";
    if (min < 1) return "< 1 min";
    if (min < 60) return Math.round(min) + " min";
    var h = Math.floor(min / 60);
    var m = Math.round(min % 60);
    return h + " h " + m + " min";
  }

  function formatRelativeTime(iso) {
    if (!iso) return "Unknown";
    var diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (diffSec < 10) return "Just now";
    if (diffSec < 60) return diffSec + "s ago";
    var mins = Math.floor(diffSec / 60);
    if (mins < 60) return mins + "m ago";
    var hrs = Math.floor(mins / 60);
    return hrs + "h " + (mins % 60) + "m ago";
  }

  function carIcon(heading, isOnline) {
    var rotate = Number.isFinite(heading) ? heading : 0;
    var stateClass = isOnline === false ? "is-offline" : "is-online";
    var wheelFill = isOnline === false ? "#4e5652" : "#3A4E2D";
    return L.divIcon({
      className: "ww-track-car",
      html:
        '<div class="ww-track-car-mark ' +
        stateClass +
        '" style="transform:rotate(' +
        rotate +
        'deg)" title="Collector">' +
        '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#f6f3ec" d="M3 7.5h10.5V16H3V7.5Z"/><path fill="#f6f3ec" d="M13.5 10.5H17l3.2 3.2V16H13.5v-5.5Z"/><circle cx="7" cy="17.6" r="1.5" fill="' +
        wheelFill +
        '"/><circle cx="17.2" cy="17.6" r="1.5" fill="' +
        wheelFill +
        '"/></svg></div>',
      iconSize: [30, 30],
      iconAnchor: [15, 15]
    });
  }

  function stopIcon() {
    return L.divIcon({
      className: "ww-track-stop",
      html: '<div class="ww-track-stop-mark"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }

  function bearing(a, b) {
    var lat1 = (a.lat * Math.PI) / 180;
    var lat2 = (b.lat * Math.PI) / 180;
    var dLng = ((b.lng - a.lng) * Math.PI) / 180;
    var y = Math.sin(dLng) * Math.cos(lat2);
    var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  function arrowMarkers(latlngs, layer) {
    if (!latlngs || latlngs.length < 2) return;
    var step = Math.max(1, Math.floor(latlngs.length / 6));
    for (var i = step; i < latlngs.length - 1; i += step) {
      var a = latlngs[i - 1];
      var b = latlngs[i];
      var deg = bearing(a, b);
      var icon = L.divIcon({
        className: "ww-track-arrow",
        html: '<div class="ww-track-arrow-mark" style="transform:rotate(' + deg + 'deg)">➤</div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      });
      layer.addLayer(L.marker(b, { icon: icon, interactive: false }));
    }
  }

  function animateMarker(marker, toLat, toLng, durationMs) {
    var from = marker.getLatLng();
    if (!from || (Math.abs(from.lat - toLat) < 1e-6 && Math.abs(from.lng - toLng) < 1e-6)) {
      marker.setLatLng([toLat, toLng]);
      return;
    }
    var start = performance.now();
    var dur = durationMs || 650;
    function step(now) {
      var t = Math.min(1, (now - start) / dur);
      var ease = 1 - Math.pow(1 - t, 3);
      var lat = from.lat + (toLat - from.lat) * ease;
      var lng = from.lng + (toLng - from.lng) * ease;
      marker.setLatLng([lat, lng]);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function formatStatusBadge(c) {
    var st = String(c.trackingStatus || (c.isOnline !== false ? "active" : "inactive")).toLowerCase();
    if (st === "active") return '<span class="ww-track-badge is-online">● Active · Live GPS</span>';
    if (st === "connection_lost") return '<span class="ww-track-badge is-warn">▲ Connection Lost</span>';
    if (st === "permission_denied") return '<span class="ww-track-badge is-offline">✕ Location Permission Denied</span>';
    return '<span class="ww-track-badge is-offline">○ Inactive</span>';
  }

  function buildCollectorPopupHtml(c) {
    var badge = formatStatusBadge(c);
    var place = c.currentLocation || c.barangay || (c.lat != null && c.lng != null ? c.lat.toFixed(4) + ", " + c.lng.toFixed(4) : "Location unavailable");
    var acc = c.accuracy != null && isFinite(c.accuracy) ? " (±" + Math.round(c.accuracy) + "m)" : "";
    var jobs = (c.jobs || [])
      .map(function (j) {
        return "#" + esc(j.code) + (j.pinLabel ? " · " + esc(j.pinLabel) : "");
      })
      .join("<br>");
    return (
      "<b>" +
      esc(c.fullName) +
      "</b><br>" +
      badge +
      "<br>Location: <b>" +
      esc(place) +
      "</b>" +
      "<br>Updated: " +
      esc(formatRelativeTime(c.updatedAt)) +
      esc(acc) +
      (jobs ? "<br>" + jobs : "") +
      '<br><button type="button" class="ww-track-open" data-collector="' +
      esc(c.collectorId) +
      '">Track truck + route</button>'
    );
  }

  function attach(map, options) {
    options = options || {};
    if (!map || typeof L === "undefined") return null;

    var layer = L.layerGroup().addTo(map);
    var stopLayer = L.layerGroup().addTo(map);
    var routeLayer = L.layerGroup().addTo(map);
    var statusEl = typeof options.statusEl === "string" ? document.getElementById(options.statusEl) : options.statusEl;
    var pollMs = options.pollMs || 15000;
    var timer = null;
    var ws = null;
    var wsReconnectTimer = null;
    var wsClosed = false;
    var lastCollectors = [];
    var markersById = {};
    var hasAutoFitted = false;
    var inFlight = false;
    var channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ww_tracking_live") : null;

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text;
    }

    var lastPins = options.pins || [];

    function nearestPin(collector) {
      var pins = lastPins || [];
      var best = null;
      var bestM = Infinity;
      pins.forEach(function (p) {
        if (p.lat == null || p.lng == null) return;
        var m = haversineMeters(collector.lat, collector.lng, Number(p.lat), Number(p.lng));
        if (m < bestM) {
          bestM = m;
          best = p;
        }
      });
      return best;
    }

    function paintLive(collectors) {
      lastCollectors = collectors || [];
      var seenIds = {};
      var bounds = [];
      var onlineCount = 0;
      var offlineCount = 0;

      stopLayer.clearLayers();

      lastCollectors.forEach(function (c) {
        if (c.lat == null || c.lng == null) return;
        seenIds[c.collectorId] = true;
        var isOnline = c.isOnline !== false;
        if (isOnline) onlineCount++;
        else offlineCount++;

        var popupHtml = buildCollectorPopupHtml(c);
        var existing = markersById[c.collectorId];

        if (existing) {
          animateMarker(existing, c.lat, c.lng, 650);
          existing.setIcon(carIcon(c.heading, isOnline));
          if (existing.getPopup()) existing.setPopupContent(popupHtml);
          else existing.bindPopup(popupHtml);
        } else {
          var marker = L.marker([c.lat, c.lng], { icon: carIcon(c.heading, isOnline) });
          marker.bindPopup(popupHtml);
          marker.on("popupopen", function () {
            var btn = document.querySelector('.ww-track-open[data-collector="' + c.collectorId + '"]');
            if (!btn) return;
            btn.addEventListener("click", function () {
              focusCollector(c.collectorId);
            });
          });
          layer.addLayer(marker);
          markersById[c.collectorId] = marker;
        }

        bounds.push([c.lat, c.lng]);

        (c.jobs || []).forEach(function (j) {
          if (j.lat == null || j.lng == null) return;
          var stop = L.marker([j.lat, j.lng], { icon: stopIcon() }).bindPopup(
            "<b>#" + esc(j.code) + "</b><br>" + esc(j.pinLabel || j.wasteType || "Assigned stop")
          );
          stopLayer.addLayer(stop);
          bounds.push([j.lat, j.lng]);
        });
      });

      Object.keys(markersById).forEach(function (id) {
        if (!seenIds[id]) {
          layer.removeLayer(markersById[id]);
          delete markersById[id];
        }
      });

      if (options.fit !== false && bounds.length && !hasAutoFitted) {
        hasAutoFitted = true;
        try {
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
        } catch (_err) {}
      }

      if (!lastCollectors.length) {
        setStatus(options.emptyText || "No collectors have shared a GPS location yet.");
      } else if (onlineCount > 0) {
        var firstOnline = lastCollectors.find(function (c) { return c.isOnline !== false; }) || lastCollectors[0];
        var placeText = firstOnline && firstOnline.currentLocation ? " · " + firstOnline.currentLocation : "";
        setStatus(
          "Active · " +
            onlineCount +
            " collector" +
            (onlineCount === 1 ? "" : "s") +
            " live" +
            placeText +
            (offlineCount ? " (" + offlineCount + " inactive/offline)" : "")
        );
      } else {
        var firstOff = lastCollectors[0];
        var offLabel = (firstOff && firstOff.trackingStatusLabel) || "Inactive";
        setStatus(
          offLabel +
            (firstOff && firstOff.currentLocation ? " · Last known: " + firstOff.currentLocation + " (" + formatRelativeTime(firstOff.updatedAt) + ")" : "")
        );
      }
      if (typeof options.onUpdate === "function") {
        try { options.onUpdate(lastCollectors.slice()); } catch (_err) {}
      }
    }

    async function refresh(force) {
      if (!window.WWApi) return;
      if (!force && document.hidden) return;
      if (inFlight) return;
      inFlight = true;
      try {
        var res = await WWApi.api("/api/tracking/live");
        if (!res.ok) {
          setStatus(res.error || "Live tracking unavailable.");
          return;
        }
        if (res.pins && res.pins.length) lastPins = res.pins;
        paintLive(res.collectors || []);
        if (channel) {
          try {
            channel.postMessage({ type: "live", collectors: res.collectors || [], pins: res.pins || [] });
          } catch (_err) {}
        }
      } finally {
        inFlight = false;
      }
    }

    function onVisibilityChange() {
      if (!document.hidden) {
        connectWebSocket();
        refresh(true);
      }
    }

    if (channel) {
      channel.onmessage = function (ev) {
        var msg = ev && ev.data;
        if (!msg || msg.type !== "live") return;
        if (msg.pins && msg.pins.length) lastPins = msg.pins;
        paintLive(msg.collectors || []);
      };
    }

    function flyToCollector(collector, pad) {
      if (!collector || collector.lat == null || collector.lng == null) return false;
      var bounds = [[collector.lat, collector.lng]];
      (collector.jobs || []).forEach(function (j) {
        if (j.lat != null && j.lng != null) bounds.push([j.lat, j.lng]);
      });
      try {
        if (bounds.length > 1) map.fitBounds(bounds, { padding: pad || [40, 40], maxZoom: 17, animate: true });
        else map.setView([collector.lat, collector.lng], 16, { animate: true });
        return true;
      } catch (_err) {
        return false;
      }
    }

    async function openRoute(spec) {
      if (!window.WWApi) return null;
      setStatus("Opening route…");
      var q = [];
      if (spec.requestId) q.push("requestId=" + encodeURIComponent(spec.requestId));
      if (spec.collectorId) q.push("collectorId=" + encodeURIComponent(spec.collectorId));
      if (spec.fromLat != null) q.push("fromLat=" + encodeURIComponent(spec.fromLat));
      if (spec.fromLng != null) q.push("fromLng=" + encodeURIComponent(spec.fromLng));
      if (spec.toLat != null) q.push("toLat=" + encodeURIComponent(spec.toLat));
      if (spec.toLng != null) q.push("toLng=" + encodeURIComponent(spec.toLng));
      var res = await WWApi.api("/api/tracking/route?" + q.join("&"));
      if (!res.ok) {
        setStatus(res.error || "Route could not be opened.");
        return null;
      }
      routeLayer.clearLayers();
      var coords = (res.geometry && res.geometry.coordinates) || [];
      var latlngs = coords.map(function (c) {
        return L.latLng(c[1], c[0]);
      });
      if (latlngs.length) {
        var line = L.polyline(latlngs, {
          color: "#C62828",
          weight: 5,
          opacity: 0.95,
          lineJoin: "round"
        });
        routeLayer.addLayer(line);
        arrowMarkers(latlngs, routeLayer);
        if (res.to) routeLayer.addLayer(L.marker([res.to.lat, res.to.lng], { icon: stopIcon() }));
        try {
          map.fitBounds(line.getBounds(), { padding: [36, 36], maxZoom: 17, animate: true });
        } catch (_err) {}
      } else if (res.from) {
        try {
          map.setView([res.from.lat, res.from.lng], 16, { animate: true });
        } catch (_err2) {}
      }
      setStatus(
        (spec.label ? spec.label + " · " : "Route · ") +
          formatDistance(res.distanceKm) +
          " · about " +
          formatDuration(res.durationMin) +
          (res.source === "haversine" ? " (straight-line estimate)" : "")
      );
      if (typeof options.onRoute === "function") options.onRoute(res);
      return res;
    }

    async function focusCollector(collectorId) {
      var list = lastCollectors || [];
      var chosen =
        (collectorId && list.find(function (c) { return c.collectorId === collectorId; })) ||
        list.find(function (c) { return c.isOnline !== false; }) ||
        list[0];
      if (!chosen || chosen.lat == null || chosen.lng == null) {
        setStatus(options.emptyText || "No collectors have shared a GPS location yet.");
        return null;
      }
      flyToCollector(chosen);
      var job = (chosen.jobs || []).find(function (j) { return j.lat != null && j.lng != null; });
      if (job) {
        var jobRoute = await openRoute({
          fromLat: chosen.lat,
          fromLng: chosen.lng,
          toLat: job.lat,
          toLng: job.lng,
          requestId: job.id,
          collectorId: chosen.collectorId,
          label: chosen.fullName + " → " + (job.pinLabel || ("#" + job.code))
        });
        return { collector: chosen, route: jobRoute };
      }
      if (!lastPins.length && window.WWApi) {
        var pinRes = await WWApi.api("/api/public/pins");
        if (pinRes && pinRes.ok) lastPins = pinRes.pins || [];
      }
      var pin = nearestPin(chosen);
      if (pin) {
        var pinRoute = await openRoute({
          fromLat: chosen.lat,
          fromLng: chosen.lng,
          toLat: Number(pin.lat),
          toLng: Number(pin.lng),
          collectorId: chosen.collectorId,
          label: chosen.fullName + " → " + (pin.title || "Collection point")
        });
        return { collector: chosen, route: pinRoute, pin: pin };
      }
      setStatus(chosen.fullName + " · " + (chosen.currentLocation || "Live on map"));
      return { collector: chosen, route: null };
    }

    function connectWebSocket() {
      if (wsClosed || typeof WebSocket === "undefined") return;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
      try {
        var proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        var token = window.WWApi && WWApi.getToken ? WWApi.getToken() : "";
        var wsUrl = proto + "//" + window.location.host + "/ws/tracking" + (token ? "?token=" + encodeURIComponent(token) : "");
        ws = new WebSocket(wsUrl);
        ws.onmessage = function (ev) {
          try {
            var msg = JSON.parse(ev.data);
            if (msg && msg.type === "tracking" && msg.payload) {
              var p = msg.payload;
              if (p.pins && p.pins.length) lastPins = p.pins;
              paintLive(p.collectors || []);
              if (channel) {
                try {
                  channel.postMessage({ type: "live", collectors: p.collectors || [], pins: p.pins || [] });
                } catch (_err) {}
              }
            }
          } catch (_err) {}
        };
        ws.onclose = function () {
          ws = null;
          if (!wsClosed && !document.hidden) {
            if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
            wsReconnectTimer = setTimeout(connectWebSocket, 3000);
          }
        };
        ws.onerror = function () {
          try { if (ws) ws.close(); } catch (_err) {}
        };
      } catch (_err) {}
    }

    function start() {
      wsClosed = false;
      refresh(true);
      connectWebSocket();
      if (timer) clearInterval(timer);
      timer = setInterval(function () {
        if (!document.hidden && (!ws || ws.readyState !== WebSocket.OPEN)) refresh(false);
      }, pollMs);
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener("pagehide", stop);
    }

    function stop() {
      wsClosed = true;
      if (timer) clearInterval(timer);
      timer = null;
      if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
      if (ws) {
        try { ws.close(); } catch (_err) {}
        ws = null;
      }
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", stop);
      if (channel) {
        try { channel.close(); } catch (_err) {}
        channel = null;
      }
    }

    start();
    return {
      refresh: refresh,
      openRoute: openRoute,
      focusCollector: focusCollector,
      flyToCollector: flyToCollector,
      stop: stop,
      getCollectors: function () {
        return lastCollectors.slice();
      },
      setStatus: setStatus
    };
  }

  async function postLocation(position, active, force, extra) {
    if (!window.WWApi || !WWApi.getToken || !WWApi.getToken()) return null;
    extra = extra || {};
    if (active === false && !position) {
      return WWApi.api("/api/tracking/location", {
        method: "POST",
        body: {
          active: false,
          status: extra.status || "inactive",
          assignedRequestId: extra.assignedRequestId || undefined
        }
      });
    }
    var coords = position.coords;
    var now = Date.now();
    if (!force && active !== false && lastSent) {
      var movedM = haversineMeters(lastSent.lat, lastSent.lng, coords.latitude, coords.longitude);
      var elapsedMs = now - lastSentAt;
      /* Real-time responsive sync: push whenever moved >= 3m or >= 4s elapsed */
      if (movedM < 3 && elapsedMs < 4000) {
        return { ok: true, skipped: true };
      }
    }
    lastSent = { lat: coords.latitude, lng: coords.longitude };
    lastSentAt = now;
    return WWApi.api("/api/tracking/location", {
      method: "POST",
      body: {
        lat: coords.latitude,
        lng: coords.longitude,
        heading: coords.heading,
        accuracy: coords.accuracy,
        active: active !== false,
        status: active !== false ? "active" : (extra.status || "inactive"),
        assignedRequestId: extra.assignedRequestId || undefined
      }
    });
  }

  function emitCollectorStatus(msg, statusCode) {
    if (typeof activeStatusCb === "function") activeStatusCb(msg, statusCode || null);
  }

  function bindNetworkListeners() {
    if (netListenersBound) return;
    netListenersBound = true;
    window.addEventListener("offline", function () {
      if (isSharing()) emitCollectorStatus("Connection Lost — waiting for internet to resume live GPS.", "connection_lost");
    });
    window.addEventListener("online", function () {
      if (isSharing() && navigator.geolocation) {
        emitCollectorStatus("Reconnecting live GPS…", "active");
        navigator.geolocation.getCurrentPosition(
          function (pos) {
            postLocation(pos, true, true).then(function (res) {
              if (res && res.ok) {
                emitCollectorStatus(
                  "Active · " + (res.currentLocation || "Location updated") +
                    (pos.coords.accuracy ? " (±" + Math.round(pos.coords.accuracy) + "m)" : ""),
                  "active"
                );
              }
            });
          },
          function () {},
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
        );
      }
    });
  }

  function startCollectorShare(onStatus, opts) {
    activeStatusCb = onStatus || activeStatusCb;
    opts = opts || {};
    bindNetworkListeners();
    if (!navigator.geolocation) {
      emitCollectorStatus("Location Permission Denied — GPS not supported on this device.", "permission_denied");
      postLocation(null, false, true, { status: "permission_denied" });
      return false;
    }
    try {
      localStorage.setItem(SHARE_KEY, "1");
    } catch (_err) {}
    stopCollectorShare(true);

    var handleFix = function (pos, forceFirst) {
      postLocation(pos, true, Boolean(forceFirst), { assignedRequestId: opts.assignedRequestId }).then(function (res) {
        if (!res) return;
        if (res.skipped) return;
        if (res.ok) {
          var place = res.currentLocation ? " · " + res.currentLocation : "";
          var acc = pos.coords && isFinite(pos.coords.accuracy) ? " (±" + Math.round(pos.coords.accuracy) + "m)" : "";
          emitCollectorStatus("Active" + place + acc, "active");
        } else {
          emitCollectorStatus(res.error || "Could not sync GPS location.", "connection_lost");
        }
      });
    };

    var handleErr = function (err) {
      if (err && err.code === 1) {
        try { localStorage.setItem(SHARE_KEY, "0"); } catch (_e) {}
        stopCollectorShare(true);
        postLocation(null, false, true, { status: "permission_denied" });
        emitCollectorStatus("Location Permission Denied — click the site icon in your browser address bar, set Location to Allow, then click Share my location.", "permission_denied");
      } else if (err && err.code === 2) {
        emitCollectorStatus("Connection Lost — GPS signal unavailable.", "connection_lost");
      } else if (err && err.code === 3) {
        emitCollectorStatus("Acquiring GPS signal…", "active");
      } else {
        emitCollectorStatus("Allow location access to share your live truck position.", "permission_denied");
      }
    };

    /* Instant first fix so the map updates immediately upon starting */
    navigator.geolocation.getCurrentPosition(
      function (pos) { handleFix(pos, true); },
      handleErr,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
    );

    shareWatchId = navigator.geolocation.watchPosition(
      function (pos) { handleFix(pos, false); },
      handleErr,
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    );

    /* 15s heartbeat keeps server status Active well under LIVE_STALE_MS (45s) */
    shareHeartbeat = setInterval(function () {
      if (!navigator.onLine) {
        emitCollectorStatus("Connection Lost — offline.", "connection_lost");
        return;
      }
      if (Date.now() - lastSentAt < 14000) return;
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          postLocation(pos, true, true, { assignedRequestId: opts.assignedRequestId });
        },
        function () {},
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
      );
    }, 15000);

    emitCollectorStatus("Active — acquiring GPS location…", "active");
    return true;
  }

  function stopCollectorShare(keepFlag) {
    if (shareWatchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(shareWatchId);
      shareWatchId = null;
    }
    if (shareHeartbeat) {
      clearInterval(shareHeartbeat);
      shareHeartbeat = null;
    }
    if (!keepFlag) {
      lastSent = null;
      lastSentAt = 0;
      try {
        localStorage.setItem(SHARE_KEY, "0");
      } catch (_err) {}
      emitCollectorStatus("Inactive — location tracking stopped.", "inactive");
      return postLocation(null, false, true, { status: "inactive" });
    }
    return Promise.resolve({ ok: true });
  }

  function isSharing() {
    try {
      return localStorage.getItem(SHARE_KEY) !== "0";
    } catch (_err) {
      return true;
    }
  }

  global.WWTrack = {
    attach: attach,
    openRoute: function (map, spec, options) {
      var ctrl = attach(map, Object.assign({ fit: false, pollMs: 999999999 }, options || {}));
      if (!ctrl) return Promise.resolve(null);
      ctrl.stop();
      return ctrl.openRoute(spec);
    },
    startCollectorShare: startCollectorShare,
    stopCollectorShare: stopCollectorShare,
    isSharing: isSharing,
    formatDistance: formatDistance,
    formatDuration: formatDuration
  };
})(window);
