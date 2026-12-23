import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NotificationsService } from '../src/notifications/index.js';
import {
  addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness,
} from './helpers.js';

let h: Harness;
let ownerToken: string;
let s: Awaited<ReturnType<typeof createSociety>>;
let resident: { accessToken: string };
let guard: { accessToken: string };
let base: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
});
const admin = () => as(s.accessToken);

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@community.test');
  ownerToken = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, ownerToken, 'community-one');
  base = `/v1/societies/${s.id}`;
  resident = await addMember(h, s, 'res@community.test', 'resident');
  guard = await addMember(h, s, 'guard@community.test', 'guard');
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('clubhouse bookings', () => {
  const slot = { title: 'Birthday', date: '2099-01-10', start: '18:00', end: '21:00', guests: 40 };
  let id: string;

  it('lets a resident request, and only a manager approve', async () => {
    id = (await as(resident.accessToken).post('/bookings', slot).expect(201)).body.id;
    await as(resident.accessToken).post(`/bookings/${id}/decision`, { decision: 'approved' }).expect(403);
    await admin().get('/bookings').expect(200).expect((r) => expect(r.body).toHaveLength(1));
    await as(resident.accessToken).get('/bookings').expect(403);
    await as(resident.accessToken).get('/my-bookings').expect(200).expect((r) => expect(r.body).toHaveLength(1));
    await admin().post(`/bookings/${id}/decision`, { decision: 'approved' }).expect(204);
    await h.app.get(NotificationsService).deliverEmails();
    expect(h.mailer.sent.findLast((m) => m.to === 'res@community.test')?.subject).toContain('approved');
  });

  it('refuses overlapping approved slots and bad times', async () => {
    await as(resident.accessToken).post('/bookings', { ...slot, start: '20:00', end: '22:00' }).expect(409);
    await as(resident.accessToken).post('/bookings', { ...slot, start: '21:00', end: '23:00' }).expect(201);
    await as(resident.accessToken).post('/bookings', { ...slot, start: '22:00', end: '20:00' }).expect(400);
    await as(resident.accessToken).post('/bookings', { ...slot, date: '2000-01-01' }).expect(400);
  });

  it('lets the person who booked cancel, and nobody else', async () => {
    const mine = (await as(resident.accessToken).post('/bookings', { ...slot, date: '2099-02-02' }).expect(201)).body.id;
    await as(guard.accessToken).get('/clubhouse/calendar').expect(200);
    await h.http.delete(`${base}/bookings/${mine}`).set(bearer(guard.accessToken)).expect(404);
    await h.http.delete(`${base}/bookings/${mine}`).set(bearer(resident.accessToken)).expect(204);
  });
});

describe('blacklist', () => {
  it('is visible to guards but changed only by admin or committee', async () => {
    const entry = { kind: 'visitor', name: 'Rude Visitor', phone: '99999 11111', reason: 'Abused the guard' };
    await as(guard.accessToken).post('/blacklist', entry).expect(403);
    await as(resident.accessToken).get('/blacklist').expect(403);
    const { id } = (await admin().post('/blacklist', entry).expect(201)).body;
    await as(guard.accessToken).get('/blacklist?search=rude').expect(200).expect((r) => expect(r.body).toHaveLength(1));
    await admin().post(`/blacklist/${id}/lift`, { note: 'Apologised' }).expect(204);
    await admin().post(`/blacklist/${id}/lift`, {}).expect(409);
    await admin().get('/blacklist').expect(200).expect((r) => expect(r.body).toHaveLength(0));
    await admin().get('/blacklist?show=lifted').expect(200).expect((r) => expect(r.body).toHaveLength(1));
  });
});

