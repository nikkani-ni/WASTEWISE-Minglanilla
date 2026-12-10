/* ================================================================
   WASTEWISE DATABASE
   [FILE] Database. Search for [ADJUST]. Full map: ADJUST.txt
   Purpose: SQLite setup, table definitions, seed data, and data mapping
   ================================================================ */

/* ---------- 1. Imports and database file setup ---------- */
const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");

const dataDir = path.join(__dirname, "data");
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const dbPath = path.join(dataDir, "wastewise.db");
const db = new DatabaseSync(dbPath);

try {
  db.exec("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1");
} catch (_err) {
  /* column already exists on fresh installs */
}

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

/* [ADJUST] Tables. New columns on an existing database also need ensureColumn below. */
db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    barangay TEXT DEFAULT 'Tungkop',
    address TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL AND email != '';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL AND phone != '';

  CREATE TABLE IF NOT EXISTS pending_registrations (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT DEFAULT '',
    password_hash TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    otp_expires TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_pending_email ON pending_registrations(email);

  CREATE TABLE IF NOT EXISTS pickup_requests (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    requester_id TEXT,
    waste_type TEXT NOT NULL,
    bags INTEGER NOT NULL DEFAULT 1,
    pickup_date TEXT NOT NULL,
    time_slot TEXT NOT NULL,
    note TEXT DEFAULT '',
    stage INTEGER NOT NULL DEFAULT 0,
    cancelled INTEGER NOT NULL DEFAULT 0,
    lat REAL,
    lng REAL,
    pin_label TEXT DEFAULT '',
    collector_id TEXT,
    fee_amount REAL DEFAULT 0,
    fee_paid INTEGER NOT NULL DEFAULT 0,
    barangay_status TEXT DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (requester_id) REFERENCES users(id),
    FOREIGN KEY (collector_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    unread INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS collector_locations (
    collector_id TEXT PRIMARY KEY,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    heading REAL,
    accuracy REAL,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (collector_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS disposal_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT,
    report_type TEXT NOT NULL,
    place TEXT NOT NULL,
    responsible_name TEXT DEFAULT '',
    details TEXT DEFAULT '',
    when_seen TEXT,
    photo_url TEXT,
    lat REAL,
    lng REAL,
    status TEXT DEFAULT 'open',
    created_at TEXT NOT NULL,
    FOREIGN KEY (reporter_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS scattered_reports (
    id TEXT PRIMARY KEY,
    collector_id TEXT NOT NULL,
    place TEXT NOT NULL,
    details TEXT DEFAULT '',
    photo_url TEXT,
    lat REAL,
    lng REAL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (collector_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS collection_pins (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    barangay TEXT DEFAULT 'Tungkop',
    schedule_note TEXT DEFAULT '',
    is_public INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS collection_schedules (
    id TEXT PRIMARY KEY,
    area TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    waste_category TEXT NOT NULL,
    time_window TEXT NOT NULL,
    notes TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    day INTEGER,
    month TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS role_change_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    wanted_role TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

/* [ADJUST] Columns added after the first database file */
ensureColumn("pickup_requests", "staff_status", "staff_status TEXT DEFAULT 'pending'");
ensureColumn("pickup_requests", "staff_remark", "staff_remark TEXT DEFAULT ''");
ensureColumn("pickup_requests", "failed", "failed INTEGER NOT NULL DEFAULT 0");
ensureColumn("pickup_requests", "failed_reason", "failed_reason TEXT DEFAULT ''");
ensureColumn("pickup_requests", "proof_url", "proof_url TEXT");
ensureColumn("pickup_requests", "collected_at", "collected_at TEXT");
ensureColumn("disposal_reports", "review_note", "review_note TEXT DEFAULT ''");
ensureColumn("disposal_reports", "responsible_name", "responsible_name TEXT DEFAULT ''");
ensureColumn("disposal_reports", "reviewed_by", "reviewed_by TEXT");
ensureColumn("disposal_reports", "reviewed_at", "reviewed_at TEXT");
ensureColumn("disposal_reports", "resolution", "resolution TEXT DEFAULT ''");
ensureColumn("collection_schedules", "run_status", "run_status TEXT DEFAULT 'scheduled'");
ensureColumn("pickup_requests", "payment_session", "payment_session TEXT");
ensureColumn("pickup_requests", "payment_method", "payment_method TEXT");
ensureColumn("collector_locations", "place_name", "place_name TEXT DEFAULT ''");
ensureColumn("collector_locations", "tracking_status", "tracking_status TEXT NOT NULL DEFAULT 'inactive'");
ensureColumn("collector_locations", "assigned_request_id", "assigned_request_id TEXT");

/* [ADJUST] Waste types shown on forms */
const WASTE_CATEGORIES = [
  { id: "Biodegradable", examples: "Food scraps, leaves, vegetable waste" },
  { id: "Recyclable", examples: "Plastic bottles, cardboard, metal cans" },
  { id: "Residual", examples: "Non-recyclable or contaminated packaging" },
  { id: "Bulky waste", examples: "Old furniture, mattresses, large items" },
  { id: "Yard waste", examples: "Tree branches, grass clippings, garden waste" },
  { id: "Special waste", examples: "Batteries, e-waste, household hazardous waste" }
];

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* [SECTION] Overdue rule, status words, row shaping, collector suggestion, dashboard math */
function isRequestOverdue(row) {
  if (!row || row.cancelled || row.failed || row.stage >= 4) return false;
  const today = new Date().toISOString().slice(0, 10);
  return String(row.pickup_date || "") < today;
}

function statusLabel(row) {
  if (!row) return "";
  if (row.staff_status === "rejected") return "Rejected";
  if (row.cancelled) return "Cancelled";
  if (row.failed) return "Failed Pickup";
  if (row.staff_status === "needs_info") return "Needs More Information";
  if (row.stage >= 4) return "Collected";
  if (row.stage === 3) return "In Progress";
  if (row.stage === 2) return "Assigned";
  if (row.stage === 1) return "Approved";
  if (row.type === "regular" && row.barangay_status === "pending") return "Pending Barangay Review";
  if (row.type === "regular" && row.barangay_status === "rejected") return "Rejected by Barangay";
  if (row.type === "special" && !row.fee_paid) return "Awaiting Payment";
  return "Pending Verification";
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email || "",
    phone: row.phone || "",
    role: row.role,
    barangay: row.barangay || "",
    address: row.address || "",
    bio: row.bio || "",
    emailVerified: Boolean(row.email_verified)
  };
}

function normalizeContact(value) {
  const v = String(value || "").trim();
  if (!v) return { kind: "empty", value: "" };
  if (v.includes("@")) return { kind: "email", value: v.toLowerCase() };
  return { kind: "phone", value: v.replace(/\D/g, "") };
}

function findUserByContact(contact) {
  const n = normalizeContact(contact);
  if (n.kind === "email") {
    return db.prepare("SELECT * FROM users WHERE email = ?").get(n.value) || null;
  }
  if (n.kind === "phone") {
    return db.prepare("SELECT * FROM users WHERE phone = ?").get(n.value) || null;
  }
  return null;
}

function nextRequestCode() {
  const row = db.prepare("SELECT code FROM pickup_requests ORDER BY created_at DESC LIMIT 1").get();
  let num = 0;
  if (row && row.code) {
    const parsed = parseInt(String(row.code).split("-")[1], 10);
    if (!Number.isNaN(parsed)) num = parsed;
  }
  return "WWW-" + String(num + 1).padStart(4, "0");
}

function addNotification(userId, title, text) {
  if (!userId) return;
  db.prepare(
    "INSERT INTO notifications (user_id, title, text, unread, created_at) VALUES (?, ?, ?, 1, ?)"
  ).run(userId, title, text, new Date().toISOString());
}

function mapRequest(row) {
  if (!row) return null;
  let collector = null;
  if (row.collector_id) {
    collector = publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(row.collector_id));
  }
  let requester = null;
  if (row.requester_id) {
    requester = db.prepare("SELECT full_name, email, phone, barangay, role FROM users WHERE id = ?").get(row.requester_id);
  }
  const overdue = isRequestOverdue(row);
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    requesterId: row.requester_id,
    requesterName: requester ? requester.full_name : "",
    requesterEmail: requester ? (requester.email || "") : "",
    requesterPhone: requester ? (requester.phone || "") : "",
    requesterBarangay: requester ? (requester.barangay || "") : "",
    requesterRole: requester ? (requester.role || "") : "",
    wasteType: row.waste_type,
    bags: row.bags,
    date: row.pickup_date,
    time: row.time_slot,
    note: row.note || "",
    stage: row.stage,
    cancelled: Boolean(row.cancelled),
    failed: Boolean(row.failed),
    failedReason: row.failed_reason || "",
    staffStatus: row.staff_status || "pending",
    staffRemark: row.staff_remark || "",
    statusLabel: statusLabel(row),
    overdue,
    lat: row.lat,
    lng: row.lng,
    pinLabel: row.pin_label || "",
    collectorId: row.collector_id,
    collector,
    feeAmount: row.fee_amount,
    feePaid: Boolean(row.fee_paid),
    paymentMethod: row.payment_method || "",
    paymentSession: row.payment_session || "",
    barangayStatus: row.barangay_status,
    proofUrl: row.proof_url || null,
    collectedAt: row.collected_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapSchedule(row) {
  if (!row) return null;
  return {
    id: row.id,
    area: row.area,
    dayOfWeek: row.day_of_week,
    wasteCategory: row.waste_category,
    timeWindow: row.time_window,
    notes: row.notes || "",
    runStatus: row.run_status === "on_the_way" || row.run_status === "collected" ? row.run_status : "scheduled",
    active: Boolean(row.active),
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapDisposalReport(row) {
  if (!row) return null;
  return {
    id: row.id,
    reportType: row.report_type,
    place: row.place,
    responsibleName: row.responsible_name || "",
    details: row.details,
    whenSeen: row.when_seen,
    photoUrl: row.photo_url,
    lat: row.lat,
    lng: row.lng,
    status: row.status,
    reviewNote: row.review_note || "",
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    resolution: row.resolution || "",
    createdAt: row.created_at
  };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((n) => n == null || Number.isNaN(Number(n)))) return null;
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function suggestCollector(requestRow) {
  const collectors = db.prepare("SELECT * FROM users WHERE role = 'Collector' ORDER BY full_name").all();
  if (!collectors.length) return null;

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

  let best = null;
  for (const c of collectors) {
    const openJobs = countMap[c.id] || 0;
    const sameBarangay =
      requestRow && c.barangay && requestRow.requester_id
        ? (() => {
            const requester = db.prepare("SELECT barangay FROM users WHERE id = ?").get(requestRow.requester_id);
            return requester && requester.barangay && requester.barangay === c.barangay;
          })()
        : c.barangay === "Tungkop";
    const score = openJobs * 10 + (sameBarangay ? 0 : 5);
    const candidate = {
      collector: publicUser(c),
      openJobs,
      sameBarangay: Boolean(sameBarangay),
      score
    };
    if (!best || candidate.score < best.score) best = candidate;
  }
  return best;
}

function buildDashboardStats() {
  const rows = db.prepare("SELECT * FROM pickup_requests").all();
  const reports = db.prepare("SELECT * FROM disposal_reports").all();
  const stats = {
    total: rows.length,
    pending: 0,
    approved: 0,
    assigned: 0,
    inProgress: 0,
    collected: 0,
    cancelled: 0,
    overdue: 0,
    failed: 0,
    special: 0,
    regular: 0,
    disposalOpen: 0,
    disposalReviewing: 0,
    disposalResolved: 0,
    byCollector: {},
    byWasteType: {}
  };

  for (const r of rows) {
    if (r.type === "special") stats.special++;
    else stats.regular++;
    if (r.cancelled) {
      stats.cancelled++;
      continue;
    }
    if (r.failed) {
      stats.failed++;
      continue;
    }
    if (isRequestOverdue(r)) stats.overdue++;
    if (r.stage >= 4) stats.collected++;
    else if (r.stage === 3) stats.inProgress++;
    else if (r.stage === 2) stats.assigned++;
    else if (r.stage === 1) stats.approved++;
    else stats.pending++;

    if (r.collector_id) {
      const name =
        (db.prepare("SELECT full_name FROM users WHERE id = ?").get(r.collector_id) || {}).full_name ||
        r.collector_id;
      if (!stats.byCollector[name]) stats.byCollector[name] = { open: 0, done: 0 };
      if (r.stage >= 4) stats.byCollector[name].done++;
      else if (!r.cancelled && !r.failed) stats.byCollector[name].open++;
    }
    const wt = r.waste_type || "Other";
    stats.byWasteType[wt] = (stats.byWasteType[wt] || 0) + 1;
  }

  for (const rep of reports) {
    if (rep.status === "resolved" || rep.status === "closed") stats.disposalResolved++;
    else if (rep.status === "reviewing" || rep.status === "referred") stats.disposalReviewing++;
    else stats.disposalOpen++;
  }

  return stats;
}

function findRecurringDisposal(lat, lng, place) {
  if (lat == null || lng == null) {
    const nearby = db
      .prepare(
        `SELECT COUNT(*) AS c FROM disposal_reports
         WHERE lower(place) = lower(?) AND status != 'resolved'`
      )
      .get(place || "");
    return { recurring: (nearby.c || 0) >= 2, count: nearby.c || 0, radiusKm: null };
  }
  const rows = db.prepare("SELECT lat, lng, place, status FROM disposal_reports WHERE lat IS NOT NULL AND lng IS NOT NULL").all();
  let count = 0;
  for (const r of rows) {
    if (r.status === "resolved") continue;
    const d = haversineKm(lat, lng, r.lat, r.lng);
    if (d != null && d <= 0.15) count++;
  }
  return { recurring: count >= 2, count, radiusKm: 0.15 };
}

/* ---------- [ADJUST] 2. Seed data: demo accounts (password demo1234) and starter pins ---------- */
function seedIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  if (count > 0) return;

  const now = new Date().toISOString();
  const hash = bcrypt.hashSync("demo1234", 10);

  const users = [
    ["user-demo", "Yer Sanara", "demo@wastewise.com", "09676776767", "Resident", "Tungkop", "Purok 4, Tungkop, Minglanilla, Cebu", ""],
    ["user-purok", "Ana Purok Head", "purok@wastewise.com", "09171110001", "PurokHead", "Tungkop", "Tungkop, Minglanilla", "Purok leader"],
    ["user-barangay", "Ben Official", "barangay@wastewise.com", "09171110002", "BarangayOfficial", "Tungkop", "Barangay Hall", "Barangay staff"],
    ["user-staff", "Cora Staff", "staff@wastewise.com", "09171110003", "Staff", "Municipal", "Waste office", "WM administrator"],
    ["user-collector", "Mang Rudy", "collector@wastewise.com", "09171110004", "Collector", "Tungkop", "Collection crew", "Friendly waste collector for Tungkop"]
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, email_verified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  for (const u of users) {
    insertUser.run(u[0], u[1], u[2], u[3], hash, u[4], u[5], u[6], u[7], now);
  }

  db.prepare(`
    INSERT INTO collection_pins (id, title, description, lat, lng, barangay, schedule_note, is_public, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `).run(
    "pin-tungkop",
    "Barangay Clean Collection Point · Tungkop",
    "Bring sealed bags during your scheduled slot.",
    10.2320459,
    123.7868002,
    "Tungkop",
    "Mon / Wed / Fri · 8:00 AM – 12:00 NN",
    "user-staff",
    now
  );

  db.prepare(`
    INSERT INTO announcements (id, title, body, day, month, created_at)
    VALUES
      ('a1', 'Collection schedule for October', 'The barangay released the new schedule. Check your Purok day.', 10, 'Oct', ?),
      ('a2', 'Keep our community clean', 'Please sort waste before pickup: wet, dry and recyclable.', 2, 'Oct', ?),
      ('a3', 'No collection on November 1', 'Pickups resume on November 2 because of the holiday.', 1, 'Oct', ?)
  `).run(now, now, now);

  const reqId = "req-demo-1";
  db.prepare(`
    INSERT INTO pickup_requests
      (id, code, type, requester_id, waste_type, bags, pickup_date, time_slot, note, stage, cancelled, lat, lng, pin_label, collector_id, fee_amount, fee_paid, barangay_status, created_at, updated_at)
    VALUES (?, 'WWW-0003', 'special', 'user-demo', 'Household waste', 4, '2026-10-14', '8:00 AM – 10:00 AM', '', 2, 0, 10.2321, 123.7868, 'Near the gate', 'user-collector', 150, 1, 'approved', ?, ?)
  `).run(reqId, now, now);

  addNotification("user-demo", "Welcome to Waste Wise", "You can schedule pickups and track them here.");
  addNotification("user-demo", "Collector assigned", "Mang Rudy will collect request #WWW-0003.");

  const scheduleInsert = db.prepare(`
    INSERT INTO collection_schedules
      (id, area, day_of_week, waste_category, time_window, notes, active, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 'user-staff', ?, ?)
  `);
  const scheduleSeed = [
    ["sched-3", "Purok 5–6, Tungkop", "Friday", "Residual", "8:00 AM – 12:00 NN", "Residual only — no bulky items on this day."]
  ];
  for (const s of scheduleSeed) {
    scheduleInsert.run(s[0], s[1], s[2], s[3], s[4], s[5], now, now);
  }
}

function seedSchedulesIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) AS c FROM collection_schedules").get().c;
  if (count > 0) return;
  const now = new Date().toISOString();
  const scheduleInsert = db.prepare(`
    INSERT INTO collection_schedules
      (id, area, day_of_week, waste_category, time_window, notes, active, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, 'user-staff', ?, ?)
  `);
  const scheduleSeed = [
    ["sched-3", "Purok 5–6, Tungkop", "Friday", "Residual", "8:00 AM – 12:00 NN", "Residual only — no bulky items on this day."]
  ];
  for (const s of scheduleSeed) {
    scheduleInsert.run(s[0], s[1], s[2], s[3], s[4], s[5], now, now);
  }
}

function seedAdminIfMissing() {
  const existing = db.prepare("SELECT id FROM users WHERE role = 'Admin' OR email = 'admin@wastewise.com'").get();
  if (existing) return;
  const now = new Date().toISOString();
  const hash = bcrypt.hashSync("demo1234", 10);
  db.prepare(`
    INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, email_verified, created_at)
    VALUES (?, ?, ?, ?, ?, 'Admin', ?, ?, ?, 1, ?)
  `).run(
    "user-admin",
    "System Admin",
    "admin@wastewise.com",
    "09171110000",
    hash,
    "Municipal",
    "Municipal Hall, Minglanilla",
    "System administrator",
    now
  );
}

seedIfEmpty();
seedSchedulesIfEmpty();
seedAdminIfMissing();

module.exports = {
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
  DAY_NAMES,
  isRequestOverdue,
  statusLabel,
  suggestCollector,
  buildDashboardStats,
  findRecurringDisposal,
  haversineKm
};
