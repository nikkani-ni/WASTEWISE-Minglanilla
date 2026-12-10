/* ================================================================
   [FILE] API server — every /api route is in this file
   Search for [ADJUST]. Full map: ADJUST.txt
   [ADJUST] Port, host, login secret, special-pickup fee — constants below
   [ADJUST] Password rules — isValidPassword
   [ADJUST] Register, login, OTP, profile — section Auth
   [ADJUST] Public pins, announcements, schedules — section Guest / public
   [ADJUST] Disposal reports — section Reports
   [ADJUST] Pay, cancel, verify, assign, collect — section Pickup requests
   [ADJUST] Collection days — section Schedules
   [ADJUST] Dashboard numbers and ops map — section Dashboard & GIS
   ================================================================ */
const path = require("path");
const fs = require("fs");
const https = require("https");
const express = require("express");
const http = require("http");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const { WebSocketServer } = require("ws");
const {
  db,
  uploadDir,
  publicUser,
  normalizeContact,
  findUserByContact,
  nextRequestCode,
  addNotification,
  mapRequest,
  mapSchedule,
  mapDisposalReport,
  WASTE_CATEGORIES,
  suggestCollector,
  buildDashboardStats,
  findRecurringDisposal,
  isRequestOverdue,
  haversineKm
} = require("./db");
const { sendOtpEmail, showDevCode, isMailConfigured } = require("./mail");
const { isInsideMinglanilla, detectLocationName } = require("./location");

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const JWT_SECRET = process.env.JWT_SECRET || "wastewise-capstone-secret-change-me";
const SPECIAL_FEE = 200; /* [ADJUST] Special pickup fee in pesos. Match jsresident/data.js */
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

/* [ADJUST] Shared rules: login token, who may call a route, password shape, OTP */
function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
}

function authOptional(req, _res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ")
    ? header.slice(7)
    : (req.query && typeof req.query.token === "string" && req.query.token.trim() ? req.query.token.trim() : null);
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
    const allowed = req.user && (roles.includes(req.user.role) || (req.user.role === "Admin" && roles.includes("Staff")));
    if (!allowed) {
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

function makeOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function maskEmail(email) {
  const [name, domain] = String(email).split("@");
  if (!domain) return email;
  const shown = name.slice(0, Math.min(2, name.length));
  return shown + "***@" + domain;
}

async function savePendingAndSendOtp({ fullName, email, phone, passwordHash }) {
  const code = makeOtp();
  const now = new Date();
  const expires = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
  const id = "pending-" + Date.now();

  db.prepare("DELETE FROM pending_registrations WHERE email = ?").run(email);
  db.prepare(`
    INSERT INTO pending_registrations
      (id, full_name, email, phone, password_hash, otp_hash, otp_expires, attempts, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, fullName, email, phone || "", passwordHash, bcrypt.hashSync(code, 8), expires, now.toISOString());

  await sendOtpEmail(email, code, fullName);
  return { id, code };
}

/* ---------- [ADJUST] Auth: register, verify code, login, profile, password ---------- */
app.post("/api/auth/register", async (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const contact = String(req.body.contact || "").trim();
    const password = String(req.body.password || "");
    const verifyEmailRaw = String(req.body.verifyEmail || "").trim().toLowerCase();

    if (fullName.length < 2) return res.status(400).json({ ok: false, field: "name", error: "Please enter your full name." });
    if (!isValidContact(contact)) return res.status(400).json({ ok: false, field: "contact", error: "Enter a valid email or phone number." });
    if (!isValidPassword(password)) {
      return res.status(400).json({ ok: false, field: "password", error: "Password needs 8+ characters with a letter and a number." });
    }
    if (findUserByContact(contact)) {
      return res.status(409).json({ ok: false, field: "contact", error: "That email or phone is already registered." });
    }

    const n = normalizeContact(contact);
    let emailForOtp = "";
    let phone = "";

    if (n.kind === "email") {
      emailForOtp = n.value;
    } else {
      phone = n.value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(verifyEmailRaw)) {
        return res.status(400).json({
          ok: false,
          field: "verifyEmail",
          error: "Phone sign-up needs a Gmail/email address so we can send your verification code."
        });
      }
      emailForOtp = verifyEmailRaw;
      if (findUserByContact(emailForOtp)) {
        return res.status(409).json({ ok: false, field: "verifyEmail", error: "That email is already used by another account." });
      }
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    let pending;
    try {
      if (isMailConfigured()) {
        pending = await savePendingAndSendOtp({
          fullName,
          email: emailForOtp,
          phone,
          passwordHash
        });
      } else {
        // Capstone/local: OTP still required even without Gmail — code returned for the verify step
        const code = makeOtp();
        const now = new Date();
        const expires = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
        const id = "pending-" + Date.now();
        db.prepare("DELETE FROM pending_registrations WHERE email = ?").run(emailForOtp);
        db.prepare(`
          INSERT INTO pending_registrations
            (id, full_name, email, phone, password_hash, otp_hash, otp_expires, attempts, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        `).run(id, fullName, emailForOtp, phone || "", passwordHash, bcrypt.hashSync(code, 8), expires, now.toISOString());
        pending = { id, code };
      }
    } catch (mailErr) {
      return res.status(502).json({
        ok: false,
        error: mailErr.message || "Could not send verification email. Check Gmail App Password settings."
      });
    }

    const payload = {
      ok: true,
      needsVerification: true,
      email: emailForOtp,
      emailMasked: maskEmail(emailForOtp),
      message: isMailConfigured()
        ? "We sent a 6-digit code to your email. Enter it to finish registration."
        : "Enter the 6-digit code to finish registration. (Gmail not configured — use the on-screen code.)"
    };
    // Always require OTP before account is created; show code when mail is off or MAIL_DEV_SHOW_CODE=true
    if (showDevCode || !isMailConfigured()) payload.devCode = pending.code;
    res.json(payload);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Registration failed." });
  }
});

app.post("/api/auth/verify-otp", (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ ok: false, error: "Enter the 6-digit code from your email." });
    }

    const pending = db.prepare("SELECT * FROM pending_registrations WHERE email = ?").get(email);
    if (!pending) return res.status(404).json({ ok: false, error: "No pending registration found. Please register again." });
    if (pending.attempts >= 5) {
      return res.status(429).json({ ok: false, error: "Too many wrong attempts. Register again to get a new code." });
    }
    if (new Date(pending.otp_expires).getTime() < Date.now()) {
      return res.status(400).json({ ok: false, error: "Code expired. Request a new one." });
    }
    if (!bcrypt.compareSync(code, pending.otp_hash)) {
      db.prepare("UPDATE pending_registrations SET attempts = attempts + 1 WHERE id = ?").run(pending.id);
      return res.status(400).json({ ok: false, error: "Incorrect code. Check your Gmail and try again." });
    }

    if (findUserByContact(pending.email) || (pending.phone && findUserByContact(pending.phone))) {
      db.prepare("DELETE FROM pending_registrations WHERE id = ?").run(pending.id);
      return res.status(409).json({ ok: false, error: "Account already exists. Please log in." });
    }

    const id = "user-" + Date.now();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, email_verified, created_at)
      VALUES (?, ?, ?, ?, ?, 'Resident', 'Tungkop', 'Purok 4, Tungkop, Minglanilla, Cebu', '', 1, ?)
    `).run(id, pending.full_name, pending.email, pending.phone || "", pending.password_hash, now);

    db.prepare("DELETE FROM pending_registrations WHERE id = ?").run(pending.id);
    addNotification(id, "Welcome to Waste Wise", "Your email is verified. You can now schedule pickups.");

    const user = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(id));
    res.json({ ok: true, token: signToken(user), user });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Verification failed." });
  }
});

