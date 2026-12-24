import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UpkeepSweep } from '../src/upkeep/index.js';
import { addMember, adminQuery, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let resident: { accessToken: string };
let treasurer: { accessToken: string };
let staffUser: { accessToken: string };
let base: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
  patch: (p: string, body: object = {}) => h.http.patch(base + p).set(bearer(token)).send(body),
  del: (p: string) => h.http.delete(base + p).set(bearer(token)),
});
const admin = () => as(s.accessToken);
const today = () => new Date().toISOString().slice(0, 10);
const month = () => today().slice(0, 7);

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@upkeep.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'upkeep-one');
  base = `/v1/societies/${s.id}`;
  resident = await addMember(h, s, 'res@upkeep.test', 'resident');
  treasurer = await addMember(h, s, 'tre@upkeep.test', 'treasurer');
  staffUser = await addMember(h, s, 'stf@upkeep.test', 'staff');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('assets and jobs', () => {
  let vendorId: string;
  let assetId: string;
  let jobId: string;

  it('keeps all of it away from residents', async () => {
    await as(resident.accessToken).get('/assets').expect(403);
    await as(resident.accessToken).post('/jobs', { title: 'x', dueDate: today() }).expect(403);
  });

  it('creates a repeating asset with its first job, and repeats after completion', async () => {
    vendorId = (await admin().post('/vendors', { name: 'Otis', service: 'Lift servicing' }).expect(201)).body.id;
    assetId = (await admin().post('/assets', { name: 'Tower A lift', category: 'lift', repeatDays: 30, vendorId }).expect(201)).body.id;
    const open = (await admin().get('/jobs?status=pending').expect(200)).body;
    expect(open).toHaveLength(1);
    jobId = open[0].id;
    await as(staffUser.accessToken).post(`/jobs/${jobId}/status`, { status: 'in_progress' }).expect(204);
    await as(treasurer.accessToken).post(`/jobs/${jobId}/status`, { status: 'completed' }).expect(403);
    await admin().post(`/jobs/${jobId}/status`, { status: 'pending' }).expect(400);
    await admin().post(`/jobs/${jobId}/status`, { status: 'completed', costPaise: 450000 }).expect(204);
    await admin().post(`/jobs/${jobId}/status`, { status: 'completed' }).expect(400);
    expect((await admin().get('/jobs?status=pending').expect(200)).body).toHaveLength(1);
    const history = (await admin().get(`/jobs?status=completed&assetId=${assetId}`).expect(200)).body;
    expect(history).toHaveLength(1);
    expect(history[0].cost_paise).toBe(450000);
  });

  it('rejects a person or asset from nowhere', async () => {
    await admin().post('/jobs', { title: 'x', dueDate: today(), staffId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    await admin().post('/jobs', { title: 'x', dueDate: '15-01-2027' }).expect(400);
  });

  it('reminds once about jobs due soon and contracts ending', async () => {
    await admin().post('/jobs', { title: 'Fix gate', dueDate: today() }).expect(201);
    await admin().post(`/vendors/${vendorId}/contracts`, { title: 'AMC', startsOn: '2026-01-01', endsOn: today(), amountPaise: 100000 }).expect(201);
    await admin().post(`/vendors/${vendorId}/contracts`, { title: 'Bad', startsOn: today(), endsOn: '2000-01-01' }).expect(400);
    const sweep = h.app.get(UpkeepSweep);
    await sweep.remind(s.id);
    await sweep.remind(s.id);
    const rows = await adminQuery("SELECT kind FROM notification WHERE society_id = $1 AND kind IN ('job_due','contract_expiry')", [s.id]);
    expect(rows.rows.filter((r) => r.kind === 'contract_expiry').length).toBeGreaterThan(0);
    const jobs = rows.rows.filter((r) => r.kind === 'job_due').length;
    await sweep.remind(s.id);
    expect((await adminQuery("SELECT kind FROM notification WHERE society_id = $1 AND kind = 'job_due'", [s.id])).rows.length).toBe(jobs);
  });
});

describe('staff and attendance', () => {
  it('marks attendance once a day and refuses the future', async () => {
    const id = (await admin().post('/staff', { name: 'Ramu', jobTitle: 'Plumber', dutyStart: '08:00', dutyEnd: '17:00' }).expect(201)).body.id;
    await admin().post('/staff', { name: 'Half', jobTitle: 'X', dutyStart: '08:00' }).expect(400);
    await admin().post('/attendance', { date: today(), staffId: id, status: 'absent' }).expect(204);
    await admin().post('/attendance', { date: today(), staffId: id, status: 'present' }).expect(204);
    await admin().post('/attendance', { date: '2099-01-01', staffId: id, status: 'present' }).expect(400);
    const day = (await admin().get(`/attendance?date=${today()}`).expect(200)).body;
    expect(day.find((d: { id: string }) => d.id === id).status).toBe('present');
    const sum = (await admin().get(`/attendance/summary?month=${month()}`).expect(200)).body;
    expect(sum.find((d: { id: string }) => d.id === id).present).toBe(1);
    await as(treasurer.accessToken).post('/staff', { name: 'N', jobTitle: 'X' }).expect(403);
    await as(staffUser.accessToken).get('/staff').expect(403);
  });
});

describe('accounts', () => {
  let vendorId: string;
  let dueId: string;

  it('records expenses, vendor dues and payments', async () => {
    vendorId = (await admin().post('/vendors', { name: 'CleanCo', service: 'Cleaning' }).expect(201)).body.id;
    await as(treasurer.accessToken).post('/expenses', { category: 'cleaning', description: 'Monthly', amountPaise: 500000, date: today(), vendorId, paid: false }).expect(201)
      .expect((r) => { dueId = r.body.id; });
    await as(treasurer.accessToken).post('/expenses', { category: 'utilities', description: 'Power', amountPaise: 200000, date: today() }).expect(201);
    await admin().post('/expenses', { category: 'repairs', description: 'No vendor', amountPaise: 100, date: today(), paid: false }).expect(400);
    await as(resident.accessToken).get('/expenses').expect(403);
    await as(staffUser.accessToken).get('/expenses').expect(403);
    const list = (await admin().get('/vendors').expect(200)).body.find((v: { id: string }) => v.id === vendorId);
    expect(list.due_paise).toBe(500000);
    await as(treasurer.accessToken).del(`/expenses/${dueId}`).expect(204);
    dueId = (await admin().post('/expenses', { category: 'cleaning', description: 'Monthly', amountPaise: 500000, date: today(), vendorId, paid: false }).expect(201)).body.id;
    await admin().post(`/expenses/${dueId}/pay`, {}).expect(204);
    await admin().post(`/expenses/${dueId}/pay`, {}).expect(409);
    await admin().del(`/expenses/${dueId}`).expect(409);
    expect((await admin().get(`/vendors/${vendorId}`).expect(200)).body.duePaise).toBe(0);
  });

  it('compares budget with actual and reports income and expense', async () => {
    await admin().post('/budgets', { category: 'cleaning', month: month(), amountPaise: 400000 }).expect(204);
    await admin().post('/budgets', { category: 'cleaning', month: month(), amountPaise: 450000 }).expect(204);
    const bva = (await admin().get(`/budgets?month=${month()}`).expect(200)).body.find((b: { category: string }) => b.category === 'cleaning');
    expect(bva).toEqual({ category: 'cleaning', budgetPaise: 450000, actualPaise: 500000 });

    const flat = (await adminQuery('SELECT 1')).rowCount; // keep the pool warm
    expect(flat).toBe(1);
    const rep = (await admin().get(`/accounts/report?from=${month()}&to=${month()}`).expect(200)).body;
    expect(rep.rows).toHaveLength(1);
    expect(rep.totals.expensePaise).toBe(700000);
    expect(rep.totals.netPaise).toBe(rep.totals.incomePaise - 700000);
    const csv = await admin().get(`/accounts/report?from=${month()}&to=${month()}&format=csv`).expect(200);
    expect(csv.text).toContain('Month,Income (INR)');
    await admin().get(`/accounts/report?from=2027-05&to=2027-01`).expect(400);
  });
});

describe('what needs attention on the overview', () => {
  it('counts overdue jobs and pending bookings, and clears them when handled', async () => {
    const before = (await admin().get('/dashboard').expect(200)).body.attention;
    expect(before).toEqual({ bookingsPending: expect.any(Number), billsOverdue: expect.any(Number), jobsOverdue: expect.any(Number) });
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const job = (await admin().post('/jobs', { title: 'Late job', dueDate: yesterday }).expect(201)).body.id;
    await as(resident.accessToken).post('/bookings', { title: 'Party', date: '2099-03-03', start: '10:00', end: '12:00' }).expect(201);
    const after = (await admin().get('/dashboard').expect(200)).body.attention;
    expect(after.jobsOverdue).toBe(before.jobsOverdue + 1);
    expect(after.bookingsPending).toBe(before.bookingsPending + 1);
    await admin().post(`/jobs/${job}/status`, { status: 'completed' }).expect(204);
    expect((await admin().get('/dashboard').expect(200)).body.attention.jobsOverdue).toBe(before.jobsOverdue);
  });
});
