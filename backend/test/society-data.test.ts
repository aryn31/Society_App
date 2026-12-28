import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addMember, bearer, clearRateLimits, createOwner, createSociety, login, PASSWORD, startApp, tokenFrom, type Harness,
} from './helpers.js';

let h: Harness;
let ownerToken: string;
let s: Awaited<ReturnType<typeof createSociety>>;
let other: Awaited<ReturnType<typeof createSociety>>;
let base: string;
let flatId: string;

const get = (path: string, token = s.accessToken) => h.http.get(base + path).set(bearer(token));
const post = (path: string, body: object = {}, token = s.accessToken) => h.http.post(base + path).set(bearer(token)).send(body);
const upload = (text: string | Buffer, name = 'flats.csv') =>
  h.http.post(`${base}/property-import`).set(bearer(s.accessToken)).attach('file', Buffer.from(text), name);
const flatByName = async (name: string) =>
  (await get(`/flats?search=${name}`).expect(200)).body[0].id as string;

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@data.test');
  ownerToken = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, ownerToken, 'data-one');
  other = await createSociety(h, ownerToken, 'data-two');
  base = `/v1/societies/${s.id}`;
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('plans and setup', () => {
  it('lets only the platform owner manage plans, subscriptions and activation', async () => {
    const plan = { name: 'Standard', period: 'quarterly', pricePaise: 450000 };
    await h.http.post('/v1/platform/plans').set(bearer(s.accessToken)).send(plan).expect(403);
    const created = await h.http.post('/v1/platform/plans').set(bearer(ownerToken)).send(plan).expect(201);
    await h.http.post('/v1/platform/plans').set(bearer(ownerToken)).send(plan).expect(409);

    const url = `/v1/platform/societies/${s.id}`;
    await h.http.post(`${url}/subscription`).set(bearer(ownerToken)).send({ planId: created.body.id, startsOn: '2027-01-31' }).expect(204);
    const detail = (await h.http.get(url).set(bearer(ownerToken)).expect(200)).body;
    expect(detail.subscription).toMatchObject({ name: 'Standard', starts_on: '2027-01-31', ends_on: '2027-04-30' });
    expect(detail.progress).toMatchObject({ adminJoined: true, planChosen: true, flatsAdded: false });
    expect(detail).not.toHaveProperty('emergency_contacts');

    for (const request of [h.http.get(url), h.http.post(`${url}/activate`)]) {
      await request.set(bearer(s.accessToken)).expect(403);
    }
    await h.http.post(`${url}/activate`).set(bearer(ownerToken)).expect(204);
    await h.http.post(`${url}/activate`).set(bearer(ownerToken)).expect(409);
  });

  it('saves the society profile', async () => {
    await h.http.put(base).set(bearer(s.accessToken))
      .send({ address: '2 New Road', rules: 'No parking at the gate.', emergencyContacts: [{ name: 'Fire', phone: '101' }] })
      .expect(204);
    expect((await get('').expect(200)).body).toMatchObject({ address: '2 New Road', emergency_contacts: [{ name: 'Fire', phone: '101' }] });
  });
});

describe('spreadsheet import', () => {
  it('saves nothing and lists every bad row when any row is wrong', async () => {
    const response = await upload('tower,flat,area_sqft,owner_name,owner_email\nA,101,900,Ann,ann@x.test\nA,101,abc,,bad-mail\n,102,,,\n').expect(400);
    expect(response.body.error.details).toEqual(expect.arrayContaining([
      'Row 3: flat A-101 appears more than once',
      'Row 3: area sqft must be a whole number between 1 and 100000',
      'Row 3: owner name is required with an owner email or phone',
      'Row 4: tower is required, up to 60 characters',
    ]));
    expect((await get('/property-summary').expect(200)).body.flats).toBe(0);
  });

  it('imports towers, flats and owners, and refuses flats that exist', async () => {
    const csv = 'Tower,Flat,Floor,Owner Name,Owner Email\nA,101,1,Ann Owner,ann@x.test\n\nA,102,1,,\nB,201,2,Bob,\n';
    expect((await upload(csv).expect(201)).body).toEqual({ towers: 2, flats: 3, owners: 2 });
    const again = await upload('tower,flat\na,101\nC,1\n').expect(400);
    expect(again.body.error.details).toEqual(['Row 2: flat a-101 already exists']);
    expect((await get('/property-summary').expect(200)).body).toMatchObject({ towers: 2, flats: 3, occupied: 2, vacant: 1 });
    flatId = await flatByName('A-101');
  });

  it('reads Excel files', async () => {
    const result = await upload(readFileSync('test/fixtures/flats.xlsx'), 'flats.xlsx').expect(201);
    expect(result.body).toEqual({ towers: 1, flats: 2, owners: 1 });
    expect((await get('/flats?search=X-11').expect(200)).body[0]).toMatchObject({ number: '11', floor: 1, residents: 1 });
  });

  it('refuses files that are not spreadsheets', async () => {
    await upload('PK this is not really a workbook', 'x.xlsx').expect(400);
    await upload('name,colour\n1,2\n').expect(400);
    await upload('x'.repeat(1_100_000)).expect(413);
  });
});

