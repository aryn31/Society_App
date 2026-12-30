# SocietyHub

One system to run a residential society: apartment buildings, housing societies and
residential complexes. Many societies use one service, and each sees only its own data.

**Status:** in development. All six milestones are built. Not ready for production.

## What works today

- Public landing page: what the product does today, how to get started in three steps, who it is for, and what is still on the way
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
- Maintenance: assets (lifts, pumps, generators and so on) with a repeat schedule, jobs (pending, in progress, completed) with cost, service history, reminders before the due date
- Staff and vendors: staff records with duty times, daily attendance and a monthly summary; vendors with contracts (expiry reminders), service history and amounts owed
- Accounts: expenses by category (paid, or owed to a vendor and paid later), monthly budgets against actual spending, and an income, expense and vendor report with CSV export. Collected payments count as income automatically
- Guard desk: a page for guards (the first thing a guard sees after signing in) that updates by itself every 10 seconds, so a resident's answer shows up without reloading. It shows who is waiting for an answer (flagged "no answer yet" after 2 minutes, with the flat's phone numbers to call; nobody is ever let in automatically), who is allowed and can be let in, who was turned down, who is expected today, and who is inside now (with parking and mark left), along with the code check-in, vehicle check and a form for someone at the gate. It is laid out for a phone
- Gate: residents announce a visitor and give them a 6 digit code; the guard checks them in by code, logs entry and exit, or logs someone at the gate who then waits for the flat's allow or deny. Blacklisted people are turned away
- Parking: an overview of every flat's slots with the vehicle parked in each (the admin sets it, only from that flat's own vehicles, one slot per vehicle), and visitor slots that the guard gives to a visitor who is inside; a slot frees when the visitor leaves. Residents choose which of their own vehicles uses their slot from My flat. At the gate the guard can type a vehicle number (spaces and dashes ignored) and see whether it is a resident vehicle (flat and slot), an expected or waiting visitor, or blacklisted
- Events: the admin or committee posts an event (time, place, optional capacity) and everyone is notified; residents say they are going with up to 10 guests, change it or withdraw; capacity counts guests; cancelling notifies those going; organisers see who is coming
- Polls: the admin or committee asks a question with 2 to 10 options and a closing time; each flat has one vote, changeable until the poll closes; results show to a person once they have voted, to organisers always, and to everyone after closing
- Documents: the admin or committee adds links (https only) to rules, minutes, forms and other papers, optionally for the committee only, and archives old ones; everyone else sees the live public ones
- Support: a society admin raises a request to the platform team (it works even when the subscription has lapsed), both sides reply in a thread and either can close it; the admin is notified of replies; the platform owner sees every society's requests under Support
- Emergency contacts: a page in every member's menu (group managers can read it) with the numbers as cards. Ambulance, fire and police come first as large cards with a big number; everything else (security, hospital, maintenance, management, utilities, other) follows in a grid of colour-coded cards, each with its kind, a full-width Call button and a Copy button. The admin or committee adds, edits and removes them on the card, or adds police 100, fire 101, ambulance 108 and 112 in one click
- Lost and found: anyone in the society, guards and staff too, reports something lost or found (what, where, when, phone); found items notify the guards; the reporter marks it returned, and the admin or committee can remove a report with a reason the poster is told
- Booking: residents request a date and time for the clubhouse or any other facility (party hall, tennis court, guest room and so on) the admin or committee has set up with opening hours and a longest booking; the admin or committee approves, and approved slots cannot overlap within the same facility
- Blacklist of residents, visitors, vendors and others, visible to guards, managed by the admin and committee
- Towers in their own menu entry; vehicles page; Directory lookup by name, phone, flat or vehicle number
- Property shows owner-occupied or rented (tenant) and can be filtered by it
- Members can be filtered by role (including guards) and searched
- Charges & settings has its own menu entry under Billing
- Two audit logs: Admin log (society admins) and Other activity log (everyone else). Both can be filtered by words in the details, action, kind of record, person and a date range, and the platform owner's log by society too; the choices only list what actually appears in the log
- Groups: the platform owner puts societies into groups and names a group manager. The group manager is the head of the group: they hold the society admin's access in every society of the group, can add new societies to it (with the first admin invited by email), invite and remove society admins (a society always keeps one), and see a combined activity log of the group with the same filters. Plans, subscriptions and billing for the group's societies stay with the platform owner
- Clubhouse decisions are emailed to the person who booked; the Directory flags blacklisted people and vehicles
- Complaints: numbered (C-001), category, priority and assignment to staff, comments, internal notes, resolution note,
  close and rate, reopen, automatic close after 7 days
