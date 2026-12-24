import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, adminQuery, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let other: Awaited<ReturnType<typeof createSociety>>;
let guard: { accessToken: string };
let resident: { accessToken: string };
let committee: { accessToken: string };
let base: string;

const as = (token: string, root = base) => ({
  get: (p: string) => h.http.get(root + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(root + p).set(bearer(token)).send(body),
  patch: (p: string, body: object = {}) => h.http.patch(root + p).set(bearer(token)).send(body),
  del: (p: string) => h.http.delete(root + p).set(bearer(token)),
});
const admin = () => as(s.accessToken);

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@contacts.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'contacts-one');
  other = await createSociety(h, token, 'contacts-two');
  base = `/v1/societies/${s.id}/emergency-contacts`;
  guard = await addMember(h, s, 'g@contacts.test', 'guard');
  resident = await addMember(h, s, 'r@contacts.test', 'resident');
  committee = await addMember(h, s, 'c@contacts.test', 'committee');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('emergency contacts', () => {
  let id: string;
  it('are readable by every member and managed by the admin or committee', async () => {
    await as(resident.accessToken).post('', { category: 'security', name: 'Gate', phone: '98765 43210' }).expect(403);
    await as(guard.accessToken).post('', { category: 'security', name: 'Gate', phone: '98765 43210' }).expect(403);
    await admin().post('', { category: 'security', name: 'Gate', phone: 'call me' }).expect(400);
    await admin().post('', { category: 'bogus', name: 'Gate', phone: '108' }).expect(400);
    id = (await admin().post('', { category: 'security', name: 'Main gate security', phone: '+91 98765 43210', note: 'Open 24 hours' }).expect(201)).body.id;
    await as(committee.accessToken).post('', { category: 'maintenance', name: 'Lift service', phone: '080 2345 6789' }).expect(201);
    expect((await as(resident.accessToken).get('').expect(200)).body).toHaveLength(2);
    expect((await as(guard.accessToken).get('').expect(200)).body[0]).toMatchObject({ name: 'Main gate security', category: 'security' });
  });

  it('are listed with the most urgent category first', async () => {
    await admin().post('', { category: 'ambulance', name: 'Ambulance', phone: '108' }).expect(201);
    const cats = (await admin().get('').expect(200)).body.map((c: { category: string }) => c.category);
    expect(cats).toEqual(['security', 'ambulance', 'maintenance']);
  });

  it('can be edited and removed, and only in their own society', async () => {
    await as(resident.accessToken).patch(`/${id}`, { phone: '100' }).expect(403);
    await admin().patch(`/${id}`, { phone: '99999 11111', note: '' }).expect(204);
    await admin().patch(`/${id}`, { phone: 'x' }).expect(400);
    expect((await admin().get('').expect(200)).body.find((c: { id: string }) => c.id === id)).toMatchObject({ phone: '99999 11111', note: null });
    await as(other.accessToken, `/v1/societies/${other.id}/emergency-contacts`).del(`/${id}`).expect(404);
    await admin().del(`/${id}`).expect(204);
    await admin().del(`/${id}`).expect(404);
  });

  it('adds the national numbers once, without duplicating', async () => {
    const first = (await admin().post('/standard').expect(201)).body;
    expect(first.added).toBeGreaterThanOrEqual(3);
    expect((await admin().post('/standard').expect(201)).body.added).toBe(0);
    const phones = (await admin().get('').expect(200)).body.map((c: { phone: string }) => c.phone);
    expect(phones).toEqual(expect.arrayContaining(['100', '101', '108', '112']));
  });

  it('still takes the old profile field, and a profile save without it leaves contacts alone', async () => {
    const before = (await admin().get('').expect(200)).body.length;
    await h.http.put(`/v1/societies/${s.id}`).set(bearer(s.accessToken)).send({ address: '3 Road' }).expect(204);
    expect((await admin().get('').expect(200)).body).toHaveLength(before);
    const row = await adminQuery('SELECT count(*)::int AS n FROM emergency_contact WHERE society_id = $1', [s.id]);
    expect(row.rows[0].n).toBe(before);
  });
});