describe('members filter, lookup and audit split', () => {
  it('filters members by role and name', async () => {
    await admin().get('/members?role=guard').expect(200).expect((r) => {
      expect(r.body).toHaveLength(1);
      expect(r.body[0].role).toBe('guard');
    });
    await admin().get('/members?search=res@').expect(200).expect((r) => expect(r.body).toHaveLength(1));
  });

  it('finds people and vehicles for a guard, and shows owner or rented', async () => {
    const { id: towerId } = (await admin().post('/towers', { name: 'A' }).expect(201)).body;
    const { id: flatId } = (await admin().post('/flats', { towerId, number: '101' }).expect(201)).body;
    await admin().post(`/flats/${flatId}/residents`, { name: 'Asha Rao', relation: 'owner', phone: '98765 43210' }).expect(201);
    await admin().post(`/flats/${flatId}/vehicles`, { number: 'MH12AB1234', kind: 'car' }).expect(201);
    await admin().get('/flats?living=owner').expect((r) => expect(r.body).toHaveLength(1));
    await admin().get('/flats?living=rented').expect((r) => expect(r.body).toHaveLength(0));
    await admin().post(`/flats/${flatId}/residents`, { name: 'Tina Tenant', relation: 'tenant' }).expect(201);
    await admin().get('/flats?living=rented').expect((r) => expect(r.body[0].living).toBe('rented'));
    await as(guard.accessToken).get('/lookup?search=asha').expect(200).expect((r) => expect(r.body.people[0].blacklisted).toBe(false));
    const black = (await admin().post('/blacklist', { kind: 'resident', name: 'Someone', phone: '+91 98765 43210', vehicleNumber: 'mh 12 ab 1234', reason: 'Test' }).expect(201)).body.id;
    await as(guard.accessToken).get('/lookup?search=asha').expect((r) => expect(r.body.people[0].blacklisted).toBe(true));
    await as(guard.accessToken).get('/lookup?search=mh12').expect((r) => expect(r.body.vehicles[0].blacklisted).toBe(true));
    await admin().post(`/blacklist/${black}/lift`, {}).expect(204);
    await as(guard.accessToken).get('/lookup?search=asha').expect((r) => expect(r.body.people[0].blacklisted).toBe(false));
    await as(guard.accessToken).get('/lookup?search=mh12').expect(200).expect((r) => expect(r.body.vehicles).toHaveLength(1));
    await as(resident.accessToken).get('/lookup?search=asha').expect(403);
    await as(guard.accessToken).get('/vehicles').expect(200).expect((r) => expect(r.body).toHaveLength(1));
  });

  it('keeps admin actions apart from everyone else’s', async () => {
    const adminLog = (await admin().get('/audit-log?kind=admin').expect(200)).body;
    const otherLog = (await admin().get('/audit-log?kind=other').expect(200)).body;
    expect(adminLog.some((e: { action: string }) => e.action === 'blacklist.added')).toBe(true);
    expect(adminLog.some((e: { action: string }) => e.action === 'booking.requested')).toBe(false);
    expect(otherLog.some((e: { action: string }) => e.action === 'booking.requested')).toBe(true);
    expect(otherLog.some((e: { action: string }) => e.action === 'blacklist.added')).toBe(false);
  });
});

