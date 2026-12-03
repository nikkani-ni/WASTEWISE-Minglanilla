# WasteWise — General System Rules

Rules for how WasteWise works in Minglanilla, Cebu (pilot: **Tungkop**). Use this as the source of truth for roles, pickup types, schedules, and status flow.

Aligned with Deliverable 1 (problem & actors) and the Team-WasteWise revision guide (combined schedule + request model).

## 1. Purpose

WasteWise is a community coordination platform for:

1. Official collection **schedule management**
2. **Pickup request** submission and verification
3. **Collector assignment** (manual or workload-based auto-suggest)
4. GIS **location** for pickups and improper-disposal reports
5. **Collection tracking** and performance monitoring

## 2. Roles

| Role | Who | Main job |
|---|---|---|
| **Guest** | Not logged in | View public schedules & pins; submit a public disposal report |
| **Resident** | Household user | Special pickups, own requests, profile, notifications |
| **PurokHead** | Purok leader | Create **regular** pickups with a pinned location |
| **BarangayOfficial** | Barangay desk | Approve or reject regular pickup locations (with remarks) |
| **Staff** | Waste office | Schedules, verify/reject requests, assign collectors, review reports, dashboard |
| **Collector** | Field crew | Update assigned jobs; failed pickup; report scattered waste |

### Role access rules

- After login, each staff-side role is sent to its own desk page (`purok`, `barangay`, `staff`, `collector`).
- Residents stay in the resident app.
- Role-change requests may be submitted by users; Staff are notified. Approval is a staff workflow (request is stored as `pending`).

## 3. Accounts & login

- Register with email and/or phone. Password is required.
- New resident accounts must **verify email** with a 6-digit Gmail code before login works.
- Demo accounts use password `demo1234` (see `README.md`).
- Sessions use a JWT (about 7 days). Logging out clears the client token.

## 4. Waste categories

| Category | Examples |
|---|---|
| Biodegradable | Food scraps, leaves, vegetable waste |
| Recyclable | Plastic bottles, cardboard, metal cans |
| Residual | Non-recyclable / contaminated packaging |
| Bulky waste | Furniture, mattresses, large items |
| Yard waste | Branches, grass clippings |
| Special waste | Batteries, e-waste, household hazardous (route carefully) |

Not every category rides the same truck or day — official schedules define what is collected when.

## 5. Official schedules

- Only **Staff** create / edit / deactivate schedules (`collection_schedules`).
- Residents and guests **view** active schedules (public board).
- Fields: service area (purok/zone), day of week, waste category, time window, notes.
- Residents cannot alter official collection dates.

## 6. Pickup types

### Special (resident)

- Created only by **Resident**.
- Fee: **₱150** (demo payment — marks `fee_paid`, does not charge a real card).
- `barangay_status` is `n/a` (barangay review not required).
- Staff may verify only after payment.

### Regular (purok / community)

- Created by **PurokHead** (or Staff).
- Must include a **map pin** (`lat` / `lng`).
- Starts with `barangay_status = pending`.
- Staff may verify only after barangay **approved**.

### Shared create rules

- Required: waste type, date, time slot, and map pin.
- New requests start at **stage 0** and are not cancelled.
- Request codes look like `WWW-0001`, `WWW-0002`, …

## 7. Pickup stages & status labels

| Stage | Workflow meaning |
|---:|---|
| 0 | Pending verification (or awaiting payment / barangay) |
| 1 | Approved / verified by Staff |
| 2 | Assigned to a collector |
| 3 | In progress (on the way) |
| 4 | Collected (with optional proof photo) |

Additional flags (from the revision guide):

| Flag / staff_status | Meaning |
|---|---|
| `needs_info` | Resident must correct/complete information |
| `rejected` | Staff rejected; reason required; request cancelled |
| `failed` | Collector could not complete; reason required |
| `overdue` | Pickup date passed and still not collected |
| `cancelled` | Cancelled under rules (stage 0 only for resident cancel) |

**Collected** is not the same as a separate “supervisor closed” step in this capstone build — stage 4 + optional proof is the closure for demo.

## 8. Workflow

```text
SPECIAL:  Resident create → Pay ₱150 → Staff verify → Staff assign → Collector 3 → Collector 4
REGULAR:  Purok create → Barangay approve → Staff verify → Staff assign → Collector 3 → Collector 4
```

### Gate rules

1. **Barangay review** (regular only): BarangayOfficial (or Staff) sets `approved` or `rejected` (reject needs a remark).
2. **Verify** (Staff only):
   - Decisions: `approved` | `needs_info` | `rejected` (remarks required for the last two).
   - Special: must be paid.
   - Regular: must be barangay-approved.
   - Stage must be `0`. Approve moves to stage `1`.
3. **Assign** (Staff only): pick a Collector, or **auto-assign** by lowest open workload (barangay preference). Stage must be ≥ `1`. Moves to stage `2`.
4. **Status** (Collector or Staff): stages `3` or `4`, or **failed pickup** with reason. Collector may update only **their** assignment.
5. **Cancel**: only while stage is `0` and not already cancelled. Residents may cancel only their own request.

## 9. Visibility

- **Resident**: own requests only.
- **Collector**: assigned jobs (+ field map of own pins).
- **PurokHead / BarangayOfficial / Staff**: broader queue views; Staff also see schedules, ops map, and dashboard stats from real DB records.

## 10. Reports

| Report | Who | Goes to |
|---|---|---|
| Improper disposal | Guest or logged-in user | Staff / Barangay / Purok notified |
| Scattered waste | Collector | Staff |

Staff / Barangay can set report status: `open` → `reviewing` → `referred` / `resolved` (with notes).  
Nearby / same-place open reports are flagged as **recurring** for human review (not automated enforcement).

Photos may be attached and stored under server uploads.

## 11. Notifications

Important transitions notify the requester and the next role (schedule published, barangay review, paid, verified, needs info, assigned, status update, failed, cancelled, disposal updates, etc.).

## 12. Dashboard & GIS

- Staff dashboard counts come from **live** `pickup_requests` / `disposal_reports` (not fake sample KPIs).
- Ops map shows pickup pins, overdue pickups, disposal reports, and public collection points.

## 13. Data & money notes

- Default barangay context for seeds/demo: **Tungkop, Minglanilla**.
- Database: SQLite at `server/data/wastewise.db`.
- Special pickup payment is a **capstone demo** only.
- System coordinates monitoring; it does **not** haul waste, run a landfill/MRF, or impose legal penalties.

## 14. UI desks (staff side)

| Role | Page |
|---|---|
| Staff | `html-staff/staff.html` |
| PurokHead | `html-staff/purok.html` |
| BarangayOfficial | `html-staff/barangay.html` |
| Collector | `html-staff/collector.html` |

Shared desk logic lives in `jsstaff/portal.js` and `css-staff/portal.css`.

---

When adding features, keep these role gates and stage order intact unless the product rules intentionally change.
