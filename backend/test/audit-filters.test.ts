import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let owner: string;
let a: Awaited<ReturnType<typeof createSociety>>;
let b: Awaited<ReturnType<typeof createSociety>>;
let committee: { accessToken: string };
let base: string;

const log = (q = '') => h.http.get(`${base}/audit-log${q}`).set(bearer(a.accessToken));
const today = () => new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  h = await startApp();
  const o = await createOwner(h, 'owner@auditf.test');
  owner = (await h.http.post('/v1/auth/login').send({ email: o.email, password: PASSWORD, code: o.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  a = await createSociety(h, owner, 'audit-a');
  b = await createSociety(h, owner, 'audit-b');
  base = `/v1/societies/${a.id}`;
  committee = await addMember(h, a, 'c@auditf.test', 'committee');
  const tower = (await h.http.post(`${base}/towers`).set(bearer(a.accessToken)).send({ name: 'Zeta' }).expect(201)).body.id;
  await h.http.post(`${base}/flats`).set(bearer(a.accessToken)).send({ towerId: tower, number: '101' }).expect(201);
  await h.http.post(`${base}/emergency-contacts`).set(bearer(committee.accessToken)).send({ category: 'police', name: 'Police', phone: '100' }).expect(201);
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('audit log filters', () => {
  it('filter by action and by kind of record', async () => {
    const byAction = (await log('?action=flat.created').expect(200)).body;
    expect(byAction).toHaveLength(1);
    expect(byAction.every((e: { action: string }) => e.action === 'flat.created')).toBe(true);
    const byEntity = (await log('?entityType=tower').expect(200)).body;
    expect(byEntity.length).toBeGreaterThan(0);
    expect(byEntity.every((e: { entity_type: string }) => e.entity_type === 'tower')).toBe(true);
    expect((await log('?action=nothing.here').expect(200)).body).toHaveLength(0);
  });

  it('filter by person', async () => {
    const all = (await log().expect(200)).body;
    const committeeEntries = (await log('?kind=other').expect(200)).body;
    expect(committeeEntries.length).toBeGreaterThan(0);
    const who = committeeEntries[0];
    const mine = (await log(`?actorId=${who.actor_user_id}`).expect(200)).body;
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.length).toBeLessThan(all.length);
    expect(mine.every((e: { actor_name: string }) => e.actor_name === who.actor_name)).toBe(true);
  });

  it('filter by date, inclusive on both ends', async () => {
    expect((await log(`?from=${today()}&to=${today()}`).expect(200)).body.length).toBeGreaterThan(0);
    expect((await log('?to=2000-01-01').expect(200)).body).toHaveLength(0);
    expect((await log('?from=2999-01-01').expect(200)).body).toHaveLength(0);
    await log('?from=yesterday').expect(400);
  });

  it('search the details, treating % and _ as plain characters', async () => {
    expect((await log('?search=zeta').expect(200)).body.length).toBeGreaterThan(0);
    expect((await log('?search=%25').expect(200)).body).toHaveLength(0);
    expect((await log('?search=flat.cre').expect(200)).body.length).toBeGreaterThan(0);
  });

  it('combine with the admin and other tabs', async () => {
    const both = (await log('?kind=other&action=contact.added').expect(200)).body;
    expect(both).toHaveLength(1);
    expect((await log('?kind=admin&action=contact.added').expect(200)).body).toHaveLength(0);
  });

  it('offer only values that exist, with names, and only to admins', async () => {
    const f = (await h.http.get(`${base}/audit-log/filters`).set(bearer(a.accessToken)).expect(200)).body;
    expect(f.actions).toEqual(expect.arrayContaining(['flat.created', 'contact.added']));
    expect(f.entityTypes).toEqual(expect.arrayContaining(['tower', 'flat']));
    expect(f.actors.length).toBeGreaterThan(1);
    expect(f.societies).toEqual([]);
    const other = (await h.http.get(`${base}/audit-log/filters?kind=other`).set(bearer(a.accessToken)).expect(200)).body;
    expect(other.actions).toContain('contact.added');
    expect(other.actions).not.toContain('flat.created');
    await h.http.get(`${base}/audit-log/filters`).set(bearer(committee.accessToken)).expect(403);
  });

  it('can narrow the platform log to one society', async () => {
    const all = (await h.http.get('/v1/platform/audit-log').set(bearer(owner)).expect(200)).body;
    const only = (await h.http.get(`/v1/platform/audit-log?societyId=${b.id}`).set(bearer(owner)).expect(200)).body;
    expect(only.length).toBeGreaterThan(0);
    expect(only.length).toBeLessThan(all.length);
    const f = (await h.http.get('/v1/platform/audit-log/filters').set(bearer(owner)).expect(200)).body;
    expect(f.societies.map((s: { name: string }) => s.name)).toEqual(expect.arrayContaining(['audit-a', 'audit-b']));
    await h.http.get('/v1/platform/audit-log/filters').set(bearer(a.accessToken)).expect(403);
  });
});
