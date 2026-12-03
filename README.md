# WASTEWISE

A web app that helps Minglanilla, Cebu schedule and track waste pickups.

Think of it like this:

- The **website pages** are the toy houses people walk into.
- The **API server** is the brain that remembers everything.
- The **database** is the toy box that keeps the toys safe.

## How to run (easy)

1. Open a terminal in the `server` folder.
2. Copy `.env.example` to `.env` and fill Gmail settings (see below).
3. Run:

```bash
npm install
npm start
```

4. Open your browser to: [http://localhost:3000](http://localhost:3000)

## Email verification (Gmail code)

New residents must enter a **6-digit code from Gmail** before the account is activated.

1. Turn on **2-Step Verification** in Google Account.
2. Create an **App Password** (Mail).
3. In `server/.env`:

```env
GMAIL_USER=yourname@gmail.com
GMAIL_APP_PASSWORD=your_16_char_app_password
MAIL_DEV_SHOW_CODE=false
```

4. Restart `npm start`.

If Gmail is not configured yet, set `MAIL_DEV_SHOW_CODE=true` so the verify page can still show a test code while you set up App Password.

## Demo logins

Password for **all** of these is: `demo1234`

| Who | Email |
|---|---|
| Resident | `demo@wastewise.com` |
| Purok Head | `purok@wastewise.com` |
| Barangay Official | `barangay@wastewise.com` |
| Staff | `staff@wastewise.com` |
| Collector | `collector@wastewise.com` |

You can also register a new resident with an **email or phone number**.

## Cool places to click

- Guest board (no login): `/html-guest/schedules.html`
- Guest report: `/html-guest/report.html`
- Resident dashboard: after resident login
- Staff desks: after staff / barangay / purok / collector login

## What is included

- Real API (register / login / requests / reports / notifications)
- Official **collection schedule** management (Staff) + public guest board
- Map pins + **operations GIS map** (pickups, overdue, disposal reports)
- Special pickup demo payment (₱150)
- Multi-role workflow: Purok → Barangay → Staff → Collector
- Staff verify with approve / need-info / reject + remarks
- Smart **auto-assign** collector by open workload
- Failed pickup, overdue flags, disposal report review, live dashboard stats
- SQLite database file in `server/data/wastewise.db`
- System rules: see `SYSTEM_RULES.md` (Deliverable 1 + Team-WasteWise revise)

## Note about money

The “Pay” button is a **demo payment** for the capstone. It marks the request as paid in the database. It does not charge a real bank card yet.