app.post("/api/auth/resend-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const pending = db.prepare("SELECT * FROM pending_registrations WHERE email = ?").get(email);
    if (!pending) return res.status(404).json({ ok: false, error: "No pending registration found. Please register again." });

    const code = makeOtp();
    const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare(`
      UPDATE pending_registrations
      SET otp_hash = ?, otp_expires = ?, attempts = 0
      WHERE id = ?
    `).run(bcrypt.hashSync(code, 8), expires, pending.id);

    if (isMailConfigured()) {
      await sendOtpEmail(email, code, pending.full_name);
    }

    const payload = {
      ok: true,
      email,
      emailMasked: maskEmail(email),
      message: "A new code was sent to your Gmail."
    };
    if (showDevCode || !isMailConfigured()) payload.devCode = code;
    res.json(payload);
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message || "Could not resend code." });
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
    if (row.email_verified === 0) {
      return res.status(403).json({
        ok: false,
        field: "contact",
        error: "Please verify your email first. Check your Gmail for the code."
      });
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

/* ---------- [ADJUST] Guest / public: pins, announcements, guidelines, schedules ---------- */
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

app.get("/api/public/schedules", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM collection_schedules WHERE active = 1 ORDER BY day_of_week, area")
    .all();

  const purokRows = db
    .prepare(
      `SELECT r.*, u.full_name AS requester_name, u.barangay AS requester_barangay,
              c.full_name AS collector_name
       FROM pickup_requests r
       JOIN users u ON u.id = r.requester_id
       LEFT JOIN users c ON c.id = r.collector_id
       WHERE r.type = 'regular' AND r.cancelled = 0 AND r.failed = 0
       ORDER BY r.created_at DESC
       LIMIT 30`
    )
    .all();

  const purokSchedules = purokRows.map((r) => {
    let statusKey = "pending";
    let statusLabel = "Pending";
    if (r.stage >= 4) {
      statusKey = "collected";
      statusLabel = "Collected";
    } else if (r.stage === 2 || r.stage === 3 || r.collector_id) {
      statusKey = "assigned";
      statusLabel = "Assigned Collector";
    } else if (r.stage === 1 || r.barangay_status === "approved") {
      statusKey = "approved";
      statusLabel = "Approved";
    }
    return {
      id: r.id,
      code: r.code,
      isPurokRequest: true,
      area: r.pin_label || r.requester_barangay || r.requester_name || "Purok Pickup",
      barangay: r.requester_barangay || "",
      dayOfWeek: r.pickup_date || "Scheduled",
      wasteCategory: r.waste_type || "Regular",
      timeWindow: r.time_slot || "Time to be confirmed",
      notes: r.note || "",
      lat: r.lat,
      lng: r.lng,
      stage: r.stage,
      collectorId: r.collector_id || null,
      collectorName: r.collector_name || "",
      runStatus: statusKey,
      statusLabel
    };
  });

  res.json({
    ok: true,
    schedules: purokSchedules.concat(rows.map(mapSchedule)),
    categories: WASTE_CATEGORIES
  });
});

app.get("/api/public/categories", (_req, res) => {
  res.json({ ok: true, categories: WASTE_CATEGORIES });
});