describe('property', () => {
  it('cannot attach records to another society’s tower or flat', async () => {
    const tower = await h.http.post(`/v1/societies/${other.id}/towers`).set(bearer(other.accessToken)).send({ name: 'Z' }).expect(201);
    await post('/flats', { towerId: tower.body.id, number: '1' }).expect(409);
    await h.http.get(`/v1/societies/${other.id}/flats/${flatId}`).set(bearer(other.accessToken)).expect(404);
    await h.http.post(`/v1/societies/${other.id}/flats/${flatId}/residents`).set(bearer(other.accessToken))
      .send({ name: 'X', relation: 'owner' }).expect(404);
  });

  it('keeps flats with residents from being deleted', async () => {
    await h.http.delete(`${base}/flats/${flatId}`).set(bearer(s.accessToken)).expect(409);
    const towers = (await get('/towers').expect(200)).body;
    await h.http.delete(`${base}/towers/${towers[0].id}`).set(bearer(s.accessToken)).expect(409);
  });

  it('limits treasurers to reading', async () => {
    const treasurer = await addMember(h, s, 'money@data.test', 'treasurer');
    await get('/flats', treasurer.accessToken).expect(200);
    await post('/towers', { name: 'T' }, treasurer.accessToken).expect(403);
    await get('/join-requests', treasurer.accessToken).expect(403);
  });
});

describe('residents', () => {
  it('gives an invited resident their own flat only, and ends access on move-out', async () => {
    const tenant = await post(`/flats/${flatId}/residents`, { name: 'Tina', email: 'tina@data.test', relation: 'tenant', phone: '98765 43210' }).expect(201);
    await post(`/residents/${tenant.body.id}/invite`).expect(201);
    await h.http.post('/v1/auth/invitations/accept').send({ token: tokenFrom(h.mailer, 'tina@data.test'), password: PASSWORD }).expect(204);
    const { accessToken } = await login(h, 'tina@data.test');

    const mine = (await get('/my-flats', accessToken).expect(200)).body;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ number: '101', tower: 'A', relation: 'tenant' });
    expect(mine[0].occupancies.find((o: { name: string }) => o.name === 'Ann Owner').email).toBeNull();
    await get('/flats', accessToken).expect(403);

    await post(`/my-flats/${flatId}/family`, { name: 'Kid' }, accessToken).expect(201);
    await post(`/my-flats/${flatId}/vehicles`, { number: 'mh 12 ab-1234', kind: 'car' }, accessToken).expect(201);
    await post(`/my-flats/${flatId}/vehicles`, { number: 'MH12AB1234', kind: 'car' }, accessToken).expect(409);
    const notMine = await flatByName('B-201');
    await post(`/my-flats/${notMine}/vehicles`, { number: 'MH01ZZ0001', kind: 'car' }, accessToken).expect(403);
    await post(`/my-flats/${notMine}/family`, { name: 'Intruder' }, accessToken).expect(403);

    const helper = await post(`/my-flats/${flatId}/helpers`, { name: 'Lata', jobTitle: 'Maid', phone: '98765 43210', workDays: 'Mon-Sat', workStart: '08:00', workEnd: '10:00' }, accessToken).expect(201);
    await post(`/my-flats/${flatId}/helpers`, { name: 'Half', jobTitle: 'Cook', workStart: '08:00' }, accessToken).expect(400);
    await post(`/my-flats/${notMine}/helpers`, { name: 'Intruder', jobTitle: 'Maid' }, accessToken).expect(403);
    expect((await get('/my-flats', accessToken).expect(200)).body[0].helpers).toMatchObject([{ name: 'Lata', job_title: 'Maid' }]);
    await h.http.delete(`${base}/my-flats/${flatId}/helpers/${helper.body.id}`).set(bearer(accessToken)).expect(204);
    await h.http.delete(`${base}/my-flats/${flatId}/helpers/${helper.body.id}`).set(bearer(accessToken)).expect(404);

    await post(`/residents/${tenant.body.id}/move-out`, { date: '2999-01-01' }).expect(400);
    await post(`/residents/${tenant.body.id}/move-out`).expect(204);
    await get('', accessToken).expect(403);
    await post(`/residents/${tenant.body.id}/move-out`).expect(404);
  });
});

