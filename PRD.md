# SocietyHub: Backend Product Requirements Document

| | |
|---|---|
| Status | Draft v0.1 |
| Date | 13 December 2026 |
| Source | SocietyHub User Guide, 8 December 2026 |
| Scope | Backend only: data, business rules, APIs, integrations, background jobs |

Items marked **(Proposed)** are not in the source guide. They are suggested defaults and need confirmation. Section 13 lists the open questions.

---

## 1. Summary

SocietyHub is a multi-tenant subscription service for running apartment buildings and housing societies. It replaces paper registers, spreadsheets and chat groups with one system for bills, complaints, repairs, visitors and notices. Each society sees only its own data. The platform owner sells the service to societies as a subscription.

## 2. Goals and non-goals

### Goals
- One API that can serve the Super Admin website, Society website, resident mobile app and gate screen.
- Strict data separation between societies.
- Correct and traceable money handling: bills, payments, late fees, receipts.
- A visible status and history for every complaint, job and visitor entry.

### Non-goals for this phase
- All user interfaces: both websites, the resident mobile app and the gate screen.
- Holding or routing societies' money. Payments settle to each society's own bank account.
- Storing card numbers or UPI PINs.

### Success measures (Proposed)
| Measure | Target |
|---|---|
| Cross-society data access in automated tests | 0 |
| Captured online payments reconciled to a bill without manual work | 99.5% or more |
| Duplicate bills or duplicate payment records | 0 |
| API response time, 95th percentile (excluding file upload and reports) | Under 500 ms |
| Monthly uptime | 99.5% |

## 3. Users and permissions

| Role | Scope | Main abilities |
|---|---|---|
| Platform owner (Super Admin) | All societies | Societies, plans, subscriptions, revenue, support, platform announcements |
| Society admin (chairman, secretary, manager) | One society | Full society management, roles |
| Treasurer | One society | Billing, payments, expenses, financial reports |
| Committee member **(Proposed)** | One society | Read dashboards and reports, approve listings and join requests |
| Resident: owner | Own flat(s) | Bills, payments, complaints, visitors, bookings, polls, listings |
| Resident: tenant, family | Own flat | As owner, limited by rules in section 13 |
| Security guard | One society's gate | Visitors and deliveries only |
| Staff / technician | Assigned jobs | View and update assigned complaints and jobs |
| Vendor **(Proposed: record only, no login)** | n/a | Referenced by jobs, contracts and payments |

Rules:
- One person can hold several memberships, such as two flats or two societies.
- Every permission is checked on the server, per society and per role.
- Guards see only the flat number and the resident name needed to get approval, never bills or documents.
- **(Proposed)** Platform owner access to a society's internal records is limited to support cases and is audit-logged.

## 4. Release phases

Follows the guide. The guide estimates a trial with 2–3 societies at about 5 months and the full product at about 9 months, with about five full-time people plus part-time design and server support. Those figures include frontend work.

| Phase | Backend modules |
|---|---|
| **T: Trial** | Auth, societies, flats, residents, plans and subscriptions (basic), billing, online and offline payments, complaints, notices, notifications, audit log |
| **F: Full product** | Repairs and upkeep, staff and vendors, accounts and reports, gate and parking, facility booking, events, polls, emergency alerts, documents, property listings, support requests |

The guide's trial includes the mobile app. With the frontend deferred, the backend can be finished and tested, but societies cannot trial it until clients exist.

## 5. Functional requirements

### 5.1 Authentication and access (T)
| ID | Requirement |
|---|---|
| AU-1 | Invite users by email. The invite link sets a password, is single-use and expires **(Proposed: 7 days)**. |
| AU-2 | Residents can self-register and request access to a flat. The committee approves or rejects. |
| AU-3 | Email one-time code verification when joining. Codes expire and attempts are rate-limited. |
| AU-4 | Super Admin sign-in requires password plus a second-factor code **(Proposed: TOTP)**. |
| AU-5 | Password reset, sign-out, session refresh and revocation. |
| AU-6 | Removing a membership (for example, a tenant moving out) ends access immediately but keeps history. |