/* ---------- [ADJUST] Reports: submit and review disposal reports ---------- */
app.post("/api/reports/disposal", authOptional, upload.single("photo"), (req, res) => {
  try {
    const reportType = String(req.body.reportType || "").trim();
    const place = String(req.body.place || "").trim();
    const responsibleName = String(req.body.responsibleName || "").trim();
    const details = String(req.body.details || "").trim();
    const whenSeen = String(req.body.whenSeen || "").trim();
    const lat = req.body.lat !== undefined && req.body.lat !== "" ? Number(req.body.lat) : null;
    const lng = req.body.lng !== undefined && req.body.lng !== "" ? Number(req.body.lng) : null;

    if (!reportType) return res.status(400).json({ ok: false, error: "Choose what you saw." });
    if (!place) return res.status(400).json({ ok: false, error: "Tell us the place." });
    if (responsibleName.length > 120) return res.status(400).json({ ok: false, error: "The responsible person’s name must be 120 characters or fewer." });
    if (!req.user && !req.file) return res.status(400).json({ ok: false, error: "A photo is required as evidence." });
    if (!req.user && details.length < 10) return res.status(400).json({ ok: false, error: "Add a description of at least 10 characters." });
    if ((lat === null) !== (lng === null)) return res.status(400).json({ ok: false, error: "Select a complete map location." });
    if (!req.user && (lat === null || lng === null)) return res.status(400).json({ ok: false, error: "Select a location on the map or search for a place inside Minglanilla." });
    if ((lat !== null || lng !== null) && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
      return res.status(400).json({ ok: false, error: "Please select a valid map location." });
    }
    if (lat !== null && !isInsideMinglanilla(lat, lng)) {
      return res.status(400).json({ ok: false, error: "Reports can only be pinned within Minglanilla." });
    }

    const id = "disp-" + Date.now();
    const photoUrl = req.file ? "/uploads/" + req.file.filename : null;
    db.prepare(`
      INSERT INTO disposal_reports (id, reporter_id, report_type, place, responsible_name, details, when_seen, photo_url, lat, lng, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(id, req.user ? req.user.id : null, reportType, place, responsibleName, details, whenSeen || null, photoUrl, lat, lng, new Date().toISOString());

    if (req.user) addNotification(req.user.id, "Report received", "Thank you. The barangay office will review your report.");

    const staff = db.prepare("SELECT id FROM users WHERE role IN ('Staff','BarangayOfficial','PurokHead','Admin')").all();
    for (const s of staff) {
      addNotification(s.id, "New disposal report", reportType + " reported at " + place);
    }

    res.json({ ok: true, id, photoUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not save report." });
  }
});

app.get("/api/reports/disposal", authRequired, requireRoles("PurokHead", "BarangayOfficial", "Staff", "Collector"), (req, res) => {
  const rows = req.user.role === "Collector"
    ? db.prepare("SELECT * FROM disposal_reports WHERE reporter_id = ? ORDER BY created_at DESC").all(req.user.id)
    : db.prepare("SELECT * FROM disposal_reports ORDER BY created_at DESC").all();
  res.json({
    ok: true,
    reports: rows.map((r) => {
      const mapped = mapDisposalReport(r);
      const recur = findRecurringDisposal(r.lat, r.lng, r.place);
      return Object.assign(mapped, { recurring: recur.recurring, nearbyCount: recur.count });
    })
  });
});

app.post(
  "/api/reports/disposal/:id/review",
  authRequired,
  requireRoles("Staff", "BarangayOfficial"),
  (req, res) => {
    const row = db.prepare("SELECT * FROM disposal_reports WHERE id = ?").get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: "Report not found." });

    const status = String(req.body.status || "").trim();
    const allowed = ["open", "reviewing", "resolved", "referred"];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        ok: false,
        error: "Status must be open, reviewing, resolved, or referred."
      });
    }

    const reviewNote = String(req.body.reviewNote || "").trim();
    const resolution = String(req.body.resolution || "").trim();
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE disposal_reports
      SET status = ?, review_note = ?, resolution = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(status, reviewNote, resolution, req.user.id, now, row.id);

    if (row.reporter_id) {
      addNotification(
        row.reporter_id,
        "Disposal report update",
        "Your report at " + row.place + " is now: " + status + "."
      );
    }

    const updated = db.prepare("SELECT * FROM disposal_reports WHERE id = ?").get(row.id);
    res.json({ ok: true, report: mapDisposalReport(updated) });
  }
);

/* ---------- [ADJUST] Notifications ---------- */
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

/* ---------- [ADJUST] Pickup requests: create, pay, cancel, verify, assign, collect ---------- */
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
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ ok: false, error: "Please pin the collection location on the map." });
    if (!isInsideMinglanilla(lat, lng)) return res.status(400).json({ ok: false, error: "Pickup locations must be within Minglanilla." });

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
      const officials = db.prepare("SELECT id FROM users WHERE role IN ('BarangayOfficial','Admin')").all();
      for (const o of officials) addNotification(o.id, "Regular pickup to review", "Request #" + code + " needs barangay review.");
    } else {
      const staff = db.prepare("SELECT id FROM users WHERE role IN ('Staff','Admin')").all();
      for (const s of staff) addNotification(s.id, "Special pickup waiting", "Request #" + code + " needs payment/verification.");
    }

    res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(id)) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not create request." });
  }
});

function paymongoRequest(method, urlPath, payload) {
  const secret = process.env.PAYMONGO_SECRET_KEY || "";
  if (!secret) {
    const error = new Error("Add PAYMONGO_SECRET_KEY in server/.env. GCash and PayMongo checkout both open from that key.");
    error.status = 503;
    return Promise.reject(error);
  }
  const body = payload ? JSON.stringify(payload) : "";
  const auth = Buffer.from(secret + ":").toString("base64");
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: "api.paymongo.com",
      path: urlPath,
      method,
      headers: {
        Authorization: "Basic " + auth,
        Accept: "application/json",
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body)
      }
    }, (response) => {
      let raw = "";
      response.on("data", (chunk) => { raw += chunk; });
      response.on("end", () => {
        let data = {};
        try { data = raw ? JSON.parse(raw) : {}; } catch (_err) { data = {}; }
        if (response.statusCode >= 400) {
          const detail = data.errors && data.errors[0] && (data.errors[0].detail || data.errors[0].code);
          const error = new Error(detail || "PayMongo rejected the checkout.");
          error.status = 502;
          reject(error);
          return;
        }
        resolve(data);
      });
    });
    req.on("error", (err) => reject(err));
    if (body) req.write(body);
    req.end();
  });
}

function checkoutIsPaid(session) {
  const payments = session && session.data && session.data.attributes && session.data.attributes.payments;
  if (!Array.isArray(payments)) return false;
  return payments.some((payment) => payment.attributes && payment.attributes.status === "paid");
}

function publicOrigin(req) {
  const proto = req.get("x-forwarded-proto") || req.protocol || "http";
  return proto + "://" + req.get("host");
}

app.post("/api/requests/:id/pay", authRequired, requireRoles("Resident"), async (req, res) => {
  try {
    const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
    if (!row || row.requester_id !== req.user.id) return res.status(404).json({ ok: false, error: "Request not found." });
    if (row.type !== "special") return res.status(400).json({ ok: false, error: "Only special pickups need payment." });
    if (row.fee_paid) return res.json({ ok: true, paid: true, request: mapRequest(row), message: "Already paid." });

    const method = req.body.method === "cash" ? "cash" : (req.body.method === "gcash" ? "gcash" : "paymongo");
    if (method === "cash") {
      const now = new Date().toISOString();
      db.prepare("UPDATE pickup_requests SET fee_paid = 0, payment_method = 'cash', updated_at = ? WHERE id = ?").run(now, row.id);
      addNotification(req.user.id, "Cash on pickup selected", "₱" + row.fee_amount + " will be collected in cash for #" + row.code + " when the collector arrives.");
      const staff = db.prepare("SELECT id FROM users WHERE role IN ('Staff', 'Admin')").all();
      for (const s of staff) addNotification(s.id, "Special pickup (Cash on pickup)", "#" + row.code + " selected cash on pickup (unpaid) and is ready to verify.");
      return res.json({ ok: true, paid: false, cashPending: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
    }

    const gcash = method === "gcash";
    if (!process.env.PAYMONGO_SECRET_KEY) {
      db.prepare("UPDATE pickup_requests SET payment_method = ?, updated_at = ? WHERE id = ?")
        .run(method, new Date().toISOString(), row.id);
      return res.json({
        ok: true,
        external: true,
        checkoutUrl: gcash ? "https://www.gcash.com" : "https://paymongo.com",
        request: mapRequest(row)
      });
    }

    const page = req.body.page === "request-details.html" ? "request-details.html" : "schedule-pickup.html";
    const origin = publicOrigin(req);
    const back = origin + "/html-resident/" + page + "?request=" + encodeURIComponent(row.id);
    const amount = Math.round(Number(row.fee_amount || SPECIAL_FEE) * 100);
    const session = await paymongoRequest("POST", "/v1/checkout_sessions", {
      data: {
        attributes: {
          billing: {
            name: req.user.fullName || "WasteWise resident",
            email: req.user.email || undefined,
            phone: req.user.phone || undefined
          },
          line_items: [{
            currency: "PHP",
            amount: amount,
            name: "WasteWise special pickup #" + row.code,
            quantity: 1,
            description: "Special waste pickup in Minglanilla"
          }],
          payment_method_types: gcash ? ["gcash"] : ["card", "gcash", "paymaya", "grab_pay"],
          description: "WasteWise special pickup #" + row.code,
          reference_number: String(row.code).slice(0, 100),
          success_url: back + "&checkout=success",
          cancel_url: back + "&checkout=cancel",
          metadata: { request_id: row.id, method: gcash ? "gcash" : "paymongo" }
        }
      }
    });

    const checkoutUrl = session.data && session.data.attributes && session.data.attributes.checkout_url;
    const sessionId = session.data && session.data.id;
    if (!checkoutUrl || !sessionId) {
      return res.status(502).json({ ok: false, error: "PayMongo did not return a checkout page." });
    }

    db.prepare("UPDATE pickup_requests SET payment_session = ?, payment_method = ?, updated_at = ? WHERE id = ?")
      .run(sessionId, gcash ? "gcash" : "paymongo", new Date().toISOString(), row.id);

    res.json({
      ok: true,
      hosted: true,
      checkoutUrl,
      request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id))
    });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message || "Could not open checkout." });
  }
});

app.post("/api/requests/:id/confirm-payment", authRequired, requireRoles("Resident"), async (req, res) => {
  try {
    const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
    if (!row || row.requester_id !== req.user.id) return res.status(404).json({ ok: false, error: "Request not found." });
    if (row.fee_paid) return res.json({ ok: true, request: mapRequest(row) });
    if (!row.payment_session) return res.status(400).json({ ok: false, error: "No PayMongo or GCash checkout is attached to this request." });

    const session = await paymongoRequest("GET", "/v1/checkout_sessions/" + encodeURIComponent(row.payment_session));
    if (!checkoutIsPaid(session)) {
      return res.status(402).json({ ok: false, error: "Payment is not confirmed yet. Finish it in PayMongo or GCash, then come back." });
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE pickup_requests SET fee_paid = 1, updated_at = ? WHERE id = ?").run(now, row.id);
    const method = row.payment_method === "gcash" ? "GCash" : "PayMongo";
    addNotification(req.user.id, "Payment received", "₱" + row.fee_amount + " via " + method + " confirmed for #" + row.code + ".");
    const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
    for (const s of staff) addNotification(s.id, "Special pickup paid", "#" + row.code + " is ready to verify.");
    res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
  } catch (err) {
    res.status(err.status || 500).json({ ok: false, error: err.message || "Could not confirm payment." });
  }
});

app.post("/api/requests/:id/cancel", authRequired, (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Request not found." });
  if (req.user.role !== "Staff" && row.requester_id !== req.user.id) {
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
  const remark = String(req.body.remark || "").trim();
  if (decision === "rejected" && !remark) {
    return res.status(400).json({ ok: false, error: "Please record a reason when rejecting." });
  }
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE pickup_requests SET barangay_status = ?, staff_remark = CASE WHEN ? != '' THEN ? ELSE staff_remark END, updated_at = ? WHERE id = ?"
  ).run(decision, remark, remark, now, row.id);

  if (decision === "approved") {
    const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
    for (const s of staff) addNotification(s.id, "Ready for staff verify", "#" + row.code + " was approved by barangay.");
  }
  addNotification(
    row.requester_id,
    "Barangay review",
    "Request #" + row.code + " was " + decision + (remark ? ": " + remark : ".")
  );
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/verify", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.stage !== 0) return res.status(400).json({ ok: false, error: "Request is not waiting for verification." });

  const decision = String(req.body.decision || "approved").trim();
  const remark = String(req.body.remark || "").trim();
  const now = new Date().toISOString();

  if (decision === "rejected") {
    if (!remark) return res.status(400).json({ ok: false, error: "Record why the request was rejected." });
    db.prepare(
      "UPDATE pickup_requests SET staff_status = 'rejected', staff_remark = ?, cancelled = 1, updated_at = ? WHERE id = ?"
    ).run(remark, now, row.id);
    addNotification(row.requester_id, "Request rejected", "Request #" + row.code + " was rejected: " + remark);
    return res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
  }

  if (decision === "needs_info") {
    if (!remark) return res.status(400).json({ ok: false, error: "Tell the resident what to correct." });
    db.prepare(
      "UPDATE pickup_requests SET staff_status = 'needs_info', staff_remark = ?, updated_at = ? WHERE id = ?"
    ).run(remark, now, row.id);
    addNotification(row.requester_id, "More information needed", "Request #" + row.code + ": " + remark);
    return res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
  }

  if (row.type === "special" && !row.fee_paid && row.payment_method !== "cash") return res.status(400).json({ ok: false, error: "Special pickup is not paid yet." });
  if (row.type === "regular" && row.barangay_status !== "approved") {
    return res.status(400).json({ ok: false, error: "Barangay must approve first." });
  }

  db.prepare(
    "UPDATE pickup_requests SET stage = 1, staff_status = 'approved', staff_remark = ?, updated_at = ? WHERE id = ?"
  ).run(remark, now, row.id);
  addNotification(row.requester_id, "Request verified", "Request #" + row.code + " passed verification.");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/requests/:id/assign", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled || row.failed) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.stage !== 1 && row.stage !== 2) {
    return res.status(400).json({ ok: false, error: "Only verified or already-assigned jobs can be assigned." });
  }

  let collectorId = String(req.body.collectorId || "");
  let suggestion = null;
  if (req.body.auto || !collectorId) {
    suggestion = suggestCollector(row);
    if (!suggestion) return res.status(400).json({ ok: false, error: "No collectors available." });
    collectorId = suggestion.collector.id;
  }

  const collector = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'Collector'").get(collectorId);
  if (!collector) return res.status(400).json({ ok: false, error: "Pick a valid collector." });

  const now = new Date().toISOString();
  db.prepare("UPDATE pickup_requests SET collector_id = ?, stage = 2, updated_at = ? WHERE id = ?").run(
    collectorId,
    now,
    row.id
  );
  addNotification(row.requester_id, "Collector assigned", collector.full_name + " will collect request #" + row.code + ".");
  addNotification(collectorId, "New assignment", "You were assigned request #" + row.code + ".");
  res.json({
    ok: true,
    request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)),
    suggestion
  });
});

app.get("/api/requests/:id/suggest-collector", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Request not found." });
  const suggestion = suggestCollector(row);
  if (!suggestion) return res.status(400).json({ ok: false, error: "No collectors available." });
  res.json({ ok: true, suggestion });
});

app.post("/api/requests/:id/status", authRequired, requireRoles("Collector", "Staff"), upload.single("photo"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled) return res.status(404).json({ ok: false, error: "Request not found." });
  if (req.user.role === "Collector" && row.collector_id !== req.user.id) {
    return res.status(403).json({ ok: false, error: "Not your assignment." });
  }
  if (row.stage < 2) return res.status(400).json({ ok: false, error: "Request must be assigned first." });

  const action = String(req.body.action || "").trim();
  const stage = Number(req.body.stage);
  const now = new Date().toISOString();

  if (action === "failed" || stage === -1) {
    if (row.failed) return res.status(400).json({ ok: false, error: "Pickup is already marked failed." });
    const reason = String(req.body.reason || req.body.failedReason || "").trim();
    if (!reason) return res.status(400).json({ ok: false, error: "Record why the pickup failed." });
    db.prepare(
      "UPDATE pickup_requests SET failed = 1, failed_reason = ?, updated_at = ? WHERE id = ?"
    ).run(reason, now, row.id);
    addNotification(row.requester_id, "Failed pickup", "Request #" + row.code + " could not be collected: " + reason);
    const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
    for (const s of staff) {
      addNotification(s.id, "Failed pickup", "#" + row.code + " failed: " + reason);
    }
    return res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
  }

  if (row.failed) {
    return res.status(400).json({ ok: false, error: "Failed pickups cannot continue. Staff must reopen or reassign." });
  }

  if (![3, 4].includes(stage)) {
    return res.status(400).json({ ok: false, error: "Collectors can set On the way (3) or Collected (4)." });
  }

  const proofUrl = req.file ? "/uploads/" + req.file.filename : row.proof_url;
  if (stage === 4) {
    db.prepare(
      "UPDATE pickup_requests SET stage = 4, proof_url = ?, collected_at = ?, updated_at = ? WHERE id = ?"
    ).run(proofUrl || null, now, now, row.id);
  } else {
    db.prepare("UPDATE pickup_requests SET stage = 3, updated_at = ? WHERE id = ?").run(now, row.id);
  }

  const label = stage === 3 ? "On the way" : "Collected";
  addNotification(row.requester_id, "Status update", "Request #" + row.code + " is now: " + label + ".");
  const openLeft = db
    .prepare(
      "SELECT COUNT(*) AS c FROM pickup_requests WHERE collector_id = ? AND cancelled = 0 AND failed = 0 AND stage IN (2, 3)"
    )
    .get(row.collector_id || req.user.id);
  res.json({
    ok: true,
    request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)),
    shareLocation: stage === 3,
    stopSharing: stage === 4 && !(openLeft && openLeft.c)
  });
});

app.post("/api/requests/:id/collector-mark-paid", authRequired, requireRoles("Collector"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.cancelled || row.failed) return res.status(404).json({ ok: false, error: "Request not found." });
  if (row.collector_id !== req.user.id) return res.status(403).json({ ok: false, error: "Not assigned to you." });
  if (row.type !== "special") return res.status(400).json({ ok: false, error: "Only special pickups require payment." });
  if (row.fee_paid) return res.json({ ok: true, request: mapRequest(row), message: "Already paid." });

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE pickup_requests SET fee_paid = 1, payment_method = 'cash', updated_at = ? WHERE id = ?"
  ).run(now, row.id);

  addNotification(row.requester_id, "Cash payment received", "Collector received ₱" + row.fee_amount + " cash for #" + row.code + ".");
  const staffAndAdmin = db.prepare("SELECT id FROM users WHERE role IN ('Staff', 'Admin')").all();
  for (const s of staffAndAdmin) {
    addNotification(s.id, "Cash collected", "Collector " + req.user.full_name + " marked #" + row.code + " paid (₱" + row.fee_amount + " cash).");
  }

  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.get("/api/collectors", authRequired, requireRoles("Staff"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM users WHERE role = 'Collector' ORDER BY full_name").all();
  const openCounts = db
    .prepare(
      `SELECT collector_id AS id, COUNT(*) AS open_jobs
       FROM pickup_requests
       WHERE collector_id IS NOT NULL AND cancelled = 0 AND failed = 0 AND stage < 4
       GROUP BY collector_id`
    )
    .all();
  const countMap = {};
  for (const r of openCounts) countMap[r.id] = r.open_jobs;

  res.json({
    ok: true,
    collectors: rows.map((c) =>
      Object.assign(publicUser(c), {
        openJobs: countMap[c.id] || 0
      })
    )
  });
});

app.get("/api/collectors/:id", authRequired, (req, res) => {
  const row = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'Collector'").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Collector not found." });
  res.json({ ok: true, collector: publicUser(row) });
});

/* ================================================================
   [SECTION] Live collector tracking + SSE real-time stream + OSRM
   ================================================================ */
const LIVE_STALE_MS = 45 * 1000;
const trackingStreams = new Set();
const trackingSockets = new Set();

function fetchOsrmRoute(fromLat, fromLng, toLat, toLng) {
  const url =
    "https://router.project-osrm.org/route/v1/driving/" +
    fromLng +
    "," +
    fromLat +
    ";" +
    toLng +
    "," +
    toLat +
    "?overview=full&geometries=geojson";
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers: { "User-Agent": "WasteWise-Minglanilla/1.0" } }, (resp) => {
        let raw = "";
        resp.on("data", (chunk) => {
          raw += chunk;
        });
        resp.on("end", () => {
          try {
            const data = JSON.parse(raw);
            if (!data || data.code !== "Ok" || !data.routes || !data.routes[0]) {
              reject(new Error("OSRM route unavailable"));
              return;
            }
            const route = data.routes[0];
            resolve({
              distanceM: route.distance,
              durationS: route.duration,
              geometry: route.geometry
            });
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

const TRACKING_STATUS_LABELS = {
  active: "Active",
  inactive: "Inactive",
  connection_lost: "Connection Lost",
  permission_denied: "Location Permission Denied"
};

function resolveTrackingStatus(row, nowMs) {
  const raw = String(row.tracking_status || "").toLowerCase();
  if (raw === "permission_denied") return "permission_denied";
  const updatedMs = Date.parse(row.updated_at) || 0;
  if (Number(row.active) === 1) {
    return nowMs - updatedMs <= LIVE_STALE_MS ? "active" : "connection_lost";
  }
  if (raw === "connection_lost") return "connection_lost";
  return "inactive";
}

function normBrgy(val) {
  return String(val || "").toLowerCase().replace(/^brgy\.?\s*|^barangay\s*/i, "").replace(/,.*$/, "").trim();
}

function mapLiveCollector(row, jobs, nowMs) {
  const trackingStatus = resolveTrackingStatus(row, nowMs);
  const isOnline = trackingStatus === "active";
  const hasCoords = Number.isFinite(Number(row.lat)) && Number.isFinite(Number(row.lng)) && !(Number(row.lat) === 0 && Number(row.lng) === 0);
  const placeName = hasCoords ? (row.place_name || detectLocationName(row.lat, row.lng)) : (row.barangay || "Location unavailable");
  return {
    collectorId: row.collector_id,
    fullName: row.full_name,
    barangay: row.barangay || "",
    phone: row.phone || "",
    lat: hasCoords ? Number(row.lat) : null,
    lng: hasCoords ? Number(row.lng) : null,
    heading: row.heading == null ? null : Number(row.heading),
    accuracy: row.accuracy == null ? null : Number(row.accuracy),
    currentLocation: placeName,
    inMinglanilla: hasCoords ? isInsideMinglanilla(row.lat, row.lng) : false,
    isOnline,
    status: isOnline ? "online" : "offline",
    trackingStatus,
    trackingStatusLabel: TRACKING_STATUS_LABELS[trackingStatus] || "Inactive",
    assignedRequestId: row.assigned_request_id || (jobs && jobs[0] ? jobs[0].id : null),
    updatedAt: row.updated_at,
    jobs: (jobs || []).map((j) => ({
      id: j.id,
      code: j.code,
      stage: j.stage,
      lat: j.lat,
      lng: j.lng,
      pinLabel: j.pin_label || "",
      wasteType: j.waste_type || "",
      date: j.pickup_date || ""
    }))
  };
}

function buildLiveTrackingPayload(user) {
  const nowMs = Date.now();
  const rows = db
    .prepare(
      `SELECT cl.*, u.full_name, u.barangay, u.phone
       FROM collector_locations cl
       JOIN users u ON u.id = cl.collector_id
       WHERE u.role = 'Collector'
       ORDER BY cl.updated_at DESC`
    )
    .all();

  const jobStmt = db.prepare(
    `SELECT pr.id, pr.code, pr.stage, pr.lat, pr.lng, pr.pin_label, pr.waste_type, pr.pickup_date,
            pr.requester_id, pr.collector_id, ru.barangay AS requester_barangay
     FROM pickup_requests pr
     LEFT JOIN users ru ON ru.id = pr.requester_id
     WHERE pr.collector_id = ? AND pr.cancelled = 0 AND pr.failed = 0 AND pr.stage IN (2, 3)
     ORDER BY pr.pickup_date ASC`
  );

  const role = user ? user.role : null;
  const userId = user ? user.id : null;
  const userBrgy = normBrgy(user ? user.barangay : "");
  const collectors = [];

  const publicPins = db
    .prepare(
      `SELECT id, title, lat, lng, barangay, schedule_note
       FROM collection_pins
       WHERE is_public = 1 AND lat IS NOT NULL AND lng IS NOT NULL`
    )
    .all()
    .map((p) => ({
      id: p.id,
      title: p.title,
      lat: p.lat,
      lng: p.lng,
      barangay: p.barangay || "",
      scheduleNote: p.schedule_note || ""
    }));

  for (const row of rows) {
    const allJobs = jobStmt.all(row.collector_id);
    const colBrgy = normBrgy(row.barangay);
    const placeBrgy = normBrgy(row.place_name);

    if (role === "Collector") {
      if (row.collector_id === userId) collectors.push(mapLiveCollector(row, allJobs, nowMs));
      continue;
    }
    if (role === "Admin" || role === "Staff") {
      collectors.push(mapLiveCollector(row, allJobs, nowMs));
      continue;
    }
    if (role === "BarangayOfficial" || role === "PurokHead") {
      const relevantJobs = !userBrgy
        ? allJobs
        : allJobs.filter(
            (j) =>
              normBrgy(j.requester_barangay) === userBrgy ||
              String(j.pin_label || "").toLowerCase().includes(userBrgy)
          );
      const matchesArea = !userBrgy || colBrgy === userBrgy || placeBrgy === userBrgy || relevantJobs.length > 0;
      if (matchesArea) collectors.push(mapLiveCollector(row, relevantJobs, nowMs));
      continue;
    }
    if (role === "Resident") {
      const myJobs = allJobs.filter((j) => j.requester_id === userId);
      const status = resolveTrackingStatus(row, nowMs);
      const inMyBrgy = Boolean(userBrgy && (colBrgy === userBrgy || placeBrgy === userBrgy));
      if (myJobs.length > 0 || (status === "active" && inMyBrgy)) {
        collectors.push(mapLiveCollector(row, myJobs, nowMs));
      }
      continue;
    }
    /* Public unauthenticated home map: collector location & area only, no private resident addresses */
    collectors.push(mapLiveCollector(row, [], nowMs));
  }

  return {
    ok: true,
    collectors,
    pins: publicPins,
    staleSeconds: Math.round(LIVE_STALE_MS / 1000),
    serverTime: new Date(nowMs).toISOString()
  };
}

function broadcastTrackingUpdate() {
  for (const client of trackingStreams) {
    try {
      const payload = buildLiveTrackingPayload(client.user);
      client.res.write("event: tracking\ndata: " + JSON.stringify(payload) + "\n\n");
    } catch (_err) {
      trackingStreams.delete(client);
    }
  }
  for (const sock of trackingSockets) {
    try {
      if (sock.ws.readyState === 1) {
        const payload = buildLiveTrackingPayload(sock.user);
        sock.ws.send(JSON.stringify({ type: "tracking", payload }));
      } else {
        trackingSockets.delete(sock);
      }
    } catch (_err) {
      trackingSockets.delete(sock);
    }
  }
}

app.post("/api/tracking/location", authRequired, requireRoles("Collector"), (req, res) => {
  const active = req.body.active === false || req.body.active === 0 || req.body.active === "0" ? 0 : 1;
  const requestedStatus = String(req.body.status || "").toLowerCase();
  const allowedOffStatuses = ["inactive", "connection_lost", "permission_denied"];
  const offStatus = allowedOffStatuses.includes(requestedStatus) ? requestedStatus : "inactive";
  const hasCoords =
    req.body.lat !== undefined &&
    req.body.lat !== null &&
    req.body.lat !== "" &&
    req.body.lng !== undefined &&
    req.body.lng !== null &&
    req.body.lng !== "";

  const now = new Date().toISOString();
  const activeJob = db
    .prepare(
      `SELECT id FROM pickup_requests
       WHERE collector_id = ? AND cancelled = 0 AND failed = 0 AND stage IN (2, 3)
       ORDER BY stage DESC, pickup_date ASC LIMIT 1`
    )
    .get(req.user.id);
  const assignedRequestId = req.body.assignedRequestId ? String(req.body.assignedRequestId) : (activeJob ? activeJob.id : null);

  if (!hasCoords && active === 0) {
    const existing = db.prepare("SELECT collector_id FROM collector_locations WHERE collector_id = ?").get(req.user.id);
    if (existing) {
      db.prepare("UPDATE collector_locations SET active = 0, tracking_status = ?, assigned_request_id = ?, updated_at = ? WHERE collector_id = ?")
        .run(offStatus, assignedRequestId, now, req.user.id);
    } else {
      db.prepare(
        `INSERT INTO collector_locations (collector_id, lat, lng, active, tracking_status, assigned_request_id, place_name, updated_at)
         VALUES (?, 0, 0, 0, ?, ?, '', ?)`
      ).run(req.user.id, offStatus, assignedRequestId, now);
    }
    broadcastTrackingUpdate();
    return res.json({
      ok: true,
      updatedAt: now,
      active: false,
      trackingStatus: offStatus,
      trackingStatusLabel: TRACKING_STATUS_LABELS[offStatus] || "Inactive",
      assignedRequestId
    });
  }

  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  const heading = req.body.heading === undefined || req.body.heading === "" ? null : Number(req.body.heading);
  const accuracy = req.body.accuracy === undefined || req.body.accuracy === "" ? null : Number(req.body.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ ok: false, error: "Share a valid GPS location." });
  }
  if (!isInsideMinglanilla(lat, lng)) {
    return res.status(400).json({
      ok: false,
      code: "OUTSIDE_MINGLANILLA",
      error: "GPS location is outside the Municipality of Minglanilla, Cebu."
    });
  }

  const placeName = detectLocationName(lat, lng);
  const finalStatus = active ? "active" : offStatus;
  db.prepare(
    `INSERT INTO collector_locations (collector_id, lat, lng, heading, accuracy, active, place_name, tracking_status, assigned_request_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(collector_id) DO UPDATE SET
       lat = excluded.lat,
       lng = excluded.lng,
       heading = excluded.heading,
       accuracy = excluded.accuracy,
       active = excluded.active,
       place_name = excluded.place_name,
       tracking_status = excluded.tracking_status,
       assigned_request_id = excluded.assigned_request_id,
       updated_at = excluded.updated_at`
  ).run(
    req.user.id,
    lat,
    lng,
    Number.isFinite(heading) ? heading : null,
    Number.isFinite(accuracy) ? accuracy : null,
    active,
    placeName,
    finalStatus,
    assignedRequestId,
    now
  );

  broadcastTrackingUpdate();
  res.json({
    ok: true,
    updatedAt: now,
    active: Boolean(active),
    trackingStatus: finalStatus,
    trackingStatusLabel: TRACKING_STATUS_LABELS[finalStatus] || "Active",
    assignedRequestId,
    currentLocation: placeName,
    inMinglanilla: true
  });
});

app.get("/api/tracking/live", authOptional, (req, res) => {
  res.json(buildLiveTrackingPayload(req.user));
});

app.get("/api/tracking/stream", authOptional, (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const client = { res, user: req.user || null };
  trackingStreams.add(client);

  const initial = buildLiveTrackingPayload(client.user);
  res.write("event: tracking\ndata: " + JSON.stringify(initial) + "\n\n");

  const keepAlive = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch (_err) {
      clearInterval(keepAlive);
      trackingStreams.delete(client);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    trackingStreams.delete(client);
  });
});

app.get("/api/tracking/route", authOptional, async (req, res) => {
  let fromLat = Number(req.query.fromLat);
  let fromLng = Number(req.query.fromLng);
  let toLat = Number(req.query.toLat);
  let toLng = Number(req.query.toLng);
  const requestId = String(req.query.requestId || "").trim();
  const collectorId = String(req.query.collectorId || "").trim();

  if (requestId) {
    const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(requestId, requestId);
    if (!row || row.lat == null || row.lng == null) {
      return res.status(404).json({ ok: false, error: "Pinned stop not found." });
    }
    toLat = Number(row.lat);
    toLng = Number(row.lng);
    const locId = collectorId || row.collector_id;
    if (locId) {
      const loc = db.prepare("SELECT * FROM collector_locations WHERE collector_id = ? AND active = 1").get(locId);
      if (loc) {
        fromLat = Number(loc.lat);
        fromLng = Number(loc.lng);
      }
    }
  }

  if (![fromLat, fromLng, toLat, toLng].every(Number.isFinite)) {
    return res.status(400).json({ ok: false, error: "Need two map points to open a route." });
  }

  const crowKm = haversineKm(fromLat, fromLng, toLat, toLng);
  try {
    const route = await fetchOsrmRoute(fromLat, fromLng, toLat, toLng);
    return res.json({
      ok: true,
      source: "osrm",
      distanceM: route.distanceM,
      durationS: route.durationS,
      distanceKm: route.distanceM / 1000,
      durationMin: Math.round(route.durationS / 60),
      geometry: route.geometry,
      from: { lat: fromLat, lng: fromLng },
      to: { lat: toLat, lng: toLng },
      crowKm
    });
  } catch (_err) {
    return res.json({
      ok: true,
      source: "haversine",
      distanceM: crowKm == null ? null : crowKm * 1000,
      durationS: crowKm == null ? null : Math.round((crowKm / 25) * 3600),
      distanceKm: crowKm,
      durationMin: crowKm == null ? null : Math.round((crowKm / 25) * 60),
      geometry: {
        type: "LineString",
        coordinates: [
          [fromLng, fromLat],
          [toLng, toLat]
        ]
      },
      from: { lat: fromLat, lng: fromLng },
      to: { lat: toLat, lng: toLng },
      crowKm
    });
  }
});

app.get("/api/reports/scattered", authRequired, requireRoles("Staff", "BarangayOfficial"), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT s.*, u.full_name AS collector_name
       FROM scattered_reports s
       LEFT JOIN users u ON u.id = s.collector_id
       ORDER BY s.created_at DESC`
    )
    .all();
  res.json({
    ok: true,
    reports: rows.map((r) => ({
      id: r.id,
      place: r.place,
      details: r.details || "",
      photoUrl: r.photo_url,
      lat: r.lat,
      lng: r.lng,
      collectorId: r.collector_id,
      collectorName: r.collector_name || "",
      createdAt: r.created_at
    }))
  });
});

app.post("/api/reports/scattered", authRequired, requireRoles("Collector"), upload.single("photo"), (req, res) => {
  try {
    const place = String(req.body.place || "").trim();
    const details = String(req.body.details || "").trim();
    const lat = req.body.lat !== undefined && req.body.lat !== "" ? Number(req.body.lat) : null;
    const lng = req.body.lng !== undefined && req.body.lng !== "" ? Number(req.body.lng) : null;
    if ((lat !== null || lng !== null) && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
      return res.status(400).json({ ok: false, error: "Please select a valid map location." });
    }
    if (lat !== null && !isInsideMinglanilla(lat, lng)) {
      return res.status(400).json({ ok: false, error: "Reports can only be pinned within Minglanilla." });
    }
    if (!place) return res.status(400).json({ ok: false, error: "Place is required." });

    const id = "scat-" + Date.now();
    const now = new Date().toISOString();
    const photoUrl = req.file ? "/uploads/" + req.file.filename : null;
    db.prepare(`
      INSERT INTO scattered_reports (id, collector_id, place, details, photo_url, lat, lng, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.id, place, details, photoUrl, lat, lng, now);

    /* Mirror into disposal_reports so Staff, Barangay, Admin, and Collector all share one connected workflow */
    db.prepare(`
      INSERT INTO disposal_reports (id, reporter_id, report_type, place, responsible_name, details, when_seen, photo_url, lat, lng, status, created_at)
      VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, 'open', ?)
    `).run("rep-" + id, req.user.id, "Scattered waste (Collector)", place, details, now.slice(0, 10), photoUrl, lat, lng, now);

    const reviewers = db.prepare("SELECT id FROM users WHERE role IN ('Admin','Staff','BarangayOfficial')").all();
    for (const s of reviewers) addNotification(s.id, "Scattered waste report", place + " reported by " + req.user.fullName);

    res.json({ ok: true, id });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not save report." });
  }
});

app.get("/api/role-change", authRequired, requireRoles("Staff"), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT r.*, u.full_name, u.email, u.role AS current_role, u.barangay
       FROM role_change_requests r
       JOIN users u ON u.id = r.user_id
       ORDER BY r.created_at DESC`
    )
    .all();
  res.json({
    ok: true,
    requests: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      fullName: r.full_name,
      email: r.email || "",
      barangay: r.barangay || "",
      currentRole: r.current_role,
      wantedRole: r.wanted_role,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at
    }))
  });
});

