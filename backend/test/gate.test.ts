import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, adminQuery, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let resident: { accessToken: string };
let neighbour: { accessToken: string };
let guard: { accessToken: string };
let base: string;
let flatId: string;
let otherFlatId: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
  delete: (p: string) => h.http.delete(base + p).set(bearer(token)),
});
const admin = () => as(s.accessToken);
const today = () => new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@gate.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'gate-one');
  base = `/v1/societies/${s.id}`;
  resident = await addMember(h, s, 'res@gate.test', 'resident');
  neighbour = await addMember(h, s, 'nei@gate.test', 'resident');
  guard = await addMember(h, s, 'grd@gate.test', 'guard');
  const { id: towerId } = (await admin().post('/towers', { name: 'A' }).expect(201)).body;
  flatId = (await admin().post('/flats', { towerId, number: '101' }).expect(201)).body.id;
  otherFlatId = (await admin().post('/flats', { towerId, number: '102' }).expect(201)).body.id;
  await admin().post(`/flats/${flatId}/residents`, { name: 'Res', relation: 'owner', email: 'res@gate.test' }).expect(201);
  await admin().post(`/flats/${otherFlatId}/residents`, { name: 'Nei', relation: 'owner', email: 'nei@gate.test' }).expect(201);
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('expected visitors', () => {
  it('lets a resident announce a visitor only for their own flat', async () => {
    await as(resident.accessToken).post('/my-visitors', { flatId: otherFlatId, name: 'X', kind: 'guest', expectedOn: today() }).expect(403);
    await as(guard.accessToken).post('/visitors/check-in', { code: '123456' }).expect(404);
    await as(resident.accessToken).post('/visitors/check-in', { code: '123456' }).expect(403);
  });

  it('checks in by code, once, and records the exit', async () => {
    const made = (await as(resident.accessToken).post('/my-visitors', { flatId, name: 'Uncle', kind: 'guest', expectedOn: today() }).expect(201)).body;
    expect(made.code).toMatch(/^\d{6}$/);
    await as(guard.accessToken).post('/visitors/check-in', { code: made.code }).expect(201);
    await as(guard.accessToken).post('/visitors/check-in', { code: made.code }).expect(404);
    await as(guard.accessToken).post(`/visitors/${made.id}/exit`).expect(204);
    await as(guard.accessToken).post(`/visitors/${made.id}/exit`).expect(409);
    const log = (await as(guard.accessToken).get('/visitors?status=left').expect(200)).body;
    expect(log).toHaveLength(1);
    expect(log[0].entered_at).toBeTruthy();
    expect(log[0].left_at).toBeTruthy();
  });

  it('refuses a code for another day and drops the code when cancelled', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10);
    const later = (await as(resident.accessToken).post('/my-visitors', { flatId, name: 'Later', kind: 'guest', expectedOn: tomorrow }).expect(201)).body;
    await as(guard.accessToken).post('/visitors/check-in', { code: later.code }).expect(400);
    await as(resident.accessToken).post(`/my-visitors/${later.id}/cancel`).expect(204);
    await as(guard.accessToken).post('/visitors/check-in', { code: later.code }).expect(404);
  });
});

describe('walk-ins', () => {
  it('gives the guard a flat list', async () => {
    expect((await as(guard.accessToken).get('/gate/flats').expect(200)).body).toHaveLength(2);
    await as(resident.accessToken).get('/gate/flats').expect(403);
    await as(resident.accessToken).post(`/my-flats/${flatId}/helpers`, { name: 'Lata', jobTitle: 'Maid' }).expect(201);
    expect((await as(guard.accessToken).get('/gate/helpers').expect(200)).body).toMatchObject([{ name: 'Lata', job_title: 'Maid', flat_number: '101' }]);
    await as(resident.accessToken).get('/gate/helpers').expect(403);
  });

  it('waits for the flat, and only that flat decides', async () => {
    const w = (await as(guard.accessToken).post('/visitors', { flatId, name: 'Courier', kind: 'delivery' }).expect(201)).body;
    await as(guard.accessToken).post(`/visitors/${w.id}/enter`).expect(409);
    await as(neighbour.accessToken).post(`/my-visitors/${w.id}/decision`, { approve: true }).expect(403);
    await as(resident.accessToken).post(`/my-visitors/${w.id}/decision`, { approve: true }).expect(204);
    await as(resident.accessToken).post(`/my-visitors/${w.id}/decision`, { approve: false }).expect(409);
    await as(guard.accessToken).post(`/visitors/${w.id}/enter`).expect(204);
    const inbox = (await as(resident.accessToken).get('/notifications').expect(200)).body;
    expect(JSON.stringify(inbox)).toContain('Courier is at the gate');
  });

  it('shows residents only their own flat\'s visitors, and nothing of the log', async () => {
    const mine = (await as(neighbour.accessToken).get('/my-visitors').expect(200)).body;
    expect(mine).toHaveLength(0);
    await as(resident.accessToken).get('/visitors').expect(403);
  });

  it('turns away a blacklisted person', async () => {
    await admin().post('/blacklist', { kind: 'visitor', name: 'Bad Actor', phone: '9999900000', reason: 'Theft' }).expect(201);
    await as(guard.accessToken).post('/visitors', { flatId, name: 'Someone', phone: '9999900000', kind: 'guest' }).expect(403);
  });
});

