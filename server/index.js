const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const {
  db,
  uploadDir,
  publicUser,
  normalizeContact,
  findUserByContact,
  nextRequestCode,
  addNotification,
  mapRequest
} = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "wastewise-capstone-secret-change-me";
const SPECIAL_FEE = 150;
const ROOT = path.join(__dirname, "..");

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use("/uploads", express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safe = String(file.originalname || "photo").replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, Date.now() + "-" + safe);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) return cb(new Error("Only image uploads are allowed"));
    cb(null, true);
  }
});

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
}

function authOptional(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.id);
    req.user = row ? publicUser(row) : null;
  } catch (_err) {
    req.user = null;
  }
  next();
}

function authRequired(req, res, next) {
  authOptional(req, res, () => {
    if (!req.user) return res.status(401).json({ ok: false, error: "Please log in first." });
    next();
  });
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ ok: false, error: "You do not have permission for this action." });
    }
    next();
  };
}

function isValidPassword(password) {
  return typeof password === "string" && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

function isValidContact(value) {
  const n = normalizeContact(value);
  if (n.kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(n.value);
  if (n.kind === "phone") return n.value.length >= 7 && n.value.length <= 15;
  return false;
}

function whenLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yday = new Date();
  yday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/* ---------- Auth ---------- */
app.post("/api/auth/register", (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const contact = String(req.body.contact || "").trim();
    const password = String(req.body.password || "");
    const role = "Resident";

    if (fullName.length < 2) return res.status(400).json({ ok: false, field: "name", error: "Please enter your full name." });
    if (!isValidContact(contact)) return res.status(400).json({ ok: false, field: "contact", error: "Enter a valid email or phone number." });
    if (!isValidPassword(password)) {
      return res.status(400).json({ ok: false, field: "password", error: "Password needs 8+ characters with a letter and a number." });
    }
    if (findUserByContact(contact)) {
      return res.status(409).json({ ok: false, field: "contact", error: "That email or phone is already registered." });
    }

    const n = normalizeContact(contact);
    const id = "user-" + Date.now();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'Tungkop', 'Purok 4, Tungkop, Minglanilla, Cebu', '', ?)
    `).run(
      id,
      fullName,
      n.kind === "email" ? n.value : "",
      n.kind === "phone" ? n.value : "",
      bcrypt.hashSync(password, 10),
      role,
      now
    );

    const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(id));
    addNotification(id, "Welcome to Waste Wise", "You can now schedule pickups and track them here.");
    res.json({ ok: true, token: signToken(user), user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Registration failed." });
  }
});

app.post("/api/auth/login", (req, res) => {
  try {
    const contact = String(req.body.contact || "").trim();
    const password = String(req.body.password || "");
    const row = findUserByContact(contact);
    if (!row) return res.status(401).json({ ok: false, field: "contact", error: "No account found with that email or phone." });
    if (!bcrypt.compareSync(password, row.password_hash)) {
      return res.status(401).json({ ok: false, field: "password", error: "Incorrect password. Please try again." });
    }
    const user = publicUser(row);
    res.json({ ok: true, token: signToken(user), user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Login failed." });
  }
});

app.get("/api/auth/me", authRequired, (req, res) => {
  res.json({ ok: true, user: req.user });
});

app.put("/api/auth/profile", authRequired, (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const phoneDigits = String(req.body.phone || "").replace(/\D/g, "");
    const barangay = String(req.body.barangay || "").trim();
    const address = String(req.body.address || "").trim();

    if (fullName.length < 2) return res.status(400).json({ ok: false, error: "Name is too short." });
    if (!email && !phoneDigits) return res.status(400).json({ ok: false, error: "Provide an email or phone number." });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: "Invalid email." });
    if (phoneDigits && (phoneDigits.length < 7 || phoneDigits.length > 15)) {
      return res.status(400).json({ ok: false, error: "Invalid phone number." });
    }

    const clash = db.prepare(`
      SELECT id FROM users
      WHERE id != ?
        AND ((? != '' AND email = ?) OR (? != '' AND phone = ?))
      LIMIT 1
    `).get(req.user.id, email, email, phoneDigits, phoneDigits);
    if (clash) return res.status(409).json({ ok: false, error: "That email or phone is already used." });

    db.prepare(`
      UPDATE users SET full_name = ?, email = ?, phone = ?, barangay = ?, address = ? WHERE id = ?
    `).run(fullName, email || "", phoneDigits || "", barangay, address, req.user.id);

    const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id));
    res.json({ ok: true, user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not save profile." });
  }
});

app.post("/api/auth/change-password", authRequired, (req, res) => {
  try {
    const current = String(req.body.currentPassword || "");
    const next = String(req.body.newPassword || "");
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!bcrypt.compareSync(current, row.password_hash)) {
      return res.status(400).json({ ok: false, field: "current", error: "Your current password is incorrect." });
    }
    if (!isValidPassword(next)) {
      return res.status(400).json({ ok: false, field: "new", error: "New password needs 8+ characters with a letter and a number." });
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(bcrypt.hashSync(next, 10), req.user.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not change password." });
  }
});

/* ---------- Guest / public ---------- */
app.get("/api/public/pins", (_req, res) => {
  const rows = db.prepare("SELECT * FROM collection_pins WHERE is_public = 1 ORDER BY created_at DESC").all();
  res.json({
    ok: true,
    pins: rows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      lat: p.lat,
      lng: p.lng,
      barangay: p.barangay,
      scheduleNote: p.schedule_note
    }))
  });
});

app.get("/api/public/announcements", (_req, res) => {
  const rows = db.prepare("SELECT * FROM announcements ORDER BY created_at DESC").all();
  res.json({
    ok: true,
    announcements: rows.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      day: a.day,
      month: a.month
    }))
  });
});

app.get("/api/public/guidelines", (_req, res) => {
  res.json({
    ok: true,
    guidelines: [
      { title: "Tie and seal bags", text: "Use tied bags so waste does not spill on the road." },
      { title: "Sort when you can", text: "Keep wet, dry, and recyclables separate if possible." },
      { title: "Bring on time", text: "Arrive during your chosen time slot at the pinned point." },
      { title: "No burning", text: "Do not burn waste. Report dumping instead." }
    ]
  });
});

/* ---------- Reports (guest allowed) ---------- */
app.post("/api/reports/disposal", authOptional, upload.single("photo"), (req, res) => {
  try {
    const reportType = String(req.body.reportType || "").trim();
    const place = String(req.body.place || "").trim();
    const details = String(req.body.details || "").trim();
    const whenSeen = String(req.body.whenSeen || "").trim();
    const lat = req.body.lat !== undefined && req.body.lat !== "" ? Number(req.body.lat) : null;
    const lng = req.body.lng !== undefined && req.body.lng !== "" ? Number(req.body.lng) : null;

    if (!reportType) return res.status(400).json({ ok: false, error: "Choose what you saw." });
    if (!place) return res.status(400).json({ ok: false, error: "Tell us the place." });

    const id = "disp-" + Date.now();
    const photoUrl = req.file ? "/uploads/" + req.file.filename : null;
    db.prepare(`
      INSERT INTO disposal_reports (id, reporter_id, report_type, place, details, when_seen, photo_url, lat, lng, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(id, req.user ? req.user.id : null, reportType, place, details, whenSeen || null, photoUrl, lat, lng, new Date().toISOString());

    if (req.user) addNotification(req.user.id, "Report received", "Thank you. The barangay office will review your report.");

    const staff = db.prepare("SELECT id FROM users WHERE role IN ('Staff','BarangayOfficial','PurokHead')").all();
    for (const s of staff) {
      addNotification(s.id, "New disposal report", reportType + " reported at " + place);
    }

    res.json({ ok: true, id, photoUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not save report." });
  }
});

app.get("/api/reports/disposal", authRequired, requireRoles("PurokHead", "BarangayOfficial", "Staff"), (req, res) => {
  const rows = db.prepare("SELECT * FROM disposal_reports ORDER BY created_at DESC").all();
  res.json({
    ok: true,
    reports: rows.map((r) => ({
      id: r.id,
      reportType: r.report_type,
      place: r.place,
      details: r.details,
      whenSeen: r.when_seen,
      photoUrl: r.photo_url,
      lat: r.lat,
      lng: r.lng,
      status: r.status,
      createdAt: r.created_at
    }))
  });
});

/* ---------- Notifications ---------- */
app.get("/api/notifications", authRequired, (req, res) => {
  const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
  res.json({
    ok: true,
    notifications: rows.map((n) => ({
      id: n.id,
      title: n.title,
      text: n.text,
      unread: Boolean(n.unread),
      when: whenLabel(n.created_at),
      createdAt: n.created_at
    }))
  });
});

app.post("/api/notifications/read-all", authRequired, (req, res) => {
  db.prepare("UPDATE notifications SET unread = 0 WHERE user_id = ?").run(req.user.id);
  res.json({ ok: true });
});

/* ---------- Pickup requests ---------- */
app.get("/api/requests", authRequired, (req, res) => {
  let rows;
  if (req.user.role === "Resident") {
    rows = db.prepare("SELECT * FROM pickup_requests WHERE requester_id = ? ORDER BY created_at DESC").all(req.user.id);
  } else if (req.user.role === "Collector") {
    rows = db.prepare("SELECT * FROM pickup_requests WHERE collector_id = ? ORDER BY created_at DESC").all(req.user.id);
  } else if (req.user.role === "PurokHead") {
    rows = db.prepare("SELECT * FROM pickup_requests WHERE type = 'regular' OR requester_id = ? ORDER BY created_at DESC").all(req.user.id);
  } else {
    rows = db.prepare("SELECT * FROM pickup_requests ORDER BY created_at DESC").all();
  }
  res.json({ ok: true, requests: rows.map(mapRequest) });
});

app.get("/api/requests/:id", authRequired, (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Request not found." });
  const mapped = mapRequest(row);
  if (req.user.role === "Resident" && mapped.requesterId !== req.user.id) {
    return res.status(403).json({ ok: false, error: "Not your request." });
  }
  res.json({ ok: true, request: mapped });
});

app.post("/api/requests", authRequired, (req, res) => {
  try {
    const type = req.body.type === "regular" ? "regular" : "special";
    if (type === "special" && req.user.role !== "Resident") {
      return res.status(403).json({ ok: false, error: "Only residents create special pickups." });
    }
    if (type === "regular" && !["PurokHead", "Staff"].includes(req.user.role)) {
      return res.status(403).json({ ok: false, error: "Only Purok Heads create regular pickups." });
    }

    const wasteType = String(req.body.wasteType || "").trim();
    const bags = Number(req.body.bags || 1);
    const date = String(req.body.date || "").trim();
    const time = String(req.body.time || "").trim();
    const note = String(req.body.note || "").trim();
    const lat = req.body.lat !== undefined && req.body.lat !== "" ? Number(req.body.lat) : null;
    const lng = req.body.lng !== undefined && req.body.lng !== "" ? Number(req.body.lng) : null;
    const pinLabel = String(req.body.pinLabel || "").trim();

    if (!wasteType || !date || !time) return res.status(400).json({ ok: false, error: "Waste type, date, and time are required." });
    if (!lat || !lng) return res.status(400).json({ ok: false, error: "Please pin the collection location on the map." });

    const id = "req-" + Date.now();
    const code = nextRequestCode();
    const now = new Date().toISOString();
    const fee = type === "special" ? SPECIAL_FEE : 0;
    const barangayStatus = type === "regular" ? "pending" : "n/a";

    db.prepare(`
      INSERT INTO pickup_requests
        (id, code, type, requester_id, waste_type, bags, pickup_date, time_slot, note, stage, cancelled, lat, lng, pin_label, collector_id, fee_amount, fee_paid, barangay_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL, ?, 0, ?, ?, ?)
    `).run(id, code, type, req.user.id, wasteType, bags, date, time, note, lat, lng, pinLabel, fee, barangayStatus, now, now);

    addNotification(req.user.id, "Request submitted", "Request #" + code + " is waiting for the next step.");

    if (type === "regular") {
      const officials = db.prepare("SELECT id FROM users WHERE role = 'BarangayOfficial'").all();
      for (const o of officials) addNotification(o.id, "Regular pickup to review", "Request #" + code + " needs barangay review.");
    } else {
      const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
      for (const s of staff) addNotification(s.id, "Special pickup waiting", "Request #" + code + " needs payment/verification.");
    }

    res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(id)) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not create request." });
  }
});

app.post("/api/requests/:id/pay", authRequired, requireRoles("Resident"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.requester_id !== req.user.id) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.type !== "special") return res.status(400).json({ ok: false, error: "Only special pickups need payment." });
  if (row.fee_paid) return res.json({ ok: true, request: mapRequest(row), message: "Already paid." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET fee_paid = 1, updated_at = ? WHERE id = ?").run(now, row.id);
  addNotification(req.user.id, "Payment received", "Demo payment of ₱" + row.fee_amount + " recorded for #" + row.code + ".");
  const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
  for (const s of staff) addNotification(s.id, "Special pickup paid", "#" + row.code + " is ready to verify.");

  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/cancel", authRequired, (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Request not found." });
  if (req.user.role === "Resident" && row.requester_id !== req.user.id) {
    return res.status(403).json({ ok: false, error: "Not your request." });
  }
  if (row.stage !== 0 || row.cancelled) return res.status(400).json({ ok: false, error: "Only pending requests can be cancelled." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET cancelled = 1, updated_at = ? WHERE id = ?").run(now, row.id);
  addNotification(row.requester_id, "Request cancelled", "Request #" + row.code + " was cancelled.");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/barangay-review", authRequired, requireRoles("BarangayOfficial", "Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.type !== "regular") return res.status(400).json({ ok: false, error: "Only regular requests need barangay review." });

  const decision = req.body.decision === "rejected" ? "rejected" : "approved";
  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET barangay_status = ?, updated_at = ? WHERE id = ?").run(decision, now, row.id);

  if (decision === "approved") {
    const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
    for (const s of staff) addNotification(s.id, "Ready for staff verify", "#" + row.code + " was approved by barangay.");
  }
  addNotification(row.requester_id, "Barangay review", "Request #" + row.code + " was " + decision + ".");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/verify", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.type === "special" && !row.fee_paid) return res.status(400).json({ ok: false, error: "Special pickup is not paid yet." });
  if (row.type === "regular" && row.barangay_status !== "approved") {
    return res.status(400).json({ ok: false, error: "Barangay must approve first." });
  }
  if (row.stage !== 0) return res.status(400).json({ ok: false, error: "Request is not waiting for verification." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET stage = 1, updated_at = ? WHERE id = ?").run(now, row.id);
  addNotification(row.requester_id, "Request verified", "Request #" + row.code + " passed verification.");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/assign", authRequired, requireRoles("Staff"), (req, res) => {
  const collectorId = String(req.body.collectorId || "");
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  const collector = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'Collector'").get(collectorId);
  if (!row || row.cancelled) return res.status(404).json({ ok: false, error: "Request not found." });
  if (!collector) return res.status(400).json({ ok: false, error: "Pick a valid collector." });
  if (row.stage < 1) return res.status(400).json({ ok: false, error: "Verify the request first." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET collector_id = ?, stage = 2, updated_at = ? WHERE id = ?").run(collectorId, now, row.id);
  addNotification(row.requester_id, "Collector assigned", collector.full_name + " will collect request #" + row.code + ".");
  addNotification(collectorId, "New assignment", "You were assigned request #" + row.code + ".");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/status", authRequired, requireRoles("Collector", "Staff"), (req, res) => {
  const stage = Number(req.body.stage);
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled) return res.status(404).json({ ok: false, error: "Request not found." });
  if (req.user.role === "Collector" && row.collector_id !== req.user.id) {
    return res.status(403).json({ ok: false, error: "Not your assignment." });
  }
  if (![3, 4].includes(stage)) return res.status(400).json({ ok: false, error: "Collectors can set On the way (3) or Collected (4)." });
  if (row.stage < 2) return res.status(400).json({ ok: false, error: "Request must be assigned first." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET stage = ?, updated_at = ? WHERE id = ?").run(stage, now, row.id);
  const label = stage === 3 ? "On the way" : "Collected";
  addNotification(row.requester_id, "Status update", "Request #" + row.code + " is now: " + label + ".");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.get("/api/collectors", authRequired, requireRoles("Staff"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM users WHERE role = 'Collector' ORDER BY full_name").all();
  res.json({ ok: true, collectors: rows.map(publicUser) });
});

app.get("/api/collectors/:id", authRequired, (req, res) => {
  const row = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'Collector'").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Collector not found." });
  res.json({ ok: true, collector: publicUser(row) });
});

app.post("/api/reports/scattered", authRequired, requireRoles("Collector"), upload.single("photo"), (req, res) => {
  try {
    const place = String(req.body.place || "").trim();
    const details = String(req.body.details || "").trim();
    const lat = req.body.lat !== undefined && req.body.lat !== "" ? Number(req.body.lat) : null;
    const lng = req.body.lng !== undefined && req.body.lng !== "" ? Number(req.body.lng) : null;
    if (!place) return res.status(400).json({ ok: false, error: "Place is required." });

    const id = "scat-" + Date.now();
    const photoUrl = req.file ? "/uploads/" + req.file.filename : null;
    db.prepare(`
      INSERT INTO scattered_reports (id, collector_id, place, details, photo_url, lat, lng, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.id, place, details, photoUrl, lat, lng, new Date().toISOString());

    const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
    for (const s of staff) addNotification(s.id, "Scattered waste report", place + " reported by " + req.user.fullName);

    res.json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not save report." });
  }
});

app.post("/api/role-change", authRequired, (req, res) => {
  const wantedRole = String(req.body.wantedRole || "").trim();
  const reason = String(req.body.reason || "").trim();
  const allowed = ["PurokHead", "BarangayOfficial", "Staff", "Collector"];
  if (!allowed.includes(wantedRole)) return res.status(400).json({ ok: false, error: "Pick a valid role." });
  if (!reason) return res.status(400).json({ ok: false, error: "Please explain why." });

  const id = "role-" + Date.now();
  db.prepare(`
    INSERT INTO role_change_requests (id, user_id, wanted_role, reason, status, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `).run(id, req.user.id, wantedRole, reason, new Date().toISOString());
  addNotification(req.user.id, "Role change requested", "The administrator will review your request.");
  const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
  for (const s of staff) addNotification(s.id, "Role change request", req.user.fullName + " wants to be " + wantedRole);
  res.json({ ok: true, id });
});

app.post("/api/pins", authRequired, requireRoles("PurokHead", "BarangayOfficial", "Staff"), (req, res) => {
  const title = String(req.body.title || "").trim();
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!title || Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ ok: false, error: "Title and map pin are required." });
  }
  const id = "pin-" + Date.now();
  db.prepare(`
    INSERT INTO collection_pins (id, title, description, lat, lng, barangay, schedule_note, is_public, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    id,
    title,
    String(req.body.description || ""),
    lat,
    lng,
    String(req.body.barangay || "Tungkop"),
    String(req.body.scheduleNote || ""),
    req.user.id,
    new Date().toISOString()
  );
  res.json({ ok: true, id });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "WASTEWISE API", time: new Date().toISOString() });
});

/* Serve website files so one command runs everything */
app.use(express.static(ROOT));

app.use((err, _req, res, _next) => {
  res.status(400).json({ ok: false, error: err.message || "Something went wrong." });
});

app.listen(PORT, () => {
  console.log("");
  console.log("  WASTEWISE is awake!");
  console.log("  Open this in your browser:  http://localhost:" + PORT);
  console.log("  API health check:           http://localhost:" + PORT + "/api/health");
  console.log("");
  console.log("  Demo logins (password for all: demo1234)");
  console.log("    Resident   demo@wastewise.com");
  console.log("    Purok Head purok@wastewise.com");
  console.log("    Barangay   barangay@wastewise.com");
  console.log("    Staff      staff@wastewise.com");
  console.log("    Collector  collector@wastewise.com");
  console.log("");
});