### 5.2 Platform: societies, plans, subscriptions (T)
| ID | Requirement |
|---|---|
| PL-1 | Add a society with name, address and registration details, then invite its main admin. |
| PL-2 | Society status: `setup` → `active` → `grace` → `restricted` → `suspended`. Track setup progress. |
| PL-3 | Plans are monthly, quarterly or yearly, with a price and a set of enabled features. |
| PL-4 | The server blocks features not included in the society's plan. |
| PL-5 | Track renewals, pending subscription payments and revenue by month. |
| PL-6 | Dashboard data: total and active societies, registered residents, pending payments, revenue trend, renewals due, recently added societies. |
| PL-7 | Platform announcements to society admins. |
| PL-8 (F) | Support requests: raise, reply, close. |

**Non-renewal rule** (marked "proposed" in the guide):
1. `grace`: 15 days of full access with reminders.
2. `restricted`: view and export records; residents can still pay existing dues; nothing new can be added.
3. `suspended`: after continued non-payment. The duration is an open question.

Acceptance: in `restricted`, every create or edit call is refused except paying an existing bill, and exports still work.

### 5.3 Society setup, flats and residents (T)
| ID | Requirement |
|---|---|
| SO-1 | Society profile: details, logo, rules, committee members, emergency contacts. |
| SO-2 | Towers and flats, added one by one or by spreadsheet upload (CSV/XLSX). |
| SO-3 | Spreadsheet import validates all rows first and reports errors by row. **(Proposed: nothing is saved if any row fails.)** |
| SO-4 | Owners, tenants and family members per flat, with move-in and move-out dates. |
| SO-5 | Vehicles per flat. |
| SO-6 | Occupancy: total, occupied and vacant flats. |
| SO-7 | Send and resend resident invitations. |

### 5.4 Billing and payments (T)
| ID | Requirement |
|---|---|
| BL-1 | Configure charge heads (maintenance, parking, facility), amount per flat or flat type, due date and late fee. |
| BL-2 | Configurable tax fields for GST. Rates are set by the society with its accountant; none are hardcoded. |
| BL-3 | Preview the month's bills before issuing. |
| BL-4 | Issue bills and notify residents. Running it twice for the same flat and period must not create duplicates. |
| BL-5 | Issued bills are never edited or deleted. Corrections use cancel-and-reissue or an adjustment entry. |
| BL-6 | Apply late fees automatically after the due date, once per rule. |
| BL-7 | Online payment by UPI, card or net banking through the society's Razorpay account. |
| BL-8 | A payment is marked successful only after server-side signature verification or a verified webhook. Never on the client's word. |
| BL-9 | Webhook handling is idempotent and a scheduled job reconciles missed or delayed events. |
| BL-10 | Record cash, cheque and bank transfer payments, with who recorded it. Handle cheque bounce. |
| BL-11 | Generate a sequentially numbered, downloadable PDF receipt for every successful payment. |
| BL-12 | Pending and overdue lists, search by flat or resident, send reminders. |
| BL-13 | Collection report export (CSV and PDF). Totals: billed, collected, pending. |

Bill status: `draft` → `issued` → `partially_paid` → `paid`, with `overdue` and `cancelled`.

Money is stored as integer paise, never floating point.

Acceptance:
- Billed equals collected plus pending for any period, after adjustments and cancellations.
- Replaying the same webhook ten times records one payment.

### 5.5 Complaints (T)
| ID | Requirement |
|---|---|
| CO-1 | Resident creates a complaint with category, priority, description and photos or video. |
| CO-2 | Each complaint has a readable number per society, such as `C-041`. |
| CO-3 | Admin sets priority (Low, Medium, High) and assigns a staff member or vendor. |
| CO-4 | Comments and status history visible to the resident. **(Proposed: optional internal-only notes.)** |
| CO-5 | Mark resolved with a note of what was done. |
| CO-6 | Resident closes and rates. **(Proposed: auto-close after 7 days; resident can reopen before then.)** |
| CO-7 | Counts: open, in progress, resolved this month. |

Status: `open` → `in_progress` → `resolved` → `closed`.

### 5.6 Communication and notifications (T; alerts in F)
| ID | Requirement |
|---|---|
| CM-1 | Notices and circulars targeted at the whole society, a tower, a role or selected flats. |
| CM-2 | Water and power updates. |
| CM-3 (F) | Emergency alerts: restricted to admins, confirmed before sending, audit-logged. |
| CM-4 (F) | Meetings and minutes. |
| CM-5 | Notification service for email, push and in-app inbox. Device tokens are registered through the API. |
| CM-6 | Delivery runs in the background with retries, and records delivery status. |