describe('parking', () => {
  let slotId: string;
  let vehicleId: string;
  let otherVehicleId: string;
  let visitorId: string;

  it('assigns a vehicle only from the slot\'s own flat, one slot per vehicle', async () => {
    slotId = (await admin().post(`/flats/${flatId}/parking-slots`, { number: 'P-1' }).expect(201)).body.id;
    const second = (await admin().post(`/flats/${flatId}/parking-slots`, { number: 'P-2' }).expect(201)).body.id;
    vehicleId = (await admin().post(`/flats/${flatId}/vehicles`, { number: 'MH12AB0001', kind: 'car' }).expect(201)).body.id;
    otherVehicleId = (await admin().post(`/flats/${otherFlatId}/vehicles`, { number: 'MH12AB0002', kind: 'car' }).expect(201)).body.id;
    await as(guard.accessToken).post(`/parking/${slotId}/vehicle`, { vehicleId }).expect(403);
    await admin().post(`/parking/${slotId}/vehicle`, { vehicleId: otherVehicleId }).expect(400);
    await admin().post(`/parking/${slotId}/vehicle`, { vehicleId }).expect(204);
    await admin().post(`/parking/${second}/vehicle`, { vehicleId }).expect(409);
    const view = (await as(guard.accessToken).get('/parking').expect(200)).body;
    expect(view.slots.find((s: { id: string }) => s.id === slotId).vehicle_number).toBe('MH12AB0001');
    await as(resident.accessToken).get('/parking').expect(403);
    await admin().post(`/parking/${slotId}/vehicle`, {}).expect(204);
  });

  it('gives an inside visitor a free visitor slot, one visitor per slot', async () => {
    const v1 = (await admin().post('/visitor-slots', { number: 'V-1' }).expect(201)).body.id;
    await admin().post('/visitor-slots', { number: 'v-1' }).expect(409);
    const a = (await as(resident.accessToken).post('/my-visitors', { flatId, name: 'Park A', kind: 'guest', expectedOn: today() }).expect(201)).body;
    const b = (await as(resident.accessToken).post('/my-visitors', { flatId, name: 'Park B', kind: 'guest', expectedOn: today() }).expect(201)).body;
    visitorId = a.id;
    await as(guard.accessToken).post(`/visitors/${a.id}/slot`, { slotId: v1 }).expect(409);
    await as(guard.accessToken).post('/visitors/check-in', { code: a.code }).expect(201);
    await as(guard.accessToken).post('/visitors/check-in', { code: b.code }).expect(201);
    await as(guard.accessToken).post(`/visitors/${a.id}/slot`, { slotId: v1 }).expect(204);
    await as(guard.accessToken).post(`/visitors/${b.id}/slot`, { slotId: v1 }).expect(409);
    await admin().delete(`/visitor-slots/${v1}`).expect(409);
    const slots = (await admin().get('/parking').expect(200)).body.visitorSlots;
    expect(slots[0].visitor_name).toBe('Park A');
    await as(guard.accessToken).post(`/visitors/${a.id}/exit`).expect(204);
    await as(guard.accessToken).post(`/visitors/${b.id}/slot`, { slotId: v1 }).expect(204);
  });
});