describe('groups of societies', () => {
  it('lets the platform owner group societies', async () => {
    const owner = (p: string) => h.http.get(`/v1/platform${p}`).set(bearer(ownerToken));
    await h.http.post('/v1/platform/groups').set(bearer(s.accessToken)).send({ name: 'X' }).expect(403);
    const { id } = (await h.http.post('/v1/platform/groups').set(bearer(ownerToken)).send({ name: 'Green Group' }).expect(201)).body;
    await h.http.post('/v1/platform/groups').set(bearer(ownerToken)).send({ name: 'green group' }).expect(409);
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: id }).expect(204);
    await owner('/groups').expect((r) => expect(r.body[0].societies).toHaveLength(1));
    await h.http.delete(`/v1/platform/groups/${id}`).set(bearer(ownerToken)).expect(409);
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: null }).expect(204);
    await h.http.delete(`/v1/platform/groups/${id}`).set(bearer(ownerToken)).expect(204);
  });

  it('lets a group manager see the group overview and nothing else', async () => {
    const { id } = (await h.http.post('/v1/platform/groups').set(bearer(ownerToken)).send({ name: 'Managed' }).expect(201)).body;
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: id }).expect(204);
    await h.http.post(`/v1/platform/groups/${id}/managers`).set(bearer(ownerToken)).send({ email: 'nobody@x.test' }).expect(404);
    await h.http.post(`/v1/platform/groups/${id}/managers`).set(bearer(ownerToken)).send({ email: 'res@community.test' }).expect(204);
    const me = await h.http.get('/v1/me').set(bearer(resident.accessToken)).expect(200);
    expect(me.body.groups).toEqual([{ id, name: 'Managed', societies: [{ id: s.id, name: 'community-one', status: expect.any(String) }] }]);
    const overview = await h.http.get(`/v1/me/groups/${id}`).set(bearer(resident.accessToken)).expect(200);
    expect(overview.body.societies[0]).toMatchObject({ name: 'community-one', flats: 1 });
    await h.http.get(`/v1/me/groups/${id}`).set(bearer(guard.accessToken)).expect(404);
    await h.http.post('/v1/platform/groups').set(bearer(resident.accessToken)).send({ name: 'Y' }).expect(403);
    const userId = me.body.id;
    await h.http.delete(`/v1/platform/groups/${id}/managers/${userId}`).set(bearer(ownerToken)).expect(204);
    await h.http.get(`/v1/me/groups/${id}`).set(bearer(resident.accessToken)).expect(404);
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: null }).expect(204);
  });

  it('lets a group manager look into the societies of the group, read-only', async () => {
    const elsewhere = await createSociety(h, ownerToken, 'community-elsewhere');
    const manager = await addMember(h, elsewhere, 'gm@community.test', 'resident');
    const { id } = (await h.http.post('/v1/platform/groups').set(bearer(ownerToken)).send({ name: 'Viewing' }).expect(201)).body;
    const asManager = as(manager.accessToken);
    // Before being made a manager: nothing.
    await asManager.get('/flats').expect(403);
    await asManager.get('').expect(403);

    const raised = (await as(resident.accessToken).post('/complaints', { category: 'plumbing', title: 'Leak', description: 'Dripping tap in the kitchen' }).expect(201)).body.id;
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: id }).expect(204);
    await asManager.get('/flats').expect(403); // grouped, but not yet a manager
    await h.http.post(`/v1/platform/groups/${id}/managers`).set(bearer(ownerToken)).send({ email: 'gm@community.test' }).expect(204);

    // Reads work.
    await asManager.get('').expect(200).expect((r) => expect(r.body.name).toBe('community-one'));
    await asManager.get('/flats').expect(200);
    await asManager.get('/members').expect(200);
    await asManager.get('/billing/summary?period=2099-01').expect(200);
    await asManager.get('/dashboard').expect(200);
    await asManager.get('/complaints').expect(200).expect((r) => expect(r.body.length ?? r.body.rows?.length).toBeGreaterThan(0));
    await asManager.get(`/complaints/${raised}`).expect(200).expect((r) => {
      expect(r.body.title).toBe('Leak');
      expect(r.body.can_manage).toBe(false);
      expect(r.body.can_work).toBe(false);
    });
    await asManager.get('/notices').expect(200);

    // Nothing can be changed, and what is not on the list stays closed.
    await asManager.post('/towers', { name: 'Z' }).expect(403);
    await asManager.post('/complaints', { category: 'plumbing', title: 'Mine', description: 'Should not be allowed' }).expect(403);
    await asManager.post(`/complaints/${raised}/comments`, { body: 'hello' }).expect(403);
    await asManager.post('/notices', { kind: 'notice', title: 'T', body: 'B', audience: 'all' }).expect(403);
    await asManager.get('/audit-log').expect(403);
    await asManager.get('/billing/payment-account').expect(403);
    await asManager.get('/join-code').expect(403);

    // A society outside the group is closed to them.
    const third = await createSociety(h, ownerToken, 'community-third');
    await h.http.get(`/v1/societies/${third.id}/flats`).set(bearer(manager.accessToken)).expect(403);

    // Removed from the group, the access ends.
    await h.http.put(`/v1/platform/societies/${s.id}/group`).set(bearer(ownerToken)).send({ groupId: null }).expect(204);
    await asManager.get('/flats').expect(403);
  });
});