### 5.7 Repairs and upkeep (F)
| ID | Requirement |
|---|---|
| MT-1 | Asset list: lift, generator, water pump, electrical, plumbing, CCTV, fire safety, cleaning, garden, clubhouse, hostel, common areas. |
| MT-2 | Repeat schedule and responsible staff or vendor per asset. |
| MT-3 | Create jobs and send reminders before the due date. |
| MT-4 | Job status: `pending` → `in_progress` → `completed`. |
| MT-5 | Record cost and before and after photos. Keep service history. |

### 5.8 Staff and vendors (F)
| ID | Requirement |
|---|---|
| SV-1 | Staff records, duty schedules and attendance. |
| SV-2 | Vendor records, contracts with expiry reminders, service history. |
| SV-3 | Amounts due and vendor payments. |

### 5.9 Society accounts (F)
| ID | Requirement |
|---|---|
| AC-1 | Expenses with category, vendor and attachment. |
| AC-2 | Budgets by category and period, with actual against budget. |
| AC-3 | Income, expense, dues and vendor payment reports with export. |
| AC-4 | Collections post to income automatically. |

**(Proposed)** v1 is income and expense tracking, not double-entry accounting.

### 5.10 Gate and parking (F)
| ID | Requirement |
|---|---|
| GT-1 | Guard records name, mobile number, purpose and flat, which requests resident approval. |
| GT-2 | Resident approves or rejects. The guard sees the result without refreshing. |
| GT-3 | Residents can pre-approve expected guests. |
| GT-4 | Mark visitor out. List who is inside now. |
| GT-5 | Record deliveries and notify the resident. |
| GT-6 | Parking slots and their allocation to flats and vehicles. |

Status: `waiting` → `approved` or `rejected` → `inside` → `exited`.

**(Proposed)** If no resident answers within 2 minutes, the request shows as unanswered and the guard can call the flat. Entry is never approved automatically.

### 5.11 Community (F)
| ID | Requirement |
|---|---|
| CY-1 | Facilities with booking slots and charges. Overlapping bookings are impossible. |
| CY-2 | Events and festivals. |
| CY-3 | Polls and voting. **(Proposed: one vote per flat.)** |
| CY-4 | Resident feedback and suggestions. |

### 5.12 Documents and information (F)
- Upload rules and important files, with visibility by role.
- Committee details and emergency contacts (captured in T under SO-1).

### 5.13 Property sale and rent (F)
- Resident lists a flat with photos and price.
- Committee approves or rejects before it is visible.
- Interested people send enquiries. Counts of flats for sale and for rent appear on the dashboard.
- **(Proposed)** Listings are visible only within the same society.

### 5.14 Audit and data export (T)
- Record who did what and when for money, roles, memberships, plans and alerts. Entries cannot be edited.
- Societies can export their records.

## 6. Data model (main entities)

| Area | Entities |
|---|---|
| Platform | `plan`, `society`, `subscription`, `subscription_payment`, `support_ticket` |
| Identity | `user`, `membership` (user, society, role), `invitation`, `session`, `device_token` |
| Property | `tower`, `flat`, `occupancy` (owner, tenant, family; from and to), `vehicle`, `parking_slot` |
| Money | `charge_head`, `billing_run`, `bill`, `bill_line`, `payment`, `payment_allocation`, `receipt`, `adjustment`, `expense`, `budget` |
| Operations | `complaint`, `complaint_event`, `asset`, `service_schedule`, `job`, `staff`, `attendance`, `vendor`, `contract` |
| Gate | `visitor_entry`, `pre_approval`, `delivery` |
| Community | `notice`, `meeting`, `facility`, `booking`, `event`, `poll`, `vote`, `listing`, `enquiry`, `document` |
| Shared | `attachment`, `notification`, `audit_log` |

Every society-owned table carries `society_id`. Required uniqueness includes one bill per flat, period and billing type, and one payment per gateway payment ID.

## 7. API outline

REST over HTTPS, JSON, versioned under `/v1`, described with OpenAPI. The OpenAPI file is the contract for the later frontend work.

| Group | Examples |
|---|---|
| `/auth` | sign-in, verify code, accept invite, refresh, reset |
| `/platform` | societies, plans, subscriptions, revenue, dashboard, audit log |
| `/societies/{id}` | profile, settings, payment account, dashboard |
| `/societies/{id}/towers`, `/flats`, `/residents` | CRUD, import, invite |
| `/societies/{id}/billing` | preview, issue, bills, offline payments, reminders, reports |
| `/me` | my flats, bills, receipts, complaints, visitors, notifications |
| `/payments` | create order, verify |
| `/webhooks/razorpay` | signed gateway events |
| `/societies/{id}/complaints`, `/jobs`, `/gate`, `/community` | module operations |

