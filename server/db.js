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
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL AND email != '';
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL AND phone != '';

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

  CREATE TABLE IF NOT EXISTS disposal_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT,
    report_type TEXT NOT NULL,
    place TEXT NOT NULL,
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
    bio: row.bio || ""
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
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    requesterId: row.requester_id,
    wasteType: row.waste_type,
    bags: row.bags,
    date: row.pickup_date,
    time: row.time_slot,
    note: row.note || "",
    stage: row.stage,
    cancelled: Boolean(row.cancelled),
    lat: row.lat,
    lng: row.lng,
    pinLabel: row.pin_label || "",
    collectorId: row.collector_id,
    collector,
    feeAmount: row.fee_amount,
    feePaid: Boolean(row.fee_paid),
    barangayStatus: row.barangay_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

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
    INSERT INTO users (id, full_name, email, phone, password_hash, role, barangay, address, bio, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
}

seedIfEmpty();

module.exports = {
  db,
  uploadDir,
  publicUser,
  normalizeContact,
  findUserByContact,
  nextRequestCode,
  addNotification,
  mapRequest
};
