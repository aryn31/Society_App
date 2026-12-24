import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let owner: string;
let a: Awaited<ReturnType<typeof createSociety>>;
let b: Awaited<ReturnType<typeof createSociety>>;
let resident: { accessToken: string };

const asOwner = (m: 'get' | 'post', p: string, body: object = {}) => h.http[m](`/v1/platform/support${p}`).set(bearer(owner)).send(body);
const mine = (s: { id: string; accessToken: string }, m: 'get' | 'post', p: string, body: object = {}) => h.http[m](`/v1/societies/${s.id}/support${p}`).set(bearer(s.accessToken)).send(body);

beforeAll(async () => {
  h = await startApp();
  const o = await createOwner(h, 'owner@support.test');
  owner = (await h.http.post('/v1/auth/login').send({ email: o.email, password: PASSWORD, code: o.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  a = await createSociety(h, owner, 'support-a');
  b = await createSociety(h, owner, 'support-b');
  resident = await addMember(h, a, 'r@support.test', 'resident');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('support requests', () => {
  let id: string;
  it('are raised by the society admin only', async () => {
    await h.http.post(`/v1/societies/${a.id}/support`).set(bearer(resident.accessToken)).send({ subject: 'Hi', body: 'x' }).expect(403);
    await mine(a, 'post', '', { subject: 'Hi' }).expect(400);
    const made = (await mine(a, 'post', '', { subject: 'Cannot add flats', body: 'The import fails' }).expect(201)).body;
    id = made.id;
    expect(made.number).toBeGreaterThan(0);
    await mine(b, 'post', '', { subject: 'Other society', body: 'x' }).expect(201);
  });

  it('keeps each society to its own, while the platform sees all', async () => {
    expect((await mine(a, 'get', '').expect(200)).body).toHaveLength(1);
    await mine(b, 'get', `/${id}`).expect(404);
    await mine(b, 'post', `/${id}/reply`, { body: 'x' }).expect(404);
    const all = (await asOwner('get', '').expect(200)).body;
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(all.map((t: { society_name: string }) => t.society_name)).toContain('support-b');
    await h.http.get('/v1/platform/support').set(bearer(a.accessToken)).expect(403);
  });

  it('is answered by the platform, who tells the admin, and can be replied to again', async () => {
    await asOwner('post', `/${id}/reply`, { body: 'Please send the file.' }).expect(204);
    await mine(a, 'post', `/${id}/reply`, { body: 'Sent.' }).expect(204);
    const t = (await mine(a, 'get', `/${id}`).expect(200)).body;
    expect(t.messages.map((m: { from_platform: boolean }) => m.from_platform)).toEqual([false, true, false]);
    expect(JSON.stringify((await h.http.get(`/v1/societies/${a.id}/notifications`).set(bearer(a.accessToken)).expect(200)).body)).toContain('Support replied');
  });

  it('closes once and then takes no replies', async () => {
    await asOwner('post', `/${id}/close`).expect(204);
    await asOwner('post', `/${id}/close`).expect(409);
    await mine(a, 'post', `/${id}/reply`, { body: 'more' }).expect(409);
    expect((await asOwner('get', '?status=open').expect(200)).body.some((t: { id: string }) => t.id === id)).toBe(false);
    expect((await mine(a, 'get', '?status=closed').expect(200)).body).toHaveLength(1);
  });
});
