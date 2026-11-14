# WASTEWISE

A web app that helps Minglanilla, Cebu schedule and track waste pickups.

Think of it like this:

- The **website pages** are the toy houses people walk into.
- The **API server** is the brain that remembers everything.
- The **database** is the toy box that keeps the toys safe.

## How to run (easy)

1. Open a terminal in the `server` folder.
2. Run:

```bash
npm install
npm start
```

3. Open your browser to: [http://localhost:3000](http://localhost:3000)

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
- Map pins with OpenStreetMap + Leaflet (tap to drop a pin)
- Special pickup demo payment (₱150)
- Multi-role workflow: Purok → Barangay → Staff → Collector
- SQLite database file in `server/data/wastewise.db`

## Note about money

The “Pay” button is a **demo payment** for the capstone. It marks the request as paid in the database. It does not charge a real bank card yet.
