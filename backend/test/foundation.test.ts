import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openApiDocument } from '../src/app.setup.js';
import { CONFIG, type Config } from '../src/config.js';
import { DatabaseService } from '../src/database/index.js';
import {
  accept, addMember, adminQuery, adminUrl, bearer, clearRateLimits, createOwner, createSociety,
  login, PASSWORD, startApp, tokenFrom, type Harness,
} from './helpers.js';

let h: Harness;
let owner: Awaited<ReturnType<typeof createOwner>>;
let ownerToken: string;
let a: Awaited<ReturnType<typeof createSociety>>;
let b: Awaited<ReturnType<typeof createSociety>>;
let residentOfA: { accessToken: string };

beforeAll(async () => {
  h = await startApp();
  owner = await createOwner(h, 'owner@platform.test');
  const response = await h.http
    .post('/v1/auth/login')
    .send({ email: owner.email, password: PASSWORD, code: owner.code() })
    .expect(200);
  ownerToken = response.body.accessToken;
  a = await createSociety(h, ownerToken, 'alpha');
  b = await createSociety(h, ownerToken, 'bravo');
  residentOfA = await addMember(h, a, 'only-here@alpha.test', 'resident');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('tenant isolation', () => {
  // Built from the API description, so new society routes are covered automatically.
  it('refuses another society on every society route', async () => {
    const paths = Object.entries(openApiDocument(h.app).paths).filter(([p]) => p.includes('{societyId}') && !p.startsWith('/v1/platform/')
      // Routes of a group's head are checked against the group, and answer 404 to anyone else (see community.test.ts).
      && !p.startsWith('/v1/me/groups/'));
    expect(paths.length).toBeGreaterThan(0);
    for (const [path, operations] of paths) {
      for (const method of Object.keys(operations) as ('get' | 'post' | 'patch' | 'put' | 'delete')[]) {
        const url = path.replace('{societyId}', b.id).replace(/\{\w+\}/g, randomUUID());
        // The admin of another society, a mere resident of it, and the platform owner without a society scope.
        for (const token of [a.accessToken, residentOfA.accessToken, ownerToken]) {
          const response = await h.http[method](url).set(bearer(token)).send({});
          expect(response.status, `${method.toUpperCase()} ${path}`).toBe(403);
        }
        const anonymous = await h.http[method](url).send({});
        expect(anonymous.status, `anonymous ${method.toUpperCase()} ${path}`).toBe(401);
      }
    }
  });

  it('keeps a resident to their own society, even when they know the ids of another society’s records', async () => {
    const asAdminB = (m: 'get' | 'post', p: string, body: object = {}) => h.http[m](`/v1/societies/${b.id}${p}`).set(bearer(b.accessToken)).send(body);
    const mineOfA = (m: 'get' | 'post' | 'put', p: string, body: object = {}) => h.http[m](`/v1/societies/${a.id}${p}`).set(bearer(residentOfA.accessToken)).send(body);
    const tower = (await asAdminB('post', '/towers', { name: 'B1' }).expect(201)).body.id;
    const flatB = (await asAdminB('post', '/flats', { towerId: tower, number: '1' }).expect(201)).body.id;
    const complaintB = (await asAdminB('post', '/complaints', { category: 'plumbing', title: 'Leak', description: 'Dripping tap in the kitchen' }).expect(201)).body.id;
    const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const eventB = (await asAdminB('post', '/events', { title: 'Bravo party', startsAt: inTwoDays }).expect(201)).body.id;
    const pollB = (await asAdminB('post', '/polls', { question: 'Paint?', options: ['Yes', 'No'], closesAt: inTwoDays }).expect(201)).body.id;

    // The URL says society A, the record belongs to society B: it does not exist as far as A can tell.
    await mineOfA('get', `/complaints/${complaintB}`).expect(404);
    await mineOfA('post', `/complaints/${complaintB}/comments`, { text: 'hello' }).expect(404);
    await mineOfA('put', `/events/${eventB}/rsvp`, {}).expect(404);
    await mineOfA('post', `/polls/${pollB}/vote`, { optionId: randomUUID() }).expect(404);
    // Naming society B's flat does not make it theirs.
    await mineOfA('post', '/my-visitors', { flatId: flatB, name: 'Sneaky', kind: 'guest', expectedOn: new Date().toISOString().slice(0, 10) }).expect(403);
    // And nothing of B's shows up in A's lists.
    expect(JSON.stringify((await mineOfA('get', '/events').expect(200)).body)).not.toContain('Bravo party');
    expect(JSON.stringify((await mineOfA('get', '/polls').expect(200)).body)).not.toContain('Paint?');
    expect((await mineOfA('get', '/my-complaints').expect(200)).body).toHaveLength(0);
    // The person's own account lists only the society they belong to.
    const me = (await h.http.get('/v1/me').set(bearer(residentOfA.accessToken)).expect(200)).body;
    expect(me.societies.map((x: { id: string }) => x.id)).toEqual([a.id]);
    expect(me.groups).toEqual([]);
  });

  it('cannot reach another society’s record through its own society URL', async () => {
    const members = await h.http.get(`/v1/societies/${b.id}/members`).set(bearer(b.accessToken)).expect(200);
    await h.http
      .delete(`/v1/societies/${a.id}/members/${members.body[0].id}`)
      .set(bearer(a.accessToken))
      .expect(404);
  });

  it('hides other societies’ rows in the database itself', async () => {
    const db = h.app.get(DatabaseService);
    // No WHERE clause: only row-level security limits these.
    const read = (scope: object) =>
      db.run(scope, async (tx) => ({
        societies: await tx.selectFrom('society').select('id').execute(),
        members: await tx.selectFrom('membership').select('society_id').execute(),
        audit: await tx.selectFrom('audit_log').select('society_id').execute(),
      }));
    const scoped = await read({ societyId: a.id });
    expect(scoped.societies.map((s) => s.id)).toEqual([a.id]);
    expect(new Set(scoped.members.map((m) => m.society_id))).toEqual(new Set([a.id]));
    expect(new Set(scoped.audit.map((r) => r.society_id))).toEqual(new Set([a.id]));
    expect(await read({})).toEqual({ societies: [], members: [], audit: [] });
  });

  it('blocks writes into another society, and deletes and audit edits', async () => {
    const db = h.app.get(DatabaseService);
    await expect(
      db.run({ societyId: a.id }, (tx) =>
        tx.insertInto('membership')
          .values({ society_id: b.id, user_id: randomUUID(), role: 'society_admin' })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      db.run({ societyId: a.id }, (tx) => tx.deleteFrom('membership').execute()),
    ).rejects.toThrow(/permission denied/);
    await expect(
      db.run({ platform: true }, (tx) => tx.updateTable('audit_log').set({ action: 'x' }).execute()),
    ).rejects.toThrow(/permission denied/);
    await expect(adminQuery("UPDATE audit_log SET action = 'x'")).rejects.toThrow(/append-only/);
  });

  it('refuses to start on a database role that bypasses isolation', async () => {
    const unsafe = new DatabaseService({ databaseUrl: adminUrl } as never);
    await expect(unsafe.onModuleInit()).rejects.toThrow(/row-level security/);
    await unsafe.onApplicationShutdown();
  });
});

describe('roles', () => {
  it('limits each role to its permissions', async () => {
    const treasurer = await addMember(h, a, 'treasurer@alpha.test', 'treasurer');
    const resident = await addMember(h, a, 'resident@alpha.test', 'resident');
    const base = `/v1/societies/${a.id}`;

    await h.http.get(`${base}/members`).set(bearer(treasurer.accessToken)).expect(200);
    await h.http.get(`${base}/audit-log`).set(bearer(treasurer.accessToken)).expect(403);
    await h.http.get(base).set(bearer(resident.accessToken)).expect(200);
    await h.http.get(`${base}/members`).set(bearer(resident.accessToken)).expect(403);
    await h.http
      .post(`${base}/invitations`)
      .set(bearer(resident.accessToken))
      .send({ email: 'x@alpha.test', name: 'X', role: 'society_admin' })
      .expect(403);
    await h.http.get('/v1/platform/societies').set(bearer(a.accessToken)).expect(403);
  });

  it('ends access as soon as a membership is removed', async () => {
    const guard = await addMember(h, a, 'guard@alpha.test', 'guard');
    const members = await h.http.get(`/v1/societies/${a.id}/members`).set(bearer(a.accessToken));
    const row = members.body.find((m: { email: string }) => m.email === 'guard@alpha.test');
    await h.http.delete(`/v1/societies/${a.id}/members/${row.id}`).set(bearer(a.accessToken)).expect(204);
    await h.http.get(`/v1/societies/${a.id}`).set(bearer(guard.accessToken)).expect(403);
  });

  it('keeps at least one admin', async () => {
    const members = await h.http.get(`/v1/societies/${b.id}/members`).set(bearer(b.accessToken));
    await h.http
      .delete(`/v1/societies/${b.id}/members/${members.body[0].id}`)
      .set(bearer(b.accessToken))
      .expect(409);
  });

  it('lets one person belong to two societies without changing their password', async () => {
    const email = 'two-flats@both.test';
    await addMember(h, a, email, 'resident');
    await h.http.post(`/v1/societies/${b.id}/invitations`).set(bearer(b.accessToken))
      .send({ email, name: 'Two', role: 'committee' }).expect(201);
    const token = tokenFrom(h.mailer, email);
    await h.http.post('/v1/auth/invitations/accept')
      .send({ token, password: 'a-different-password' }).expect(401);
    const tokens = await accept(h, email);
    const me = await h.http.get('/v1/me').set(bearer(tokens.accessToken)).expect(200);
    expect(me.body.societies.map((s: { name: string }) => s.name).sort()).toEqual(['alpha', 'bravo']);
  });
});

describe('invitations', () => {
  const invite = (email: string) =>
    h.http.post(`/v1/societies/${a.id}/invitations`).set(bearer(a.accessToken))
      .send({ email, name: 'Invitee', role: 'resident' }).expect(201);
  const use = (token: string) =>
    h.http.post('/v1/auth/invitations/accept').send({ token, password: PASSWORD });

  it('works once', async () => {
    await invite('once@alpha.test');
    const token = tokenFrom(h.mailer, 'once@alpha.test');
    await use(token).expect(204);
    await use(token).expect(400);
  });

  it('stops working when expired, revoked or replaced', async () => {
    await invite('old@alpha.test');
    const expired = tokenFrom(h.mailer, 'old@alpha.test');
    await adminQuery("UPDATE invitation SET expires_at = now() - interval '1 minute' WHERE email = 'old@alpha.test'");
    await use(expired).expect(400);

    const first = await invite('new@alpha.test');
    const replaced = tokenFrom(h.mailer, 'new@alpha.test');
    const second = await invite('new@alpha.test');
    await use(replaced).expect(400);
    await h.http.delete(`/v1/societies/${a.id}/invitations/${second.body.id}`)
      .set(bearer(a.accessToken)).expect(204);
    await use(tokenFrom(h.mailer, 'new@alpha.test')).expect(400);
    expect(first.body.id).not.toBe(second.body.id);
  });
});

describe('sign-in and sessions', () => {
  it('requires a fresh second-factor code from the platform owner', async () => {
    const other = await createOwner(h, 'second@platform.test');
    const attempt = (code?: string) =>
      h.http.post('/v1/auth/login').send({ email: other.email, password: PASSWORD, code });
    await attempt().expect(401);
    const code = other.code();
    await attempt(code).expect(200);
    await attempt(code).expect(401);
  });

  it('accepts the fixed development code only for the sample owner', async () => {
    const config = h.app.get<Config>(CONFIG);
    const sample = await createOwner(h, 'owner@societyhub.test');
    const real = await createOwner(h, 'real@platform.test');
    const attempt = (email: string, code: string) =>
      h.http.post('/v1/auth/login').send({ email, password: PASSWORD, code });
    // Unset outside development, so the code means nothing here.
    expect(config.devOwnerCode).toBeUndefined();
    const fixed = [sample.code(), real.code()].includes('000000') ? '111111' : '000000';
    await attempt(sample.email, fixed).expect(401);
    config.devOwnerCode = fixed;
    try {
      await attempt(sample.email, fixed).expect(200);
      await attempt(sample.email, fixed).expect(200);
      await attempt(real.email, fixed).expect(401);
    } finally {
      config.devOwnerCode = undefined;
    }
  });

  it('does not reveal whether an account exists', async () => {
    const wrong = await h.http.post('/v1/auth/login').send({ email: a.email, password: 'nope' }).expect(401);
    const unknown = await h.http.post('/v1/auth/login').send({ email: 'no@one.test', password: 'nope' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    await h.http.post('/v1/auth/password/forgot').send({ email: 'no@one.test' }).expect(202);
    expect(h.mailer.sent.some((m) => m.to === 'no@one.test')).toBe(false);
  });

  it('rate-limits password guessing', async () => {
    const guess = () => h.http.post('/v1/auth/login').send({ email: 'target@alpha.test', password: 'guess' });
    for (let i = 0; i < 10; i++) await guess().expect(401);
    await guess().expect(429);
  });

  it('rotates refresh tokens and ends the session if an old one is replayed', async () => {
    const first = await login(h, a.email);
    const refresh = (refreshToken: string) => h.http.post('/v1/auth/refresh').send({ refreshToken });
    const second = (await refresh(first.refreshToken).expect(200)).body;
    await refresh(first.refreshToken).expect(401);
    await refresh(second.refreshToken).expect(401);
    await h.http.get('/v1/me').set(bearer(second.accessToken)).expect(401);
  });

  it('signs out immediately', async () => {
    const tokens = await login(h, a.email);
    await h.http.post('/v1/auth/logout').set(bearer(tokens.accessToken)).expect(204);
    await h.http.get('/v1/me').set(bearer(tokens.accessToken)).expect(401);
  });

  it('resets a password once and signs out other sessions', async () => {
    const email = 'forgetful@alpha.test';
    const before = await addMember(h, a, email, 'resident');
    await h.http.post('/v1/auth/password/forgot').send({ email }).expect(202);
    const token = tokenFrom(h.mailer, email);
    const reset = () => h.http.post('/v1/auth/password/reset').send({ token, password: 'brand-new-password' });
    await reset().expect(204);
    await reset().expect(400);
    await h.http.get('/v1/me').set(bearer(before.accessToken)).expect(401);
    await login(h, email, 'brand-new-password');
  });
});

describe('API behaviour', () => {
  it('rejects unknown fields in one error shape', async () => {
    const response = await h.http.post('/v1/auth/login')
      .send({ email: a.email, password: PASSWORD, isPlatformOwner: true }).expect(400);
    expect(response.body.error.code).toBe('bad_request');
    expect(response.body.error.details).toContain('property isPlatformOwner should not exist');
  });

  it('records who did what', async () => {
    const log = await h.http.get(`/v1/societies/${a.id}/audit-log`).set(bearer(a.accessToken)).expect(200);
    const actions = log.body.map((entry: { action: string }) => entry.action);
    expect(log.body.every((entry: { actor_name: string }) => entry.actor_name)).toBe(true);
    expect(actions).toEqual(expect.arrayContaining(['society.created', 'invitation.created', 'invitation.accepted', 'membership.ended']));
  });
});