describe('parking slots', () => {
  it('belong to one flat, are unique in the society and are shown on the flat', async () => {
    const other = await flatByName('B-201');
    const slot = await post(`/flats/${flatId}/parking-slots`, { number: ' p-14 ' }).expect(201);
    await post(`/flats/${flatId}/parking-slots`, { number: 'P-14' }).expect(409);
    await post(`/flats/${other}/parking-slots`, { number: 'P-14' }).expect(409);
    await post(`/flats/${other}/parking-slots`, { number: 'bad slot!' }).expect(400);
    await post(`/flats/${randomUUID()}/parking-slots`, { number: 'P-15' }).expect(404);

    expect((await get(`/flats/${flatId}`).expect(200)).body.parking_slots).toEqual([{ id: slot.body.id, number: 'p-14', vehicle_id: null }]);
    await h.http.delete(`${base}/flats/${other}/parking-slots/${slot.body.id}`).set(bearer(s.accessToken)).expect(404);
    await h.http.delete(`${base}/flats/${flatId}/parking-slots/${slot.body.id}`).set(bearer(s.accessToken)).expect(204);
    expect((await get(`/flats/${flatId}`).expect(200)).body.parking_slots).toEqual([]);
  });
});

describe('self-registration', () => {
  const email = 'walkin@data.test';
  let joinCode: string;
  const codeFor = async () => {
    await h.http.post('/v1/auth/register/code').send({ email }).expect(202);
    return h.mailer.sent.findLast((m) => m.to === email)!.text.match(/\d{6}/)![0];
  };
  const register = (fields: object) =>
    h.http.post('/v1/auth/register').send({ email, name: 'Walk In', password: PASSWORD, joinCode, tower: 'b', flat: '201', relation: 'tenant', ...fields });

  it('needs the right emailed code, and stops after five wrong ones', async () => {
    joinCode = (await get('/join-code').expect(200)).body.joinCode;
    const code = await codeFor();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await register({ code: wrong }).expect(400);
    await register({ code }).expect(400);
  });

  it('waits for approval before giving any access', async () => {
    const code = await codeFor();
    await register({ code, joinCode: 'NOPE1234' }).expect(400);
    await register({ code, flat: '999' }).expect(400);
    await register({ code }).expect(201);
    await register({ code }).expect(400);

    const { accessToken } = await login(h, email);
    await get('', accessToken).expect(403);
    expect((await h.http.get('/v1/me/join-requests').set(bearer(accessToken)).expect(200)).body[0].status).toBe('pending');

    const committee = await addMember(h, s, 'committee@data.test', 'committee');
    const [request] = (await get('/join-requests', committee.accessToken).expect(200)).body;
    expect(request).toMatchObject({ name: 'Walk In', flat: 'B-201', relation: 'tenant' });
    await h.http.post(`/v1/societies/${other.id}/join-requests/${request.id}/approve`).set(bearer(other.accessToken)).expect(404);
    await post(`/join-requests/${request.id}/approve`, {}, committee.accessToken).expect(204);
    await post(`/join-requests/${request.id}/approve`, {}, committee.accessToken).expect(404);
    expect((await get('/my-flats', accessToken).expect(200)).body[0].number).toBe('201');
  });

  it('retires the old join code when a new one is made', async () => {
    await post('/join-code').expect(201);
    const code = await codeFor();
    await register({ code }).expect(400);
  });

  it('will not take over an existing account', async () => {
    joinCode = (await get('/join-code').expect(200)).body.joinCode;
    const code = await codeFor();
    await register({ code, password: 'some-other-password' }).expect(401);
  });

  it('rejects an unknown request id', async () => {
    await post(`/join-requests/${randomUUID()}/reject`).expect(404);
  });
});
