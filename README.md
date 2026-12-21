# SocietyHub

One system to run a residential society: apartment buildings, housing societies and
residential complexes. Many societies use one service, and each sees only its own data.

**Status:** in development. Milestone 3 of 6 is complete. Not ready for production.

## What works today

- Public landing page
- Sign-in, password reset and invitations by email link
- Six society roles (admin, treasurer, committee, resident, guard, staff) and a platform owner
- Platform owner: societies, plans and subscriptions, setup progress, mark a society active, audit log
- Society: overview, members, invitations, profile with rules and emergency contacts, audit log
- Towers and flats, added one by one or imported from a CSV or Excel file
- Owners, tenants, family and vehicles; move-in and move-out
- Residents: see their flat, add family and vehicles
- Self-registration with a join code and an emailed code, approved by the committee
- Billing: charges (per flat, by flat type, per sq ft, per vehicle) with tax, a monthly bill run with preview,
  due dates, a one-time late fee, reminders, bill cancel and adjustments
- Payments: cash, cheque (with bounce) and bank transfer recorded by the treasurer; online by Razorpay using
  each society's own keys; oldest bill paid first; advances carried forward; PDF receipts
- Collection report for a month (screen, CSV, PDF)
- Residents see their bills and pay online from "My flat"
- Clubhouse booking: residents request a date and time, the admin or committee approves, and approved slots cannot overlap
- Blacklist of residents, visitors, vendors and others, visible to guards, managed by the admin and committee
- Towers in their own menu entry; vehicles page; Directory lookup by name, phone, flat or vehicle number
- Property shows owner-occupied or rented (tenant) and can be filtered by it
- Members can be filtered by role (including guards) and searched
- Charges & settings has its own menu entry under Billing
- Two audit logs: Admin log (society admins) and Other activity log (everyone else)
- Platform owner can put societies into groups
- Separate data for each society, enforced in the application and the database

## Not built yet

| Milestone | Contents |
|---|---|
| 4. Trial | Complaints, notices, notifications, dashboards, subscription states |
| 5. Full product A | Repairs, staff and vendors, accounts |
| 6. Full product B | Gate and parking, bookings, events, polls, documents, listings, support |

Razorpay has only been tested against a stand-in gateway and real signature checks, not live Razorpay. Try it with
Razorpay test keys before relying on it (Billing, Charges & settings, Online payments).

The resident mobile app and the guard's gate screen are also not built.

Left over from milestone 2: society logo upload (needs file storage), blocking features
a plan does not include (there are no optional modules yet), and subscription payments,
renewals and status changes (milestone 4).

## Run it

Needs Node 22 or later and Docker.

First time only:

```sh
cd backend
npm install
npm run setup:env
npm run db:up
npm run migrate
npm run seed          # optional sample societies and users
cd ../frontend
npm install
```

Every time, in two terminals:

```sh
cd backend && npm run db:up && npm run dev     # API: http://localhost:3100/v1
```

```sh
cd frontend && npm run dev                     # Web: http://localhost:5173
```

API documentation is at http://localhost:3100/v1/docs. Invitation and reset links are
printed in the backend terminal, because no email provider is set up yet.

To stop: press Ctrl+C in both terminals, then run `npm run db:down` in `backend/`.
Data is kept.

### Signing in

`npm run seed` prints the sample accounts. The platform owner also needs a six-digit
code from `npm run owner-code`, or the fixed `DEV_OWNER_CODE` from `backend/.env`. To create a real owner instead:

```sh
npm run create-owner -- you@example.com "Your Name"
```

## Test

```sh
cd backend && npm run db:up && npm test
cd frontend && npm test
```

## Project layout

| Path | Contents |
|---|---|
| [backend](backend/README.md) | NestJS API, PostgreSQL migrations and tests |
| [frontend](frontend/README.md) | React web app |
| [docs](docs) | Source photos |
| [PRD.md](PRD.md) | Product requirements and open questions |
| SocietyHub_User_Guide.pdf | The original product guide |

## Before going live

- Add an email provider. Production start is blocked without one.
- Move the sign-in token from browser storage to a secure cookie.
- Add backups and a cleanup job for expired records.
- Do not use the sample accounts on any server others can reach.

## Changelog

### 21 December 2026

- Changed the signed-in app to an indigo theme with refreshed sidebar, stat cards and buttons.
- Renamed "Kaun hai" to Directory.
- Added Towers, Vehicles, Directory, Clubhouse, Blacklist and Charges & settings to the society menu, and Groups to Super Admin.
- Property: owner-occupied / rented shown and filterable. Members: role filter (guards) and search.
- Clubhouse booking with approval, blacklist, groups of societies, and the audit log split into Admin and Other activity logs.
- New migration `005_community.sql`; new tests in `backend/test/community.test.ts`. Run `npm run migrate`.
- Group access is managed by the platform owner only. Group managers cannot sign in as a group yet.

### 15 December 2026

- Completed milestone 3 (money): charges, monthly bills, payments, receipts, late fees, reminders,
  Razorpay checkout and webhook, collection report, Billing screens, and the resident's bills on "My flat".
- Late fees and a check for unfinished online payments run in the background while the API is running.
- Sample Heights now has sample charges, three months of bills and a few payments (`npm run seed`).
- Added a site icon.

### 13 December 2026

- Completed milestone 2: plans, society profile, towers and flats, spreadsheet import,
  residents and vehicles, resident invitations and self-registration.
- Wrote the PRD from the user guide.
- Built the backend foundation: sign-in, invitations, roles, tenant separation, audit log.
- Built the web app for those features.
- Added sample data.
- Redesigned the web app using the photos in `docs/`.
- Added the public landing page. The signed-in home moved to `/home`.
- The landing page header now stays on screen while scrolling, as a compact floating pill.
- Added an optional fixed sign-in code for the sample platform owner (development only).
- The Super Admin pages now use the same teal theme as the rest of the app.