Common behaviour: pagination, filtering and search on lists; one error format; idempotency keys on payment and bill-issue calls; direct-to-storage file upload with signed URLs.

The society dashboard needs: total, occupied and vacant flats; for sale and rent counts; collected, pending and expenses for the month; open complaints; six-month collection trend; upcoming items.

## 8. Non-functional requirements

**Security and privacy**
- Tenant isolation enforced in the application and in the database, with automated cross-society tests on every endpoint.
- Passwords hashed with Argon2id. TLS everywhere. Razorpay secrets encrypted at rest.
- Rate limits on sign-in, codes and public endpoints.
- Uploads limited by type and size, scanned, and served only through expiring links.
- Personal data includes phone numbers and visitor logs. Confirm obligations under India's Digital Personal Data Protection Act with a lawyer, including retention and deletion.

**Reliability (Proposed)**
- Daily backups with point-in-time recovery. Lose at most 15 minutes of data and restore within 4 hours. Test restores.
- Background jobs are retried safely and failures raise alerts.

**Scale (Proposed planning figures)**
- 100 societies, 30,000 flats, 75,000 users.

**Localisation**
- INR, `Asia/Kolkata` for due dates and jobs, timestamps stored in UTC.

## 9. Technical approach (Proposed)

The guide names only Razorpay. The rest is a recommendation.

| Concern | Choice |
|---|---|
| Language and framework | TypeScript with NestJS, as a modular monolith |
| Database | PostgreSQL with row-level security on `society_id` |
| Jobs and queues | Redis with BullMQ |
| Files | S3-compatible object storage |
| Push and email | Firebase Cloud Messaging and a transactional email provider |
| Live updates (gate approval) | Server-Sent Events or WebSocket |
| Hosting | Containers in an Indian cloud region |

## 10. Background jobs

| Job | When |
|---|---|
| Late fees and overdue marking | Daily |
| Payment reconciliation | Every 15 minutes |
| Subscription renewal reminders and status changes | Daily |
| Service due and contract expiry reminders | Daily |
| Notification delivery | Continuous |

## 11. Delivery milestones

Order of work, without dates, since team size for the backend is not yet known.

1. **Foundation:** project setup, database, tenant isolation, auth, roles, audit log.
2. **Society data:** plans, societies, towers, flats, residents, import.
3. **Money:** charges, billing run, offline payments, Razorpay, receipts, reports.
4. **Trial complete:** complaints, notices, notifications, dashboards, subscription states.
5. **Full product A:** repairs, staff and vendors, accounts.
6. **Full product B:** gate and parking, community, documents, listings, support.

## 12. Risks

| Risk | Mitigation |
|---|---|
| Data leaks between societies | Database-level isolation and tests from milestone 1 |
| Wrong or duplicate money records | Idempotency, reconciliation, no edits to issued bills |
| Razorpay onboarding per society is slow | Offline payments work independently; start onboarding early |
| Billing rules differ between societies | Collect real bill samples from trial societies before milestone 3 |
| APIs do not fit the later screens | Check the OpenAPI contract against every screen in the guide |

## 13. Open questions

| # | Question | Default assumed here | Blocks |
|---|---|---|---|
| 1 | How do societies connect Razorpay: their own API keys, or a Razorpay partner integration? | Own keys, encrypted | Milestone 3 |
| 2 | Are partial and advance payments allowed? | Both allowed; oldest bill paid first | Milestone 3 |
| 3 | How is maintenance calculated: flat rate, per square foot, or by flat type? | Flat rate and by flat type | Milestone 3 |
| 4 | Is the late fee fixed, percentage or daily? | Fixed, applied once | Milestone 3 |
| 5 | Who pays when a flat is rented, and what can tenants and family see? | Owner is billed; tenant can view and pay; family cannot see bills | Milestone 2 |
| 6 | How are platform subscription payments collected? | Recorded manually | Milestone 4 |
| 7 | How long after `restricted` is a society suspended, and when is its data deleted? | Not set | Milestone 4 |
| 8 | Is SMS or WhatsApp needed in addition to email and push? | No | Milestone 4 |
| 9 | How does a guard sign in on a shared gate device? | Gate account plus a personal PIN | Milestone 6 |
| 10 | Which languages must notices and receipts support? | English only | Milestone 3 |