- Notices and circulars (also water and power updates) sent to everyone, chosen towers, roles or flats
- Notifications: an in-app inbox with unread count, emailed in the background with retries; device tokens are stored for a later push service
- Dashboards: society (flats, money collected and pending, six-month trend, open complaints, upcoming bookings, latest notices) and Super Admin (societies, residents, pending payments, revenue, renewals due)
- Subscription states: a society moves to grace (15 days), restricted (read-only, residents can still pay) and suspended
  when its subscription lapses, with reminders; the platform owner records payments by hand and renews
- Separate data for each society, enforced in the application and the database. A resident can reach only the society they belong to: every other society's pages, records and lists are refused, even with the right ids, and typing another address in the browser brings them back to their own society

## Not built yet

Every milestone in the plan (1 to 6) is built. What remains is listed under "Left over" below.

Razorpay has only been tested against a stand-in gateway and real signature checks, not live Razorpay. Try it with
Razorpay test keys before relying on it (Billing, Charges & settings, Online payments).

The resident mobile app is also not built. The guard desk works in a phone's browser but is not a separate app.

Left over: society logo upload and photos or video on complaints (both need file storage), blocking features
a plan does not include (there are no optional modules yet), and push notifications (device tokens are
stored but nothing sends to them). Subscription payments are recorded by hand, not collected online.

Decisions made for milestone 4 (the PRD left them open): a society is restricted 15 days after its
subscription ends and suspended 60 days after (`GRACE_DAYS` and `RESTRICTED_DAYS` in
`backend/src/plans/subscriptions.service.ts`); notifications go by email and in the app only, not SMS or WhatsApp.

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

### 30 December 2026 (new photo on the landing page)

- The new photo from `docs/` (`pexels-robertkso-15048771.jpg`, houses with parked cars) is now the background of the closing "Make your society smarter starting today" section on the landing page, under a dark overlay so the text stays readable. It replaces the waterfront photo there, so the page has no extra content. A web-sized copy is at `frontend/src/landing/homes.jpg`.
### 29 December 2026 (menu starts fresh after a new login)

- The left menu now starts again from the top, with its headings in their default state, after every sign-in and sign-out. It still keeps its place while you click around during one session. The menu's remembered state is in `frontend/src/menuState.ts`.

### 29 December 2026 (scrollable screenshots on the landing page)

- The product screenshots on the landing page are now whole pages (not just the top of each) inside frames that scroll, so a visitor can scroll through the entire screen: the laptop and phone in the product section, the bookings laptop, and the billing, guard desk, flats and explore pictures. Switching tabs in the product section scrolls the new screen back to the top, and a small hint says the screen can be scrolled. The screenshots were retaken at full height, with sample data.

### 29 December 2026 (landing page screenshots refreshed)

- Retook the product screenshots on the landing page (overview, billing, guard desk, complaints, flats, bookings, and the two phone views) so they show the app as it looks now, with the new ivory and charcoal look and the current guard desk. They are in `frontend/src/landing/shots/` and still use the sample data.

### 29 December 2026 (visitor at the gate: its own page)

- "Visitor at the gate" is an entry in the left menu, right under "Guard desk" (guards and admins). It opens a page with only the form for someone at the gate; after sending, the form clears for the next visitor and a note links back to the guard desk. The button that used to sit at the top of the desk is gone.
### 29 December 2026 (side menu keeps its scroll position)

- Clicking an entry in the left menu no longer sends the menu back to its top. Each page draws its own menu, so it was being rebuilt (and reset) on every click; it now remembers how far it was scrolled and restores that. This is for every menu, including the platform owner's.

### 29 December 2026 (guard desk: waiting for an answer)

