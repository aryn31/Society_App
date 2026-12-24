import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let res: { accessToken: string };
let base: string;
let hall: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
  patch: (p: string, body: object = {}) => h.http.patch(base + p).set(bearer(token)).send(body),
});
const admin = () => as(s.accessToken);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const slot = (extra: object) => ({ title: 'Party', date: tomorrow, start: '10:00', end: '12:00', ...extra });

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@fac.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'fac-one');
  base = `/v1/societies/${s.id}`;
  res = await addMember(h, s, 'r@fac.test', 'resident');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('facilities', () => {
  it('are set up by the admin or committee only, with unique names', async () => {
    await as(res.accessToken).post('/facilities', { name: 'Hall' }).expect(403);
    await admin().post('/facilities', { name: 'Hall', openTime: '22:00', closeTime: '08:00' }).expect(400);
    hall = (await admin().post('/facilities', { name: 'Party hall', openTime: '08:00', closeTime: '20:00', maxHours: 4 }).expect(201)).body.id;
    await admin().post('/facilities', { name: 'PARTY HALL' }).expect(409);
    await admin().post('/facilities', { name: 'Clubhouse' }).expect(409);
  });

  it('enforce opening hours and the longest booking', async () => {
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall, start: '07:00', end: '09:00' })).expect(400);
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall, start: '18:00', end: '21:00' })).expect(400);
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall, start: '09:00', end: '14:00' })).expect(400);
    await as(res.accessToken).post('/bookings', slot({ facilityId: '00000000-0000-4000-8000-000000000000' })).expect(400);
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall })).expect(201);
  });

  it('clash only within the same facility', async () => {
    const hallBooking = (await admin().get(`/bookings?facilityId=${hall}`).expect(200)).body[0];
    expect(hallBooking.facility_name).toBe('Party hall');
    await admin().post(`/bookings/${hallBooking.id}/decision`, { decision: 'approved' }).expect(204);
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall, start: '11:00', end: '13:00' })).expect(409);
    // The clubhouse is a different place at the same time.
    const club = (await as(res.accessToken).post('/bookings', slot({})).expect(201)).body.id;
    await admin().post(`/bookings/${club}/decision`, { decision: 'approved' }).expect(204);
    expect((await as(res.accessToken).get(`/clubhouse/calendar?facilityId=${hall}`).expect(200)).body).toHaveLength(1);
    expect((await as(res.accessToken).get('/clubhouse/calendar').expect(200)).body).toHaveLength(1);
    expect(JSON.stringify((await as(res.accessToken).get('/notifications').expect(200)).body)).toContain('Party hall booking approved');
  });

  it('can be closed, which stops new bookings and hides it from members', async () => {
    await as(res.accessToken).patch(`/facilities/${hall}`, { active: false }).expect(403);
    await admin().patch(`/facilities/${hall}`, { active: false }).expect(204);
    await as(res.accessToken).post('/bookings', slot({ facilityId: hall, start: '15:00', end: '16:00' })).expect(400);
    expect((await as(res.accessToken).get('/facilities').expect(200)).body).toHaveLength(0);
    expect((await admin().get('/facilities').expect(200)).body).toHaveLength(1);
  });
});
