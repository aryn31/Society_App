# SocietyHub

One system to run a residential society: apartment buildings, housing societies and
residential complexes. Many societies use one service, and each sees only its own data.

**Status:** in development. Milestone 1 of 6 is complete. Not ready for production.

## What works today

- Public landing page
- Sign-in, password reset and invitations by email link
- Six society roles (admin, treasurer, committee, resident, guard, staff) and a platform owner
- Platform owner: list and add societies, audit log
- Society: overview, members, invitations, audit log
- Separate data for each society, enforced in the application and the database

## Not built yet

| Milestone | Contents |
|---|---|
| 2. Society data | Plans, towers, flats, residents, spreadsheet import, self-registration |
| 3. Money | Maintenance bills, late fees, Razorpay, receipts, reports |
| 4. Trial | Complaints, notices, notifications, dashboards, subscription states |
| 5. Full product A | Repairs, staff and vendors, accounts |
| 6. Full product B | Gate and parking, bookings, events, polls, documents, listings, support |

The resident mobile app and the guard's gate screen are also not built.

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
code from `npm run owner-code`. To create a real owner instead:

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

### 13 December 2026

- Wrote the PRD from the user guide.
- Built the backend foundation: sign-in, invitations, roles, tenant separation, audit log.
- Built the web app for those features.
- Added sample data.
- Redesigned the web app using the photos in `docs/`.
- Added the public landing page. The signed-in home moved to `/home`.
- The landing page header now stays on screen while scrolling, as a compact floating pill.