app.post("/api/role-change/:id/review", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM role_change_requests WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Role request not found." });
  const decision = req.body.decision === "rejected" ? "rejected" : "approved";
  db.prepare("UPDATE role_change_requests SET status = ? WHERE id = ?").run(decision, row.id);
  if (decision === "approved") {
    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(row.wanted_role, row.user_id);
    addNotification(row.user_id, "Role change approved", "Your role is now " + row.wanted_role + ". Sign out and back in to open your new desk.");
  } else {
    addNotification(row.user_id, "Role change rejected", "Your request for " + row.wanted_role + " was not approved.");
  }
  res.json({ ok: true, id: row.id, status: decision });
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
  const staff = db.prepare("SELECT id FROM users WHERE role IN ('Staff','Admin')").all();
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
  if (!isInsideMinglanilla(lat, lng)) {
    return res.status(400).json({ ok: false, error: "Collection points must be within Minglanilla." });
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

/* ---------- [ADJUST] Schedules: staff collection days ---------- */
app.get("/api/schedules", authRequired, requireRoles("Staff", "BarangayOfficial", "PurokHead"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM collection_schedules ORDER BY active DESC, day_of_week, area").all();
  res.json({ ok: true, schedules: rows.map(mapSchedule), categories: WASTE_CATEGORIES });
});

app.post("/api/schedules", authRequired, requireRoles("Staff"), (req, res) => {
  const area = String(req.body.area || "").trim();
  const dayOfWeek = String(req.body.dayOfWeek || "").trim();
  const wasteCategory = String(req.body.wasteCategory || "").trim();
  const timeWindow = String(req.body.timeWindow || "").trim();
  const notes = String(req.body.notes || "").trim();

  if (!area || !dayOfWeek || !wasteCategory || !timeWindow) {
    return res.status(400).json({ ok: false, error: "Area, day, waste category, and time window are required." });
  }

  const id = "sched-" + Date.now();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO collection_schedules
      (id, area, day_of_week, waste_category, time_window, notes, active, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(id, area, dayOfWeek, wasteCategory, timeWindow, notes, req.user.id, now, now);

  const residents = db.prepare("SELECT id FROM users WHERE role = 'Resident'").all();
  for (const r of residents) {
    addNotification(r.id, "Schedule update", "New collection day for " + area + " on " + dayOfWeek + ".");
  }

  res.json({ ok: true, schedule: mapSchedule(db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(id)) });
});

app.put("/api/schedules/:id", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Schedule not found." });

  const area = String(req.body.area != null ? req.body.area : row.area).trim();
  const dayOfWeek = String(req.body.dayOfWeek != null ? req.body.dayOfWeek : row.day_of_week).trim();
  const wasteCategory = String(req.body.wasteCategory != null ? req.body.wasteCategory : row.waste_category).trim();
  const timeWindow = String(req.body.timeWindow != null ? req.body.timeWindow : row.time_window).trim();
  const notes = String(req.body.notes != null ? req.body.notes : row.notes || "").trim();
  const allowedRun = ["scheduled", "on_the_way", "collected"];
  const runStatus = allowedRun.indexOf(req.body.runStatus) !== -1 ? req.body.runStatus : (row.run_status || "scheduled");
  let active = row.active ? 1 : 0;
  if (req.body.active === false || req.body.active === 0) active = 0;
  else if (req.body.active === true || req.body.active === 1) active = 1;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE collection_schedules
    SET area = ?, day_of_week = ?, waste_category = ?, time_window = ?, notes = ?, active = ?, run_status = ?, updated_at = ?
    WHERE id = ?
  `).run(area, dayOfWeek, wasteCategory, timeWindow, notes, active, runStatus, now, row.id);

  if (runStatus === "on_the_way" && row.run_status !== "on_the_way") {
    const watchers = db.prepare("SELECT id FROM users WHERE role IN ('Resident','PurokHead','BarangayOfficial')").all();
    for (const w of watchers) {
      addNotification(w.id, "Collection truck on the way", area + " (" + wasteCategory + ") collection is now on the way.");
    }
  }

  res.json({ ok: true, schedule: mapSchedule(db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(row.id)) });
});

app.delete("/api/schedules/:id", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Schedule not found." });
  const now = new Date().toISOString();
  db.prepare("UPDATE collection_schedules SET active = 0, updated_at = ? WHERE id = ?").run(now, row.id);
  res.json({ ok: true, schedule: mapSchedule(db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(row.id)) });
});

/* ---------- [ADJUST] Dashboard counts and the operations map ---------- */
app.get("/api/dashboard/stats", authRequired, requireRoles("Staff", "BarangayOfficial", "PurokHead"), (_req, res) => {
  res.json({ ok: true, stats: buildDashboardStats() });
});

app.get("/api/ops/map", authRequired, requireRoles("Staff", "BarangayOfficial", "PurokHead", "Collector"), (req, res) => {
  let requestRows;
  if (req.user.role === "Collector") {
    requestRows = db
      .prepare(
        "SELECT * FROM pickup_requests WHERE collector_id = ? AND cancelled = 0 ORDER BY pickup_date DESC"
      )
      .all(req.user.id);
  } else {
    requestRows = db
      .prepare("SELECT * FROM pickup_requests WHERE cancelled = 0 AND lat IS NOT NULL AND lng IS NOT NULL ORDER BY created_at DESC")
      .all();
  }

  const reportRows = ["Staff", "BarangayOfficial", "PurokHead"].includes(req.user.role)
    ? db.prepare("SELECT * FROM disposal_reports WHERE lat IS NOT NULL AND lng IS NOT NULL ORDER BY created_at DESC").all()
    : [];

  const pins = db.prepare("SELECT * FROM collection_pins WHERE is_public = 1").all();

  res.json({
    ok: true,
    pickups: requestRows.map((r) => {
      const m = mapRequest(r);
      return {
        id: m.id,
        code: m.code,
        type: m.type,
        statusLabel: m.statusLabel,
        stage: m.stage,
        overdue: m.overdue,
        wasteType: m.wasteType,
        lat: m.lat,
        lng: m.lng,
        pinLabel: m.pinLabel,
        date: m.date
      };
    }),
    reports: reportRows.map((r) => {
      const m = mapDisposalReport(r);
      const recur = findRecurringDisposal(r.lat, r.lng, r.place);
      return Object.assign(m, { recurring: recur.recurring, nearbyCount: recur.count });
    }),
    collectionPoints: pins.map((p) => ({
      id: p.id,
      title: p.title,
      lat: p.lat,
      lng: p.lng,
      scheduleNote: p.schedule_note,
      barangay: p.barangay
    }))
  });
});

/* ================================================================
   [SECTION] Admin management — users, special pickups & payments, announcements
   ================================================================ */
app.get("/api/admin/overview", authRequired, requireRoles("Admin"), (_req, res) => {
  const userRows = db.prepare("SELECT role, COUNT(*) AS c FROM users GROUP BY role").all();
  const usersByRole = {};
  let totalUsers = 0;
  for (const r of userRows) {
    usersByRole[r.role] = r.c;
    totalUsers += r.c;
  }
  const specialRows = db.prepare("SELECT fee_amount, fee_paid, stage, cancelled, failed FROM pickup_requests WHERE type = 'special'").all();
  let specialTotal = specialRows.length;
  let specialPaid = 0;
  let specialUnpaid = 0;
  let revenuePhp = 0;
  for (const s of specialRows) {
    if (s.fee_paid) {
      specialPaid++;
      revenuePhp += Number(s.fee_amount || 0);
    } else if (!s.cancelled && !s.failed) {
      specialUnpaid++;
    }
  }
  const pendingRoles = db.prepare("SELECT COUNT(*) AS c FROM role_change_requests WHERE status = 'pending'").get().c;
  const openReports = db.prepare("SELECT COUNT(*) AS c FROM disposal_reports WHERE status != 'resolved'").get().c;
  const openRequests = db.prepare("SELECT COUNT(*) AS c FROM pickup_requests WHERE cancelled = 0 AND failed = 0 AND stage < 4").get().c;
  res.json({
    ok: true,
    overview: {
      totalUsers,
      usersByRole,
      specialTotal,
      specialPaid,
      specialUnpaid,
      revenuePhp,
      pendingRoles,
      openReports,
      openRequests
    }
  });
});

app.get("/api/admin/users", authRequired, requireRoles("Admin"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all();
  res.json({ ok: true, users: rows.map(publicUser) });
});

app.post("/api/admin/users", authRequired, requireRoles("Admin"), (req, res) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const phone = String(req.body.phone || "").trim();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "Resident").trim();
    const barangay = String(req.body.barangay || "Tungkop").trim();
    const address = String(req.body.address || "").trim();
    const allowedRoles = ["Resident", "PurokHead", "BarangayOfficial", "Staff", "Collector", "Admin"];

    if (!fullName) return res.status(400).json({ ok: false, error: "Full name is required." });
    if (!email && !phone) return res.status(400).json({ ok: false, error: "Provide an email or phone number." });
    if (!isValidPassword(password)) {
      return res.status(400).json({ ok: false, error: "Password needs 8+ characters with a letter and a number." });
    }
    if (!allowedRoles.includes(role)) return res.status(400).json({ ok: false, error: "Pick a valid role." });
    if (email && findUserByContact(email)) return res.status(409).json({ ok: false, error: "That email is already registered." });
    if (phone && findUserByContact(phone)) return res.status(409).json({ ok: false, error: "That phone is already registered." });

    const id = "user-" + Date.now();
    const now = new Date().toISOString();
    const hash = bcrypt.hashSync(password, 10);
    db.prepare(`
      INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, email_verified, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 1, ?)
    `).run(id, fullName, email || null, phone || null, hash, role, barangay, address, now);

    const created = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    addNotification(id, "Account created", "Your WasteWise " + role + " account is ready.");
    res.json({ ok: true, user: publicUser(created) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Could not create user." });
  }
});

app.put("/api/admin/users/:id/role", authRequired, requireRoles("Admin"), (req, res) => {
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "User not found." });
  const role = String(req.body.role || row.role).trim();
  const barangay = String(req.body.barangay != null ? req.body.barangay : row.barangay || "").trim();
  const allowedRoles = ["Resident", "PurokHead", "BarangayOfficial", "Staff", "Collector", "Admin"];
  if (!allowedRoles.includes(role)) return res.status(400).json({ ok: false, error: "Pick a valid role." });

  db.prepare("UPDATE users SET role = ?, barangay = ? WHERE id = ?").run(role, barangay || row.barangay, row.id);
  addNotification(row.id, "Account role updated", "Your WasteWise role is now " + role + (barangay ? " (" + barangay + ")" : "") + ".");
  res.json({ ok: true, user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(row.id)) });
});

app.get("/api/admin/special-pickups", authRequired, requireRoles("Admin"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM pickup_requests WHERE type = 'special' ORDER BY created_at DESC").all();
  res.json({ ok: true, requests: rows.map(mapRequest) });
});

app.post("/api/admin/special-pickups/:id/mark-paid", authRequired, requireRoles("Admin"), (req, res) => {
  const row = db.prepare("SELECT * FROM pickup_requests WHERE id = ? OR code = ?").get(req.params.id, req.params.id);
  if (!row || row.type !== "special") return res.status(404).json({ ok: false, error: "Special pickup not found." });
  if (row.cancelled) return res.status(400).json({ ok: false, error: "Cancelled pickups cannot be marked paid." });
  const method = String(req.body.method || row.payment_method || "Admin verified").trim();
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE pickup_requests SET fee_paid = 1, payment_method = ?, updated_at = ? WHERE id = ?"
  ).run(method, now, row.id);
  addNotification(row.requester_id, "Payment confirmed", "Payment for special pickup #" + row.code + " (₱" + row.fee_amount + ") was confirmed by Admin.");
  const staff = db.prepare("SELECT id FROM users WHERE role = 'Staff'").all();
  for (const s of staff) addNotification(s.id, "Special pickup paid", "#" + row.code + " payment confirmed — ready for verification.");
  res.json({ ok: true, request: mapRequest(db.prepare("SELECT * FROM pickup_requests WHERE id = ?").get(row.id)) });
});

app.post("/api/admin/announcements", authRequired, requireRoles("Admin"), (req, res) => {
  const title = String(req.body.title || "").trim();
  const body = String(req.body.body || "").trim();
  if (!title || !body) return res.status(400).json({ ok: false, error: "Title and message are required." });
  const now = new Date();
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const id = "ann-" + Date.now();
  db.prepare(
    "INSERT INTO announcements (id, title, body, day, month, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, title, body, now.getDate(), months[now.getMonth()], now.toISOString());
  const everyone = db.prepare("SELECT id FROM users WHERE id != ?").all(req.user.id);
  for (const u of everyone) addNotification(u.id, "Announcement: " + title, body);
  res.json({ ok: true, id });
});

app.delete("/api/admin/announcements/:id", authRequired, requireRoles("Admin"), (req, res) => {
  const row = db.prepare("SELECT id FROM announcements WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Announcement not found." });
  db.prepare("DELETE FROM announcements WHERE id = ?").run(row.id);
  res.json({ ok: true });
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "WASTEWISE API",
    time: new Date().toISOString(),
    features: [
      "schedules",
      "pickup-verification",
      "smart-assign",
      "ops-map",
      "dashboard-stats",
      "disposal-review",
      "failed-pickup",
      "overdue-flags",
      "collector-tracking",
      "osrm-route-arrows"
    ]
  });
});

/* Block secrets / database files from the static website root */
app.use((req, res, next) => {
  const p = String(req.path || "").replace(/\\/g, "/").toLowerCase();
  if (
    p.includes("/.env") ||
    p.endsWith(".env") ||
    p.includes("/node_modules/") ||
    p.includes("/server/data/") ||
    p.endsWith(".db") ||
    p.endsWith(".db-wal") ||
    p.endsWith(".db-shm") ||
    p.endsWith("package-lock.json")
  ) {
    return res.status(404).end();
  }
  next();
});

/* Serve website files so one command runs everything */
app.use(express.static(ROOT, {
  dotfiles: "deny",
  index: ["index.html"],
  etag: false,
  lastModified: false,
  cacheControl: false,
  setHeaders(res, filePath) {
    if (/\.(?:html|css|js|json|geojson)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
    }
  }
}));

app.use((err, _req, res, _next) => {
  const status = Number(err.status) || 400;
  res.status(status).json({ ok: false, error: err.message || "Something went wrong." });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws/tracking" });

wss.on("connection", (ws, req) => {
  let user = null;
  try {
    const parsedUrl = new URL(req.url, "http://localhost");
    const token = parsedUrl.searchParams.get("token") || "";
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      user = db.prepare("SELECT * FROM users WHERE id = ?").get(decoded.id) || null;
    }
  } catch (_err) {
    user = null;
  }

  const client = { ws, user };
  trackingSockets.add(client);

  try {
    ws.send(JSON.stringify({ type: "tracking", payload: buildLiveTrackingPayload(client.user) }));
  } catch (_err) {}

  ws.on("close", () => {
    trackingSockets.delete(client);
  });
  ws.on("error", () => {
    trackingSockets.delete(client);
  });
});

/* Detect stale active collector sessions and broadcast Connection Lost in real time */
setInterval(() => {
  const cutoff = new Date(Date.now() - LIVE_STALE_MS).toISOString();
  const changed = db
    .prepare(
      `UPDATE collector_locations
       SET tracking_status = 'connection_lost'
       WHERE active = 1 AND tracking_status = 'active' AND updated_at < ?`
    )
    .run(cutoff);
  if (changed && changed.changes > 0) {
    broadcastTrackingUpdate();
  }
}, 15000);

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  WASTEWISE is awake!");
  console.log("  Open this in your browser:  http://localhost:" + PORT);
  console.log("  WebSocket live tracking:    ws://localhost:" + PORT + "/ws/tracking");
  console.log("  Open from another gadget:   http://<this-PC-LAN-IP>:" + PORT);
  console.log("  API health check:           http://localhost:" + PORT + "/api/health");
  console.log("");
  console.log("  Demo logins (password for all: demo1234)");
  console.log("    Resident   demo@wastewise.com");
  console.log("    Purok Head purok@wastewise.com");
  console.log("    Barangay   barangay@wastewise.com");
  console.log("    Staff      staff@wastewise.com");
  console.log("    Admin      admin@wastewise.com");
  console.log("    Collector  collector@wastewise.com");
  console.log("");
});