- Tidied the "Waiting for an answer" section. The wait is now in words ("12 min", "3 h 5 min", "2 d 4 h") instead of a raw number of minutes, a visitor who has not been answered gets a clear red-edged row (no more overhanging pink block), the visitor's purpose is shown when there is one, and each call button shows the person's name and their phone number. On a phone the call buttons are full width.

### 29 December 2026 (scroll to top on a new page)

- Opening another page now starts at its top. Before, the page kept the scroll position of the one before it (for example, opening Plans from far down Societies landed you halfway down). This applies to the whole app, platform owner pages included. Links that jump to a section on the same page (`#...`) are left alone.

### 29 December 2026 (app styled like the landing page)

- The rest of the site now matches the landing page: an ivory background, a charcoal side menu with a thin ivory bar on the current page, serif page titles, square corners, hairline borders and no shadows, ink-coloured buttons and links, grey tiles and chips, and no emoji or coloured bands on titles. The sign-in, join, reset and area chooser pages use the same look. Status colours (overdue, paid, errors) are kept. It is all in `frontend/src/theme-landing.css`, loaded after `styles.css`; removing its import in `main.tsx` brings back the old look.

### 29 December 2026 (create a group)

- The platform owner's menu has a new "Create group" entry. It opens a page to name a new group, optionally give it a first manager (the email of an existing account) and pick societies that are not in a group yet, all in one go. The Groups page lists the groups, and its old "New group" box is replaced by a link to the new page.

### 28 December 2026 (page transitions)

- Pages now ease in when you navigate: the page content in the signed-in app slides up and fades in while the side menu stays put, the sign-in and join cards ease in, and the landing page fades in. Switching tabs inside a page does not replay it. It is off for people who have reduced motion turned on. The styles are at the end of `frontend/src/styles.css`.

### 28 December 2026 (landing page, photographic)

- Rebuilt the public landing page with real photographs and real product screens: a hero that slowly pushes in on an apartment waterfront and dissolves to a tower, a statement that reads in as you scroll, a product section with laptop and phone frames (six real screens), an explore-by-area section, eight feature chapters each laid out differently, a trust and security section, a closing call to action and a footer. There are no 3D models (no suitable free, commercially usable ones were found), no pricing (there is none on the site) and no invented customers, numbers or certifications. Everything is in `frontend/src/pages/landing.tsx` and `frontend/src/landing/` (styles, photos from `docs/`, screenshots of the app with sample data); the rest of the app is unchanged. "Schedule a demo" opens an email to `VITE_CONTACT_EMAIL` if set in `frontend/.env`, otherwise it scrolls to the sign-in options.

### 28 December 2026 (landing page header)

- Fixed the "Open dashboard" button hanging out of the header on the landing page (it is longer than "Sign in"). The header now has more room when scrolled, keeps the button whole, and shrinks its text on small phones.

### 28 December 2026 (society name at the top)

- Inside a society, the name at the top of the side menu is now the society's own name instead of SocietyHub. The platform's name moved to a footer: a "Powered by SocietyHub" line at the bottom of the menu, and a footer at the bottom of every page with the SocietyHub name (it links to the home page) and the platform description. The platform owner's own screens still show SocietyHub at the top.

### 28 December 2026 (notices that delete themselves)

- A notice can be given an optional "Delete automatically at" time when it is posted. After that time it disappears from everyone's list at once, and a check every 10 minutes deletes it for good (recorded in the audit log as `notice.expired`). Notices without a time stay until deleted by hand, as before. The time must be in the future. New column by migration `023_notice_expiry.sql`. The notice list shows when a notice will be removed.

### 28 December 2026 (My flat in tabs)

- A flat's page in My flat is now split into tabs instead of one long page: People (with adding family), Bills (owner or tenant only), Staff, and Vehicles and parking. Each tab shows a count, and the chosen tab is kept in the address so reloading or going Back keeps your place.

### 28 December 2026 (staff who work in a flat)

- An owner or tenant can now add the staff who work in their flat (maid, cook, driver, nanny and so on) from My flat: name, kind of work, optional phone, days and hours, and remove them later. Only the owner or tenant of that flat can add or remove, family members can see the list, and other flats cannot. These are household staff, separate from the society's own staff. New table by migration `022_flat_helper.sql`; adds and removals go to the audit log. The guard desk shows every flat's household staff in a searchable list (name, work, phone or flat) with a Call button, so the guard can check who they work for at the gate. The admin does not see this list yet.

