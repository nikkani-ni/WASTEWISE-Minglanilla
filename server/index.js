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
  mapRequest,
  mapSchedule,
  mapDisposalReport,
  WASTE_CATEGORIES,
  suggestCollector,
  buildDashboardStats,
  findRecurringDisposal,
  isRequestOverdue
} = require("./db");
const { sendOtpEmail, showDevCode, isMailConfigured } = require("./mail");
const { isInsideMinglanilla } = require("./location");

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

/* ---------- Auth ---------- */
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

app.get("/api/public/schedules", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM collection_schedules WHERE active = 1 ORDER BY day_of_week, area")
    .all();
  res.json({ ok: true, schedules: rows.map(mapSchedule), categories: WASTE_CATEGORIES });
});

app.get("/api/public/categories", (_req, res) => {
  res.json({ ok: true, categories: WASTE_CATEGORIES });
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
    if ((lat !== null || lng !== null) && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
      return res.status(400).json({ ok: false, error: "Please select a valid map location." });
    }
    if (lat !== null && !isInsideMinglanilla(lat, lng)) {
      return res.status(400).json({ ok: false, error: "Reports can only be pinned within Minglanilla." });
    }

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

  if (row.type === "special" && !row.fee_paid) return res.status(400).json({ ok: false, error: "Special pickup is not paid yet." });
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

/* ---------- Schedules (Staff manages official collection days) ---------- */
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
  let active = row.active ? 1 : 0;
  if (req.body.active === false || req.body.active === 0) active = 0;
  else if (req.body.active === true || req.body.active === 1) active = 1;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE collection_schedules
    SET area = ?, day_of_week = ?, waste_category = ?, time_window = ?, notes = ?, active = ?, updated_at = ?
    WHERE id = ?
  `).run(area, dayOfWeek, wasteCategory, timeWindow, notes, active, now, row.id);

  res.json({ ok: true, schedule: mapSchedule(db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(row.id)) });
});

app.delete("/api/schedules/:id", authRequired, requireRoles("Staff"), (req, res) => {
  const row = db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ ok: false, error: "Schedule not found." });
  const now = new Date().toISOString();
  db.prepare("UPDATE collection_schedules SET active = 0, updated_at = ? WHERE id = ?").run(now, row.id);
  res.json({ ok: true, schedule: mapSchedule(db.prepare("SELECT * FROM collection_schedules WHERE id = ?").get(row.id)) });
});

/* ---------- Dashboard & GIS ops map ---------- */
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
      "overdue-flags"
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
app.use(express.static(ROOT, { dotfiles: "deny", index: ["index.html"] }));

app.use((err, _req, res, _next) => {
  const status = Number(err.status) || 400;
  res.status(status).json({ ok: false, error: err.message || "Something went wrong." });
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