describe('residents and the gate use vehicles', () => {
  it('lets a resident park their own vehicle in their own slot only', async () => {
    const mine = (await admin().get(`/flats/${flatId}`).expect(200)).body;
    const slot = mine.parking_slots[0].id;
    const vehicle = mine.vehicles[0].id;
    await as(neighbour.accessToken).post(`/my-parking/${slot}/vehicle`, { vehicleId: vehicle }).expect(403);
    await as(resident.accessToken).post(`/my-parking/${slot}/vehicle`, { vehicleId: vehicle }).expect(204);
    const flat = (await as(resident.accessToken).get('/my-flats').expect(200)).body[0];
    expect(flat.parking_slots.find((s: { id: string }) => s.id === slot).vehicle_id).toBe(vehicle);
  });

  it('tells the guard who a vehicle belongs to, ignoring spaces and dashes', async () => {
    const hit = (await as(guard.accessToken).get('/gate/vehicle?number=mh12-ab 0001').expect(200)).body;
    expect(hit.resident).toHaveLength(1);
    expect(hit.resident[0].slot_number).toBe('P-1');
    await as(guard.accessToken).post('/visitors', { flatId, name: 'Driver', kind: 'cab', vehicleNumber: 'KA01ZZ9999' }).expect(201);
    expect((await as(guard.accessToken).get('/gate/vehicle?number=KA01ZZ9999').expect(200)).body.expected[0].name).toBe('Driver');
    await admin().post('/blacklist', { kind: 'other', name: 'Bad Van', vehicleNumber: 'DL01AA0001', reason: 'x' }).expect(201);
    expect((await as(guard.accessToken).get('/gate/vehicle?number=DL01AA0001').expect(200)).body.blacklisted).toHaveLength(1);
    await as(guard.accessToken).get('/gate/vehicle?number=ab').expect(400);
    await as(resident.accessToken).get('/gate/vehicle?number=MH12AB0001').expect(403);
  });
});

describe('the guard desk', () => {
  it('shows who is waiting, approved, inside and expected today, for guards only', async () => {
    await as(resident.accessToken).get('/gate/desk').expect(403);
    await adminQuery(`UPDATE occupancy SET phone = '98765 00000' WHERE email = 'res@gate.test'`);
    const fresh = (await as(guard.accessToken).post('/visitors', { flatId, name: 'Desk Waiter', kind: 'guest' }).expect(201)).body.id;
    const old = (await as(guard.accessToken).post('/visitors', { flatId, name: 'Desk Old', kind: 'delivery' }).expect(201)).body.id;
    await adminQuery(`UPDATE visitor SET created_at = now() - interval '5 minutes' WHERE id = $1`, [old]);
    const expected = (await as(resident.accessToken).post('/my-visitors', { flatId, name: 'Desk Expected', kind: 'guest', expectedOn: today() }).expect(201)).body;

    const desk = (await as(guard.accessToken).get('/gate/desk').expect(200)).body;
    const byName = (name: string) => desk.waiting.find((w: { name: string }) => w.name === name);
    expect(byName('Desk Waiter')).toMatchObject({ unanswered: false, waiting_minutes: 0 });
    expect(byName('Desk Old')).toMatchObject({ unanswered: true });
    expect(byName('Desk Old').waiting_minutes).toBeGreaterThanOrEqual(5);
    expect(byName('Desk Old').flat_phones).toEqual([{ name: 'Res', phone: '98765 00000' }]);
    // The oldest is listed first, so the longest wait is on top.
    expect(desk.waiting.findIndex((w: { name: string }) => w.name === 'Desk Old')).toBeLessThan(desk.waiting.findIndex((w: { name: string }) => w.name === 'Desk Waiter'));
    expect(desk.expected_today.map((v: { name: string }) => v.name)).toContain('Desk Expected');
    // A guard never sees the code that a visitor must present.
    expect(JSON.stringify(desk)).not.toContain(expected.code);

    await as(resident.accessToken).post(`/my-visitors/${fresh}/decision`, { approve: true }).expect(204);
    await as(resident.accessToken).post(`/my-visitors/${old}/decision`, { approve: false }).expect(204);
    const after = (await as(guard.accessToken).get('/gate/desk').expect(200)).body;
    expect(after.approved.map((v: { id: string }) => v.id)).toContain(fresh);
    expect(after.denied.map((v: { id: string }) => v.id)).toContain(old);
    expect(after.waiting.map((v: { id: string }) => v.id)).not.toContain(old);

    await as(guard.accessToken).post(`/visitors/${fresh}/enter`).expect(204);
    expect((await as(guard.accessToken).get('/gate/desk').expect(200)).body.inside.map((v: { id: string }) => v.id)).toContain(fresh);
  });
});
