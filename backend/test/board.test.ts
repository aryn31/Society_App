import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let res: { accessToken: string };
let other: { accessToken: string };
let guard: { accessToken: string };
let committee: { accessToken: string };
let base: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
});
const admin = () => as(s.accessToken);

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@board.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'board-one');
  base = `/v1/societies/${s.id}`;
  res = await addMember(h, s, 'r@board.test', 'resident');
  other = await addMember(h, s, 'o@board.test', 'resident');
  guard = await addMember(h, s, 'g@board.test', 'guard');
  committee = await addMember(h, s, 'c@board.test', 'committee');
  const { id: towerId } = (await admin().post('/towers', { name: 'A' }).expect(201)).body;
  const flat = (await admin().post('/flats', { towerId, number: '1' }).expect(201)).body.id;
  await admin().post(`/flats/${flat}/residents`, { name: 'R', relation: 'owner', email: 'r@board.test' }).expect(201);
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('documents', () => {
  it('lets the committee add links, hides committee-only and archived ones from members', async () => {
    await as(res.accessToken).post('/documents', { title: 'Rules', category: 'rules', url: 'https://example.com/r.pdf' }).expect(403);
    await as(committee.accessToken).post('/documents', { title: 'Bad', category: 'rules', url: 'javascript:alert(1)' }).expect(400);
    await as(committee.accessToken).post('/documents', { title: 'Bad', category: 'rules', url: 'http://example.com/x' }).expect(400);
    const rules = (await as(committee.accessToken).post('/documents', { title: 'Rules', category: 'rules', url: 'https://example.com/r.pdf' }).expect(201)).body.id;
    await as(committee.accessToken).post('/documents', { title: 'Legal', category: 'legal', url: 'https://example.com/l.pdf', committeeOnly: true }).expect(201);
    expect((await as(guard.accessToken).get('/documents').expect(200)).body.map((d: { title: string }) => d.title)).toEqual(['Rules']);
    expect((await as(committee.accessToken).get('/documents').expect(200)).body).toHaveLength(2);
    await as(committee.accessToken).post(`/documents/${rules}/archive`).expect(204);
    await as(committee.accessToken).post(`/documents/${rules}/archive`).expect(404);
    expect((await as(res.accessToken).get('/documents').expect(200)).body).toHaveLength(0);
    expect((await as(committee.accessToken).get('/documents?category=rules').expect(200)).body).toHaveLength(1);
  });
});

describe('listings', () => {
  let id: string;
  it('is for people living in a flat', async () => {
    await as(other.accessToken).post('/listings', { kind: 'sale', title: 'Sofa' }).expect(403);
    await as(guard.accessToken).post('/listings', { kind: 'sale', title: 'Sofa' }).expect(403);
    await as(res.accessToken).post('/listings', { kind: 'free', title: 'Books', pricePaise: 100 }).expect(400);
    id = (await as(res.accessToken).post('/listings', { kind: 'sale', title: 'Sofa', pricePaise: 500000, contactPhone: '9876543210' }).expect(201)).body.id;
  });

  it('shows everyone active listings with the poster and flat, and the poster their own', async () => {
    const seen = (await as(guard.accessToken).get('/listings').expect(200)).body;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ title: 'Sofa', tower: 'A', flat_number: '1', is_mine: false });
    expect((await as(res.accessToken).get('/listings?mine=true').expect(200)).body).toHaveLength(1);
    expect((await as(other.accessToken).get('/listings?mine=true').expect(200)).body).toHaveLength(0);
    expect((await as(res.accessToken).get('/listings?kind=rent').expect(200)).body).toHaveLength(0);
  });

  it('is closed only by its poster and removed by the committee with a reason', async () => {
    await as(other.accessToken).post(`/listings/${id}/close`).expect(403);
    await as(res.accessToken).post(`/listings/${id}/remove`, { reason: 'x' }).expect(403);
    await as(committee.accessToken).post(`/listings/${id}/remove`, {}).expect(400);
    await as(committee.accessToken).post(`/listings/${id}/remove`, { reason: 'Not allowed here' }).expect(204);
    await as(committee.accessToken).post(`/listings/${id}/remove`, { reason: 'again' }).expect(409);
    expect((await as(guard.accessToken).get('/listings').expect(200)).body).toHaveLength(0);
    expect(JSON.stringify((await as(res.accessToken).get('/notifications').expect(200)).body)).toContain('Not allowed here');
    const mine = (await as(res.accessToken).get('/listings?mine=true').expect(200)).body;
    expect(mine[0].status).toBe('removed');
    await as(res.accessToken).post(`/listings/${id}/close`).expect(409);
  });
});

describe('lost and found', () => {
  let id: string;
  const day = () => new Date().toISOString().slice(0, 10);
  it('lets anyone report, guards included, and tells the guards about found items', async () => {
    await as(res.accessToken).post('/lost-found', { kind: 'lost', title: 'Keys', date: '2999-01-01' }).expect(400);
    await as(res.accessToken).post('/lost-found', { kind: 'lost', title: 'Keys' }).expect(400);
    id = (await as(res.accessToken).post('/lost-found', { kind: 'lost', title: 'Blue umbrella', place: 'Lobby', date: day() }).expect(201)).body.id;
    await as(other.accessToken).post('/lost-found', { kind: 'found', title: 'House keys', place: 'Parking', date: day(), contactPhone: '9000000000' }).expect(201);
    await as(guard.accessToken).post('/lost-found', { kind: 'found', title: 'Wallet', date: day() }).expect(201);
    expect(JSON.stringify((await as(guard.accessToken).get('/notifications').expect(200)).body)).toContain('Found: House keys');
  });

  it('lists open reports with filters and shows who reported', async () => {
    const all = (await as(guard.accessToken).get('/lost-found').expect(200)).body;
    expect(all).toHaveLength(3);
    expect((await as(guard.accessToken).get('/lost-found?kind=found').expect(200)).body).toHaveLength(2);
    expect(all.find((i: { id: string }) => i.id === id)).toMatchObject({ is_mine: false });
  });

  it('is closed by the reporter only, and removed by the committee with a reason', async () => {
    await as(other.accessToken).post(`/lost-found/${id}/resolve`, {}).expect(403);
    await as(res.accessToken).post(`/lost-found/${id}/resolve`, { note: 'Got it back from the guard' }).expect(204);
    await as(res.accessToken).post(`/lost-found/${id}/resolve`, {}).expect(409);
    expect((await as(guard.accessToken).get('/lost-found').expect(200)).body).toHaveLength(2);
    const done = (await as(guard.accessToken).get('/lost-found?status=resolved').expect(200)).body;
    expect(done).toHaveLength(1);
    expect(done[0].resolved_note).toBe('Got it back from the guard');
    const wallet = (await as(guard.accessToken).get('/lost-found').expect(200)).body.find((i: { title: string }) => i.title === 'Wallet').id;
    await as(res.accessToken).post(`/lost-found/${wallet}/remove`, { reason: 'x' }).expect(403);
    await as(committee.accessToken).post(`/lost-found/${wallet}/remove`, { reason: 'Duplicate' }).expect(204);
    expect((await as(guard.accessToken).get('/lost-found').expect(200)).body).toHaveLength(1);
  });
});