### 28 December 2026 (solved cases in lost and found)

- Lost and found now has a "Solved cases" view: items that were returned or found, with the date they were solved and a note on how. The person who posted an item marks it solved with a small inline form (a note is optional) instead of a pop-up. The admin and committee can mark anyone's item solved too (for example when a guard hands a found item back). Solved cases are listed newest-solved first.

### 28 December 2026 (several flats in My flat)

- A person who has more than one flat now sees them as cards on My flat (flat, their relation, and counts of people, vehicles and parking). Clicking a card opens that flat's details, with an "All my flats" button to go back; the choice is kept in the address, so the browser's Back button works. With a single flat the card is shown too.

### 28 December 2026 (tentative out time for visitors)

- A visitor can now have a tentative out time. Residents set it when announcing a visitor, and the guard can set it for someone at the gate (both optional). The guard desk shows "Due out" for visitors inside and for those expected today, and marks it "Overdue" in red once the time has passed; the full visitor log shows it too. New column added by migration `021_visitor_expected_out.sql`.

### 26 December 2026 (emergency contact cards)

- The emergency contacts page is now cards instead of lists: ambulance, fire and police as large coloured cards at the top, the rest in one flowing grid with each card's kind shown, a Call button that dials, and a Copy button (it falls back to an older copy method and says if it could not copy). Editing happens in the card. On a phone the cards stack in one column with larger buttons.

### 26 December 2026 (marketplace removed)

- Removed the marketplace: its page, routes, permission and notification, and its database table (migration `020_drop_listings.sql`, which deletes any posts still in it). Lost & found now sits in the Community menu group with no tab strip, the old `/listings` address redirects to it, and the landing page's card is now "Lost and found". Lost & found's moderation permission is renamed `lostfound.moderate`. `PRD.md` still lists property sale and rent as planned work; it is the plan, so it is unchanged.

### 26 December 2026 (residents stay in their own society)

