# SocietyHub API

Backend for SocietyHub. Requirements are in [PRD.md](../PRD.md).

## Run it

Needs Node 22 or later and Docker.

```sh
npm install
npm run setup:env     # creates .env with random secrets
npm run db:up         # PostgreSQL on port 5440
npm run migrate
npm run create-owner -- you@example.com "Your Name"
npm run dev           # http://localhost:3100/v1  (API docs at /v1/docs)
```

`create-owner` prints a password and an authenticator key once. Emails (invites,
password resets) are printed to the server log in development.

## Sample data

```sh
npm run seed         # two societies with users in every role (local database only)
npm run owner-code   # current sign-in code for owner@societyhub.test
```

Every sample account uses the password `123456`.

To use a fixed code instead, set `DEV_OWNER_CODE=123456` in `.env` and restart. It
works only for `owner@societyhub.test` with `NODE_ENV=development`.

## Test

```sh
npm run db:up
npm test              # recreates the societyhub_test database each run
```

## Layout

| Folder | Owns |
|---|---|
| `src/auth` | users, sessions, password reset, rate limits |
| `src/access` | memberships, invitations, role permissions |
| `src/societies` | societies, platform and society endpoints |
| `src/audit` | append-only audit log |
| `src/plans` | plans and subscriptions |
| `src/property` | towers, flats, residents, vehicles, spreadsheet import |
| `src/joining` | self-registration and join requests |
| `src/billing` | charges, bills, payments, receipts, Razorpay, reports, background jobs |
| `src/mail` | outgoing email |
| `src/database` | connection, scoping, migrations |

## Rules for new code

- Import another module only through its `index.ts` (a test enforces this).
- Reach the database only through `DatabaseService.run(scope, ...)`.
- A new society-owned table needs `society_id`, row-level security policies and
  explicit grants in its migration. Foreign keys between society tables must include
  `society_id`, because key checks ignore row-level security.
- A new society route needs `SocietyGuard` and `@RequirePermission`.

## Money rules

- Amounts are whole paise. An issued bill is never edited: fix it with a new line or cancel it.
- Paid, partly paid and overdue are worked out when read, from the payments, never stored.
- Payments settle the oldest bill first (`LedgerService.settle`); a bounced or failed payment simply stops counting.
- Online payments become "received" in one place, safe to repeat: the browser report, the Razorpay webhook
  (`POST /v1/webhooks/razorpay/:societyId`, signed with the society's webhook secret) and a 15-minute catch-up job.
- Each society's Razorpay keys are encrypted and never returned or logged.
- Late fees (hourly) and the catch-up job start from `main.ts` only, one copy at a time (database advisory lock).

## Before production

- Add an email provider. Production start is deliberately blocked without one.
- Set Express `trust proxy` to match the load balancer, or IP rate limits will
  see every request as coming from the proxy.
- Add backups, a cleanup job for expired rows, and response types in the OpenAPI file.
