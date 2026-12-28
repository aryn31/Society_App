import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { statusFor } from '../src/plans/index.js';
import { NotificationsService } from '../src/notifications/index.js';
import { SubscriptionsService } from '../src/plans/index.js';
import { ComplaintsService } from '../src/operations/complaints.service.js';
import { NoticesService } from '../src/operations/notices.service.js';
import {
  addMember, adminQuery, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness,
} from './helpers.js';

let h: Harness;
let ownerToken: string;
let s: Awaited<ReturnType<typeof createSociety>>;
let resident: { accessToken: string };
let other: { accessToken: string };
let staff: { accessToken: string };
let base: string;
let towerA: string;
let towerB: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
  put: (p: string, body: object = {}) => h.http.put(base + p).set(bearer(token)).send(body),
});
const admin = () => as(s.accessToken);
const owner = (method: 'get' | 'post' | 'put', path: string) => h.http[method](`/v1/platform${path}`).set(bearer(ownerToken));

beforeAll(async () => {
  h = await startApp();
  const o = await createOwner(h, 'owner@trial.test');
  ownerToken = (await h.http.post('/v1/auth/login').send({ email: o.email, password: PASSWORD, code: o.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, ownerToken, 'trial-one');
  base = `/v1/societies/${s.id}`;
  resident = await addMember(h, s, 'flat.a@trial.test', 'resident');
  other = await addMember(h, s, 'flat.b@trial.test', 'resident');
  staff = await addMember(h, s, 'plumber@trial.test', 'staff');
  towerA = (await admin().post('/towers', { name: 'A' }).expect(201)).body.id;
  towerB = (await admin().post('/towers', { name: 'B' }).expect(201)).body.id;
  const flatA = (await admin().post('/flats', { towerId: towerA, number: '101' }).expect(201)).body.id;
  const flatB = (await admin().post('/flats', { towerId: towerB, number: '201' }).expect(201)).body.id;
  await admin().post(`/flats/${flatA}/residents`, { name: 'Resident A', relation: 'owner', email: 'flat.a@trial.test' }).expect(201);
  await admin().post(`/flats/${flatB}/residents`, { name: 'Resident B', relation: 'owner', email: 'flat.b@trial.test' }).expect(201);
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('complaints', () => {
  let id: string;

  it('numbers complaints and lets only the right people see them', async () => {
    const created = (await as(resident.accessToken).post('/complaints', { category: 'plumbing', title: 'Leaking tap', description: 'Kitchen tap leaks' }).expect(201)).body;
    id = created.id;
    expect(created.number).toBe('C-001');
    expect((await as(resident.accessToken).post('/complaints', { category: 'lift', title: 'Lift stuck', description: 'Again' }).expect(201)).body.number).toBe('C-002');
    await as(other.accessToken).get(`/complaints/${id}`).expect(404);
    await as(resident.accessToken).get('/complaints').expect(403);
    await admin().get('/complaints').expect(200).expect((r) => expect(r.body).toHaveLength(2));
    await as(resident.accessToken).get('/my-complaints').expect(200).expect((r) => expect(r.body).toHaveLength(2));
    await as(other.accessToken).get('/my-complaints').expect(200).expect((r) => expect(r.body).toHaveLength(0));
  });

  it('assigns staff, hides internal notes from the resident, and tracks status', async () => {
    const assignees = (await admin().get('/complaint-assignees').expect(200)).body;
    expect(assignees).toHaveLength(1);
    await admin().put(`/complaints/${id}/triage`, { priority: 'high', assigneeUserId: assignees[0].userId }).expect(204);
    await admin().put(`/complaints/${id}/triage`, { assigneeUserId: (await admin().get('/members?role=resident')).body[0].id }).expect(400);
    await admin().post(`/complaints/${id}/comments`, { text: 'Check the washer first', internal: true }).expect(204);
    await as(resident.accessToken).post(`/complaints/${id}/comments`, { text: 'Please hurry', internal: true }).expect(403);
    await as(resident.accessToken).post(`/complaints/${id}/comments`, { text: 'Please hurry' }).expect(204);

    const forResident = (await as(resident.accessToken).get(`/complaints/${id}`).expect(200)).body;
    expect(forResident.events.some((e: { body: string }) => e.body.includes('washer'))).toBe(false);
    expect(forResident.can_manage).toBe(false);
    const forStaff = (await as(staff.accessToken).get(`/complaints/${id}`).expect(200)).body;
    expect(forStaff.events.some((e: { body: string }) => e.body.includes('washer'))).toBe(true);
    expect(forStaff.priority).toBe('high');

    await as(staff.accessToken).post(`/complaints/${id}/status`, { status: 'in_progress' }).expect(204);
    await as(staff.accessToken).post(`/complaints/${id}/status`, { status: 'resolved' }).expect(400);
    await as(resident.accessToken).post(`/complaints/${id}/status`, { status: 'resolved', note: 'x' }).expect(404);
    await as(staff.accessToken).post(`/complaints/${id}/status`, { status: 'resolved', note: 'Replaced washer' }).expect(204);
    await admin().get('/complaints-summary').expect(200).expect((r) => expect(r.body).toMatchObject({ open: 1, in_progress: 0, resolved_this_month: 1 }));
  });

  it('lets the resident reopen, or close and rate; only the resident may', async () => {
    await as(other.accessToken).post(`/complaints/${id}/close`, { rating: 5 }).expect(404);
    await as(resident.accessToken).post(`/complaints/${id}/reopen`).expect(204);
    await as(resident.accessToken).post(`/complaints/${id}/close`, {}).expect(409);
    await as(staff.accessToken).post(`/complaints/${id}/status`, { status: 'resolved', note: 'Fixed properly' }).expect(204);
    await as(resident.accessToken).post(`/complaints/${id}/close`, { rating: 4 }).expect(204);
    expect((await as(resident.accessToken).get(`/complaints/${id}`)).body).toMatchObject({ status: 'closed', rating: 4 });
  });

  it('closes resolved complaints after seven days', async () => {
    const second = (await as(resident.accessToken).get('/my-complaints')).body.find((c: { number: string }) => c.number === 'C-002').id;
    await admin().post(`/complaints/${second}/status`, { status: 'resolved', note: 'Lift serviced' }).expect(204);
    await adminQuery("UPDATE complaint SET resolved_at = now() - interval '8 days' WHERE id = $1", [second]);
    expect(await h.app.get(ComplaintsService).autoClose(s.id)).toBe(1);
    expect((await admin().get(`/complaints/${second}`)).body.status).toBe('closed');
  });
});

describe('notices and notifications', () => {
  it('shows a notice only to its audience', async () => {
    await as(resident.accessToken).post('/notices', { kind: 'notice', title: 'x', body: 'y', audience: 'all' }).expect(403);
    await admin().post('/notices', { kind: 'notice', title: 'Society meeting', body: 'Sunday 10am', audience: 'all' }).expect(201);
    await admin().post('/notices', { kind: 'water', title: 'No water in A', body: 'Tank cleaning', audience: 'tower', targets: [towerA] }).expect(201);
    await admin().post('/notices', { kind: 'circular', title: 'Staff only', body: 'Roster', audience: 'role', targets: ['staff'] }).expect(201);
    await admin().post('/notices', { kind: 'notice', title: 'Bad', body: 'y', audience: 'role', targets: ['king'] }).expect(400);
    await admin().post('/notices', { kind: 'notice', title: 'Bad', body: 'y', audience: 'tower', targets: [] }).expect(400);

    const titles = async (token: string) => (await as(token).get('/notices').expect(200)).body.map((n: { title: string }) => n.title).sort();
    expect(await titles(resident.accessToken)).toEqual(['No water in A', 'Society meeting']);
    expect(await titles(other.accessToken)).toEqual(['Society meeting']);
    expect(await titles(staff.accessToken)).toEqual(['Society meeting', 'Staff only']);
    expect(await titles(s.accessToken)).toHaveLength(3);
  });

  it('deletes a notice after its optional time', async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    await admin().post('/notices', { kind: 'notice', title: 'Gone', body: 'y', audience: 'all', expiresAt: past }).expect(400);
    const id = (await admin().post('/notices', { kind: 'notice', title: 'Short lived', body: 'y', audience: 'all', expiresAt: soon }).expect(201)).body.id;
    const titles = async () => (await as(resident.accessToken).get('/notices').expect(200)).body.map((n: { title: string }) => n.title);
    expect(await titles()).toContain('Short lived');
    expect(await h.app.get(NoticesService).sweep(s.id)).toBe(0);

    await adminQuery("UPDATE notice SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    expect(await titles()).not.toContain('Short lived');
    expect(await h.app.get(NoticesService).sweep(s.id)).toBe(1);
    expect((await adminQuery('SELECT 1 FROM notice WHERE id = $1', [id])).rowCount).toBe(0);
    expect(await titles()).toContain('Society meeting');
  });

  it('puts notices in the inbox and emails them with retries', async () => {
    const inbox = (await as(resident.accessToken).get('/notifications').expect(200)).body;
    expect(inbox.some((n: { title: string }) => n.title.includes('No water in A'))).toBe(true);
    expect(inbox.some((n: { title: string }) => n.title.includes('Staff only'))).toBe(false);
    const unread = (await as(resident.accessToken).get('/notifications/unread-count').expect(200)).body.unread;
    expect(unread).toBeGreaterThan(0);
    await as(resident.accessToken).post(`/notifications/${inbox[0].id}/read`).expect(204);
    expect((await as(resident.accessToken).get('/notifications/unread-count')).body.unread).toBe(unread - 1);
    await as(resident.accessToken).post('/notifications/read-all').expect(204);
    expect((await as(resident.accessToken).get('/notifications/unread-count')).body.unread).toBe(0);
    await as(other.accessToken).get('/notifications').expect((r) => expect(r.body.every((n: { title: string }) => !n.title.includes('No water'))).toBe(true));

    await h.app.get(NotificationsService).deliverEmails();
    expect(h.mailer.sent.some((m) => m.to === 'flat.a@trial.test' && m.subject.includes('No water in A'))).toBe(true);
    expect(await adminQuery("SELECT 1 FROM notification WHERE email_status = 'pending'").then((r) => r.rowCount)).toBe(0);
  });

  it('stores device tokens for the signed-in user only', async () => {
    await h.http.post('/v1/me/devices').set(bearer(resident.accessToken)).send({ token: 'abcdefgh12345678', platform: 'android' }).expect(204);
    await h.http.post('/v1/me/devices').set(bearer(other.accessToken)).send({ token: 'abcdefgh12345678', platform: 'android' }).expect(204);
    expect((await adminQuery('SELECT count(*)::int AS n FROM device_token')).rows[0].n).toBe(1);
  });
});

describe('subscription states', () => {
  it('maps overdue days to a status', () => {
    expect([-1, 0, 14, 15, 59, 60, 400].map(statusFor)).toEqual(['active', 'grace', 'grace', 'restricted', 'restricted', 'suspended', 'suspended']);
  });

  it('moves a lapsed society to grace, restricted and suspended, and back on renewal', async () => {
    const plan = (await owner('post', '/plans').send({ name: 'Basic', period: 'monthly', pricePaise: 100000 }).expect(201)).body;
    await owner('post', `/societies/${s.id}/subscription`).send({ planId: plan.id }).expect(204);
    await owner('post', `/societies/${s.id}/activate`).expect(204);
    const status = async () => (await owner('get', `/societies/${s.id}`)).body.status;
    const lapse = async (days: number) => {
      await adminQuery("UPDATE subscription SET starts_on = CURRENT_DATE - 40, ends_on = CURRENT_DATE - $1::int WHERE society_id = $2", [days, s.id]);
      await h.app.get(SubscriptionsService).sweep();
    };

    await lapse(3);
    expect(await status()).toBe('grace');
    await as(resident.accessToken).post('/complaints', { category: 'other', title: 'During grace', description: 'Still works' }).expect(201);

    await lapse(20);
    expect(await status()).toBe('restricted');
    // Reads and exports still work; nothing new can be added; paying and the inbox still work.
    await admin().get('/complaints').expect(200);
    await admin().get('/billing/settings').expect(200);
    await as(resident.accessToken).post('/complaints', { category: 'other', title: 'Blocked', description: 'No' }).expect(403);
    await admin().post('/towers', { name: 'C' }).expect(403);
    await admin().put('/billing/settings', { dueDay: 5, lateFeePaise: 0, graceDays: 0 }).expect(403);
    await as(resident.accessToken).post('/notifications/read-all').expect(204);
    // Paying is not refused for the lapse (it may fail for other reasons, such as an unknown flat).
    const lapsed = (r: { body: { error?: { message?: string } } }) => expect(r.body.error?.message ?? '').not.toContain('lapsed');
    await as(resident.accessToken).post('/my-flats/00000000-0000-4000-8000-000000000000/pay', {}).expect(lapsed);
    await admin().post('/payments', {}).expect(lapsed);
    expect((await as(s.accessToken).get('/notifications')).body.some((n: { title: string }) => n.title === 'Subscription: restricted')).toBe(true);

    await lapse(80);
    expect(await status()).toBe('suspended');
    await admin().get('/complaints').expect(403);

    await owner('post', `/societies/${s.id}/renew`).send({}).expect(204);
    expect(await status()).toBe('active');
    await admin().post('/towers', { name: 'C' }).expect(201);
  });

  it('records subscription payments and feeds the platform dashboard', async () => {
    // Other test files share this database, so compare with the dashboard from before.
    const before = (await owner('get', '/dashboard').expect(200)).body;
    await owner('post', `/societies/${s.id}/subscription-payments`).send({ amountPaise: 40000, reference: 'UPI-1' }).expect(201);
    const detail = (await owner('get', `/societies/${s.id}`)).body;
    expect(detail.subscriptionBilling).toMatchObject({ paid_paise: 40000, due_paise: 60000 });
    await h.http.post(`/v1/platform/societies/${s.id}/subscription-payments`).set(bearer(s.accessToken)).send({ amountPaise: 1 }).expect(403);
    const dash = (await owner('get', '/dashboard').expect(200)).body;
    expect(dash.societies.total).toBeGreaterThan(0);
    expect(dash.pendingPayments.paise).toBe(before.pendingPayments.paise - 40000);
    expect(dash.revenueTrend).toHaveLength(6);
    expect(dash.revenueTrend.at(-1).paise).toBe(before.revenueTrend.at(-1).paise + 40000);
    expect(dash.registeredResidents).toBeGreaterThan(0);
  });
});

describe('society dashboard', () => {
  it('summarises flats, money, complaints and upcoming items for managers only', async () => {
    const d = (await admin().get('/dashboard').expect(200)).body;
    expect(d.flats).toMatchObject({ flats: 2, occupied: 2, vacant: 0 });
    expect(d.trend).toHaveLength(6);
    expect(d.complaints).toHaveProperty('open');
    expect(d.recentNotices.length).toBeGreaterThan(0);
    await as(resident.accessToken).get('/dashboard').expect(403);
  });
});