- Checked that a resident cannot reach any other society: every read and write on another society is refused (403), records of another society cannot be found by id through their own society's address (404), naming another society's flat does not work, and their account lists only their own society. Added tests for this (`foundation.test.ts`, including the sweep over every society route, now run with a resident's login too).
- The one way to see two societies was the sample data: `resident@sample.test` was deliberately also a committee member of Demo Residency. The seed now gives Demo Residency its own committee person (`committee@demo.test`, Anita Menon, on a fresh seed), the dev database's extra membership has been ended, and `LOGINS.md` is updated. A person who really holds roles in two societies (for example an admin of one who lives in another) can still switch between them; that is by design.

### 24 December 2026 (landing page)

- The landing page was out of date ("being built", most features "coming soon"). It now describes what works today in nine feature cards, says plainly what is on the way (files and photos, push notifications, a resident mobile app), and adds a three-step "how it works", a list of who each role is for (guards, staff and group heads included), and a "Join with a code" button. Warm theme, serif headings, blocks that rise in as you scroll (not for people who prefer less motion). Also fixed the header pill on phones, where its button hung past the edge. Keep the feature list honest as things ship.

### 24 December 2026 (personality)

- Fonts: titles, greetings, the landing headline and the big numbers use a warm serif (Fraunces, new dependency `@fontsource-variable/fraunces`); everything you read and click stays in the sans.
- Emoji: every page has one, beside its title and again large and faint behind the title band (tilted, bobbing, overhanging the band); empty pages show a big swaying emoji; the greeting has a waving hand and a sun or moon that drifts across the picture; the guard desk's counts have one peeking over each corner. All are hidden from screen readers.
- Overlap: the Overview's figures slide up over the bottom of the photo, an event's date badge hangs off its card, tile tags sit across the edge of their pictures.
- From the inside out: tiles, chips and cards burst from their centre, forms open with a circular reveal from the button's corner, and happy actions (an event or poll created, a vote, "You're going") throw confetti from the message.
- Moving objects: two soft glows drift slowly behind every page, the guard desk header has a live pulse. All motion is off for anyone whose device is set to "reduce motion".

### 24 December 2026 (better chart)

- The money chart (Overview, "Collection, last six months"; the platform owner's "Subscriptions received") is rebuilt: a ₹ axis with round gridlines in short form (₹10k, ₹1.5L), rounded bars that grow in, the current month in bold, and a one-line summary ("13% collected, ₹11.7k of ₹92.7k billed"). Hover or tab to a month for a tooltip with the full month, both amounts and the collection rate. It measures its space, so text stays readable on a phone; with nothing billed yet it says so instead of drawing a blank box; and the figures are available to screen readers as a table.

### 24 December 2026 (animations)

- Motion, kept small and useful: each page's content rises in with a short stagger; stat tiles, attention chips and card grids arrive one after another; stat numbers count up; meters and poll bars grow from zero; menu groups slide open and shut (closed links cannot be tabbed to); new visitors and list lines slide in; the toast check pops; empty-state icons float gently. Everything switches off for anyone whose device is set to "reduce motion".

### 24 December 2026 (livelier screens)

- Overview: a "Needs your attention" strip under the greeting (open complaints, people waiting to join, bookings to approve, overdue bills, overdue maintenance jobs), each a link to the right page, or "All clear". The dashboard endpoint now also returns `attention` counts.
- Events are cards with a date badge, a places-taken bar and a "You are going" tag; polls show coloured result bars with percentages and mark your own vote; Marketplace and Lost & found are card grids with a coloured kind tag, price and the poster's avatar; people get a colour of their own on their initials.
- Short confirmations (toasts) after saving, adding, voting and so on, worded from the button ("Tower added", "Saved"); forms like sign-in stay quiet. Grey placeholder shapes while tables and the overview load.
- Guard desk redesign: a count for waiting, allowed, inside and expected today, colour-coded sections, large buttons, and for a visitor nobody has answered after 2 minutes a pulsing red badge with big Call buttons.
- Phones: tables turn into one labelled card per row on narrow screens, buttons and fields get larger tap targets on touch screens, and fields use 16px text so the phone does not zoom in. Tables written by hand (not the shared one) still scroll sideways.

### 24 December 2026 (warm theme)

- New look, in `frontend/src/styles.css` and the layout: a cream background with warm brown text instead of cold grey and navy, teal kept as the main colour with saffron as a second one, a deep green-teal sidebar, rounder cards with soft warm shadows. The old second theme block that made the app blue-grey and flat is replaced, so the sign-in, landing and app screens now share one set of colours (the platform owner's sidebar is a warm charcoal).
- Each menu section has its own colour and icon (People & property teal, Money green, Operations blue, Safety & gate rose, Community saffron, Neighbours plum, My home brown, Admin slate), shown as a dot in the menu, as "Section / Page" above each page title, and as a tint on the title band.
- Stat tiles are separate cards with coloured icon chips again. The Overview opens with "Good evening, Asha" and the date.
- Empty pages show an icon, a friendly sentence and the next step instead of a bare "No …" line (a new `Empty` component; every table uses it automatically).

### 24 December 2026 (grouped menu)

- The society menu is grouped under headings that open and close, instead of one list of about 30 entries: People & property, Money, Operations, Safety & gate, Community, Neighbours, My home, and Admin. Overview, the Guard desk and Notifications stay on top. The group holding the page you are on is always open; the first group for the role starts open (a guard's is Safety & gate, a resident's is My home); the rest remember how you left them. Towers is now a tab of Property, Marketplace and Lost & found are tabs of Neighbours, and Charges & settings is reached through the Billing tab it already had. On a phone the headings are dropped and every link stays in the one row. Frontend only; no permission changed. Removed the stale "Coming soon: Community" row.

### 24 December 2026 (guard review)

- Checked every page in a guard's menu against the server. Fixes: the Guard desk is now first in the guard's menu; Bookings is hidden for guards and staff (the server still accepts a booking from them); a guard's notification about a resident's answer opens the Guard desk; Polls tells someone who cannot vote why. Everything else a guard can open works; what they cannot open (members, billing, property, maintenance, accounts, support, settings) is refused by the server.

### 24 December 2026 (guard desk)

- Guard desk page (`/society/:id/guard`, backend `gate/desk`): one screen for the guard's whole shift, refreshing every 10 seconds, with the "unanswered after 2 minutes" flag from the PRD. Guards who hold only that role are sent there when they open their society. The check-in code, vehicle check and walk-in form are shared with the Gate page. No sound or push alert yet when someone answers.
- Fixed: the "Kind" dropdown on the visitor forms (Gate, guard desk, My visitors) and on emergency contacts started empty, so saving without choosing failed. They now start on the first option; a test covers it.

### 24 December 2026 (group manager is the head of the group)

- A group manager now has the same access as a society admin in every society of their group, instead of read-only. This is decided in one place (`MembershipsService.rolesOf` adds the admin role for the manager of the society's group), so every screen and check follows. The read-only rules (`GROUP_VIEW`, the viewer banner and the hidden buttons) are gone. Their actions are listed in the admin log.
- The group page is now a console with three tabs: Societies (with Add a society), Society admins (invite, remove, and who has not yet accepted) and Group activity (all societies' logs together, filterable by society, action, person and date). Endpoints are under `me/groups/:groupId`. Migration `019_group_head.sql` lets a society see who its group's managers are and lets the head read the group's audit log (using two helper functions so the two policies do not recurse).
- A group manager cannot change plans or subscriptions, cannot move societies in or out of groups, and a society created by a group manager starts in setup with no plan until the platform owner assigns one. Removing a person as group manager (by the platform owner) ends all of this at once.

### 24 December 2026 (log filters)

- Filters on the audit logs: search, action, kind of record, person, from and to dates, and society (platform log). Done on the server (`audit-log` query options and `audit-log/filters` for the drop-down choices), combined with the Admin and Other tabs. Actions without a written name now show readable text such as "Event created". Not built: exporting the filtered log.

### 24 December 2026 (emergency contacts)

- Emergency contacts moved out of Settings into their own section: migration `018_emergency_contacts.sql` (copies each society's old list), backend in `backend/src/contacts`, page Emergency contacts. The overview shows the first six. The old profile field is still accepted by the API but the app no longer uses it. Contacts are not shown to a guard at the gate screen yet because that screen is not built.

### 24 December 2026 (lost and found)

- Lost and found: migration `017_lost_found.sql`, backend in `backend/src/board/lostfound.service.ts`, page "Lost & found" in every member's menu (group managers can read it). Reports stay open until the reporter closes them; no photos (no file storage), and no automatic matching of lost with found.

### 24 December 2026 (fix)

- Fixed a flicker when a group manager opened a society's overview: the page asked the server for the society again and again without stopping and sat on "Loading…". The group manager's view of the society is now stable between renders.

### 24 December 2026 (milestone 6, part 6: facility booking)

- Facilities: migration `016_facilities.sql`, backend in `backend/src/community/facilities.service.ts`, the Clubhouse page is now Bookings with a facility picker and a Manage facilities panel for the admin and committee. Opening hours and the longest booking are enforced, each facility has its own calendar and clashes, and retired facilities stop taking requests. Old clubhouse bookings are unchanged. No fees or deposits, and no repeating bookings.

### 24 December 2026 (milestone 6, part 5: support)

- Support requests: migration `015_support.sql`, backend in `backend/src/support`, pages Support for a society's admin and for the platform owner. Requests are numbered S-001 and so on; a closed request takes no more replies. No attachments (no file storage) and no email to the platform owner yet; they see new requests in the Support page.

### 24 December 2026 (milestone 6, part 4: documents and marketplace)

- Documents and marketplace: migration `014_documents_listings.sql`, backend in `backend/src/board`, pages Documents and Marketplace for every member. Documents are links, not uploads, because there is no file storage yet; listings have no photos for the same reason.

### 24 December 2026 (milestone 6, part 3: events and polls)

- Events and polls: migration `013_events_polls.sql`, backend in `backend/src/engage`, pages Events and Polls in every member's menu. Not built: event reminders before the start, recurring events, and anonymous voting is not separate (votes are counted by flat and organisers see only totals, not who voted).

### 24 December 2026 (milestone 6, part 2: parking)

- Residents can set the vehicle in their own slot (`my-parking`), and the guard can check a vehicle number at the gate (`gate/vehicle`). Both are in the Parking item below and the Gate and My flat pages.

- Parking: migration `012_parking_assign.sql`, backend in `backend/src/gate/parking.*`, page Parking (admin, committee, guard; admin edits).

### 24 December 2026 (milestone 6, part 1: gate)

- Visitors: migration `011_gate_visitors.sql`, backend in `backend/src/gate`, pages Gate (admin, committee, guard) and My visitors (residents). Expected visitors get a code that works only on their date; walk-ins wait for the flat's decision and residents are notified. Guards get their own flat list since they cannot open Property. Not built: visitor photos, and a dedicated guard mobile screen.

### 24 December 2026 (milestone 5)

- Completed milestone 5: maintenance, staff and vendors, accounts (migration `010_upkeep_staff_accounts.sql`, backend in `backend/src/upkeep`, pages Maintenance, Staff & Vendors and Accounts). Admin and committee manage assets, jobs, staff and vendors; the treasurer and admin manage expenses and budgets; staff accounts can see and move jobs along. Before and after photos on jobs and expense attachments are not built, since they need file storage. Staff records are not linked to sign-in accounts yet.

### 21 December 2026 (group managers can look into societies)

- A group manager can now open every society in their group from the group overview. It is read-only: the server allows only GET requests there, and only for people, property, billing, complaints, notices, clubhouse bookings, blacklist and the dashboard. The audit log, join code and payment account stay closed, and complaints show without any action buttons. Leaving the group, or the society leaving it, ends the access at once. `/me` now lists the societies of each group.

### 21 December 2026 (parking slots)

- Flats can now have parking slots (migration `009_parking.sql`). Admins add and remove them on the flat page under Parking; residents see their own flat's slots. A slot number is unique in the society and the API refuses one that already belongs to another flat. Linking a slot to a particular vehicle, and gate checks against slots, are still to come with milestone 6.

### 21 December 2026 (activity lists)

- Recent activity and similar lists now wrap long text inside their card instead of spilling out.

### 21 December 2026 (sample data)

- `npm run seed` now also adds sample complaints, notices, bookings, a blacklist entry, a part-paid subscription, a restricted society (Demo Residency) and a group with a manager. It can be run again safely; it only adds what is missing.

### 21 December 2026 (interface polish)

- Replaced the gradient indigo theme with a flat one: single blue accent, warm grey background, hairline borders, no gradients or glow; key figures now sit in one divided strip without icon tiles.
- Dropdowns now open a styled list instead of the browser's own, with one chevron, keyboard control and a check mark on the chosen item. Multi-select lists stay native.
- Even 1.25rem spacing between cards, stat rows, filters and tabs on every page.

### 21 December 2026 (milestone 4)

- Completed milestone 4: complaints, notices, notifications, dashboards and subscription states.
- New migrations `006` to `008`; run `npm run migrate`. New tests in `backend/test/trial.test.ts`.
- Clubhouse booking decisions now go through notifications (inbox and email).
- Added a Dashboard page to Super Admin, and subscription payments, renewal and status to the society page there.
- The API refuses every change except paying a bill when a society is restricted, and refuses everything when suspended.

### 21 December 2026

- Changed the signed-in app to an indigo theme with refreshed sidebar, stat cards and buttons.
- Renamed "Kaun hai" to Directory.
- Added Towers, Vehicles, Directory, Clubhouse, Blacklist and Charges & settings to the society menu, and Groups to Super Admin.
- Property: owner-occupied / rented shown and filterable. Members: role filter (guards) and search.
- Clubhouse booking with approval, blacklist, groups of societies, and the audit log split into Admin and Other activity logs.
- New migration `005_community.sql`; new tests in `backend/test/community.test.ts`. Run `npm run migrate`.
- Group managers can now sign in to a group overview. The platform owner adds them by email (they need an existing account). Migration `006_group_managers.sql`.
- Clubhouse approvals and rejections are emailed to the requester.
- Directory shows a Blacklisted badge on matching people (by name or phone) and vehicles.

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
