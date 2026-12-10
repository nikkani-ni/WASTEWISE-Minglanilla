/* [FILE] Landing page public data (schedules, guidelines, live tracker).
   Full map: ADJUST.txt */
(function () {
  "use strict";
  var list = document.getElementById("landingScheduleList");
  var search = document.getElementById("landingScheduleSearch");
  var status = document.getElementById("landingMapStatus");
  if (!list || !search || !status || !window.WWApi) return;

  var schedules = [];
  var pins = [];
  var mapControl = null;
  var trackControl = null;
  var trackerMapControl = null;
  var trackBtn = document.getElementById("landingTrackBtn");
  var routeBtn = document.getElementById("landingRouteBtn");
  var trackStatus = document.getElementById("landingTrackStatus");
  var trackerList = document.getElementById("landingTrackerList");
  var trackerNote = document.getElementById("landingTrackerMapNote");
  var selectedCollectorId = null;

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function pinFor(item) {
    var area = String(item.area || "").toLowerCase();
    return pins.find(function (pin) {
      var barangay = String(pin.barangay || "").toLowerCase();
      return barangay && (area.indexOf(barangay) !== -1 || barangay.indexOf(area) !== -1);
    });
  }

  function pinLabel(pin) {
    var title = String(pin.title || "Collection point");
    var barangay = String(pin.barangay || "").trim();
    return barangay && title.toLowerCase().indexOf(barangay.toLowerCase()) === -1 ? title + " · " + barangay : title;
  }

  function homeRunStatus(item) {
    if (item && item.statusLabel) {
      return { key: item.runStatus || "pending", label: item.statusLabel };
    }
    if (item && item.runStatus === "on_the_way") {
      return { key: "on_the_way", label: "On the way" };
    }
    return { key: "pending", label: "Pending" };
  }

  function render() {
    var query = search.value.trim().toLowerCase();
    var filtered = schedules.filter(function (item) {
      return [
        item.area,
        item.barangay,
        item.dayOfWeek,
        item.timeWindow,
        item.notes,
        item.runStatus,
        item.statusLabel,
        item.collectorName
      ].join(" ").toLowerCase().includes(query);
    });
    if (!filtered.length) {
      list.innerHTML = '<p class="landing-empty">' + (schedules.length ? "No published schedules match your search." : "No active collection schedules are available right now.") + "</p>";
      return;
    }
    list.innerHTML = filtered.map(function (item) {
      var pin = pinFor(item);
      var run = homeRunStatus(item);
      var sub = item.collectorName
        ? ("Collector: " + item.collectorName + (item.barangay ? " · " + item.barangay : ""))
        : (pin ? pinLabel(pin) : (item.barangay ? (item.barangay + " · Purok pickup") : "Barangay collection point"));
      var trackAction = item.collectorId && item.stage < 4
        ? '<span class="landing-track-chip" role="button" tabindex="0" data-track-collector="' + escapeHtml(item.collectorId) + '" data-sched-id="' + escapeHtml(item.id) + '">Track collector (GPS)</span>'
        : "";
      return '<button class="landing-schedule-card is-clean-card" type="button" data-schedule="' + escapeHtml(item.id) + '">' +
        '<span class="landing-card-top">' +
          '<strong class="landing-card-title">' + escapeHtml(item.area) + '</strong>' +
          '<span class="landing-run-status is-' + escapeHtml(run.key) + '">' + escapeHtml(run.label) + '</span>' +
        '</span>' +
        '<span class="landing-card-datetime">' + escapeHtml(item.dayOfWeek || "TBA") + ' · ' + escapeHtml(item.timeWindow || "Time to be confirmed") + '</span>' +
        '<span class="landing-card-foot">' +
          '<small class="landing-card-sub">' + escapeHtml(sub) + '</small>' +
          trackAction +
        '</span>' +
      '</button>';
    }).join("");

    list.querySelectorAll("[data-track-collector]").forEach(function (chip) {
      chip.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var colId = chip.getAttribute("data-track-collector");
        var schedId = chip.getAttribute("data-sched-id");
        var schedule = schedules.find(function (item) { return String(item.id) === String(schedId); });
        var targetPin = schedule && schedule.lat != null && schedule.lng != null
          ? { lat: Number(schedule.lat), lng: Number(schedule.lng), label: schedule.area }
          : (function () {
              var p = schedule && pinFor(schedule);
              return p && p.lat != null && p.lng != null ? { lat: Number(p.lat), lng: Number(p.lng), label: schedule.area || pinLabel(p) } : null;
            })();
        var mapEl = document.getElementById("landingMap");
        if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        if (trackControl) {
          selectedCollectorId = colId;
          trackControl.refresh(true).then(function () {
            var cols = trackControl.getCollectors ? trackControl.getCollectors() : [];
            var chosen = cols.find(function (c) { return String(c.collectorId) === String(colId); }) || cols[0];
            if (chosen && chosen.lat != null && chosen.lng != null && targetPin) {
              trackControl.openRoute({
                fromLat: chosen.lat,
                fromLng: chosen.lng,
                toLat: targetPin.lat,
                toLng: targetPin.lng,
                collectorId: chosen.collectorId,
                label: (chosen.fullName || "Collector") + " → " + targetPin.label
              });
              status.textContent = "Tracking " + (chosen.fullName || "Collector") + " → " + targetPin.label;
              return;
            }
            if (targetPin && mapControl && mapControl.map) {
              mapControl.map.setView([targetPin.lat, targetPin.lng], 16, { animate: true });
              L.popup()
                .setLatLng([targetPin.lat, targetPin.lng])
                .setContent("<b>" + escapeHtml(targetPin.label) + "</b><br>Collector GPS not active yet")
                .openOn(mapControl.map);
              status.textContent = "Selected location: " + targetPin.label + " (waiting for live collector GPS)";
              return;
            }
            trackControl.focusCollector(colId);
          });
        }
      });
    });

    list.querySelectorAll("[data-schedule]").forEach(function (button) {
      button.addEventListener("click", function () {
        var schedule = schedules.find(function (item) { return item.id === button.dataset.schedule; });
        if (schedule && schedule.lat != null && schedule.lng != null && mapControl && mapControl.map) {
          mapControl.map.setView([Number(schedule.lat), Number(schedule.lng)], 16, { animate: true });
          L.popup()
            .setLatLng([Number(schedule.lat), Number(schedule.lng)])
            .setContent("<b>" + escapeHtml(schedule.area) + "</b><br>" + escapeHtml(schedule.statusLabel || "Scheduled"))
            .openOn(mapControl.map);
          status.textContent = "Selected location: " + schedule.area;
          return;
        }
        var pin = schedule && pinFor(schedule);
        if (pin && mapControl) {
          mapControl.focusPin(pin.id);
          status.textContent = "Selected location: " + pinLabel(pin);
        } else {
          status.textContent = "No published map location is associated with this schedule yet.";
        }
      });
    });
  }

  function placeLine(collector) {
    var job = (collector.jobs || []).find(function (j) { return j.pinLabel || j.wasteType; });
    if (job && job.pinLabel) return job.pinLabel;
    if (collector.barangay) return collector.barangay + ", Minglanilla";
    return "Minglanilla route";
  }

  function renderTrackerList(collectors) {
    if (!trackerList) return;
    if (!collectors.length) {
      trackerList.innerHTML = '<p class="landing-empty">No collector truck is live right now. Status updates when a collector shares location.</p>';
      return;
    }
    trackerList.innerHTML = collectors.map(function (c) {
      var job = (c.jobs || []).find(function (j) { return j.lat != null && j.lng != null; }) || (c.jobs || [])[0];
      var active = selectedCollectorId === c.collectorId ? " is-selected" : "";
      return '<button class="landing-schedule-card' + active + '" type="button" data-collector="' + escapeHtml(c.collectorId) + '">' +
        '<span class="landing-day">Live</span>' +
        '<span class="landing-schedule-detail"><strong>' + escapeHtml(c.fullName) +
        '</strong><span>' + escapeHtml(placeLine(c)) + '</span><small>' +
        escapeHtml(job ? ("Special stop #" + job.code) : "Regular route · sharing GPS") +
        '</small></span>' +
        '<span class="landing-run-status is-on_the_way">Track</span></button>';
    }).join("");

    trackerList.querySelectorAll("[data-collector]").forEach(function (button) {
      button.addEventListener("click", function () {
        selectedCollectorId = button.getAttribute("data-collector");
        renderTrackerList(collectors);
        if (!trackControl) return;
        var mapEl = document.getElementById("landingTrackerMap");
        if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        trackControl.focusCollector(selectedCollectorId).then(function (result) {
          if (result && result.collector && trackerNote && !result.route) {
            trackerNote.textContent = result.collector.fullName + " is live near " + placeLine(result.collector) + ".";
          }
        });
      });
    });
  }

  function wireTracker(map) {
    if (!window.WWTrack || !map) return;
    trackControl = WWTrack.attach(map, {
      statusEl: trackStatus,
      emptyText: "No collector truck is sharing a live location right now.",
      fit: true,
      onRoute: function (res) {
        if (trackerNote) {
          trackerNote.textContent =
            "Live route · " +
            WWTrack.formatDistance(res.distanceKm) +
            " · about " +
            WWTrack.formatDuration(res.durationMin);
        }
      }
    });
    var originalRefresh = trackControl.refresh;
    trackControl.refresh = async function () {
      await originalRefresh();
      renderTrackerList(trackControl.getCollectors());
    };
    trackControl.refresh();
    async function trackAndFollow(preferredId) {
      trackBtn && trackBtn.classList.add("is-on");
      await trackControl.refresh();
      var listLive = trackControl.getCollectors();
      var pick =
        (preferredId && listLive.find(function (c) { return c.collectorId === preferredId; })) ||
        listLive[0];
      if (pick) selectedCollectorId = pick.collectorId;
      renderTrackerList(listLive);
      var mapEl = document.getElementById("landingTrackerMap");
      if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return trackControl.focusCollector(selectedCollectorId);
    }

    if (trackBtn) {
      trackBtn.addEventListener("click", function () {
        trackAndFollow(selectedCollectorId);
      });
    }
    if (routeBtn) {
      routeBtn.addEventListener("click", function () {
        trackAndFollow(selectedCollectorId);
      });
    }
  }

  function loadSchedules() {
    return Promise.all([WWApi.api("/api/public/schedules"), WWApi.api("/api/public/pins")]).then(function (results) {
      if (results[0].ok) schedules = results[0].schedules || [];
      else list.innerHTML = '<p class="landing-empty">' + escapeHtml(results[0].error || "Schedules could not be loaded.") + "</p>";
      if (results[1].ok) pins = results[1].pins || [];
      if (results[0].ok) render();
    });
  }

  search.addEventListener("input", render);

  loadSchedules().then(function () {
    if (!window.WWMap) {
      status.textContent = "Map service unavailable.";
      return;
    }
    WWMap.ready(function () {
      mapControl = WWMap.createPinMap({
        el: "landingMap",
        interactive: false,
        pins: pins,
        showAttribution: false,
        placeLabels: true,
        darkBase: true
      });
      if (!pins.length) status.textContent = "No public collection locations have been published yet.";

      if (mapControl && mapControl.map) wireTracker(mapControl.map);
    }, function () {
      status.textContent = "Map service unavailable. Schedule names remain available in the list.";
    });
  }).catch(function () {
    list.innerHTML = '<p class="landing-empty">Schedules could not be loaded.</p>';
  });

  /* Keep schedule Pending / On the way status fresh on the home page */
  setInterval(function () {
    WWApi.api("/api/public/schedules").then(function (res) {
      if (!res.ok) return;
      schedules = res.schedules || [];
      render();
    });
  }, 20000);

  /* Home floating notification bell & panel */
  var notifBtn = document.getElementById("homeNotifBtn");
  var notifPanel = document.getElementById("homeNotifPanel");
  var notifList = document.getElementById("homeNotifList");
  var notifBadge = document.getElementById("homeNotifBadge");
  if (notifBtn && notifPanel && notifList) {
    function renderNotifs(items) {
      if (!items || !items.length) {
        notifList.innerHTML = '<p class="home-notif-empty">No new community announcements.</p>';
        if (notifBadge) notifBadge.classList.add("hide");
        return;
      }
      if (notifBadge) {
        notifBadge.textContent = String(items.length);
        notifBadge.classList.remove("hide");
      }
      notifList.innerHTML = items.slice(0, 6).map(function (it) {
        var title = esc(it.title || it.barangay || "Collection Update");
        var body = esc(it.body || it.message || it.notes || "");
        var meta = esc(it.created_at || it.date || "Minglanilla");
        return '<div class="home-notif-item"><strong>' + title + "</strong>" + (body ? "<p>" + body + "</p>" : "") + "<span>" + meta + "</span></div>";
      }).join("");
    }
    function loadPublicNotifs() {
      WWApi.api("/api/public/announcements").then(function (res) {
        var listItems = (res && res.ok && Array.isArray(res.announcements)) ? res.announcements : [];
        renderNotifs(listItems);
      }).catch(function () {
        renderNotifs([]);
      });
    }
    loadPublicNotifs();
    setInterval(loadPublicNotifs, 20000);

    notifBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = notifPanel.hidden;
      notifPanel.hidden = !open;
      notifBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function (e) {
      if (!notifPanel.hidden && !notifPanel.contains(e.target) && !notifBtn.contains(e.target)) {
        notifPanel.hidden = true;
        notifBtn.setAttribute("aria-expanded", "false");
      }
    });
  }
})();
