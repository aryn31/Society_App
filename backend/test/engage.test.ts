import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, bearer, clearRateLimits, createOwner, createSociety, PASSWORD, startApp, type Harness } from './helpers.js';

let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let res1: { accessToken: string };
let res2: { accessToken: string };
let outsider: { accessToken: string };
let base: string;

const as = (token: string) => ({
  get: (p: string) => h.http.get(base + p).set(bearer(token)),
  post: (p: string, body: object = {}) => h.http.post(base + p).set(bearer(token)).send(body),
  put: (p: string, body: object = {}) => h.http.put(base + p).set(bearer(token)).send(body),
  delete: (p: string) => h.http.delete(base + p).set(bearer(token)),
});
const admin = () => as(s.accessToken);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

beforeAll(async () => {
  h = await startApp();
  const owner = await createOwner(h, 'owner@engage.test');
  const token = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, token, 'engage-one');
  base = `/v1/societies/${s.id}`;
  res1 = await addMember(h, s, 'r1@engage.test', 'resident');
  res2 = await addMember(h, s, 'r2@engage.test', 'resident');
  outsider = await addMember(h, s, 'r3@engage.test', 'resident');
  const { id: towerId } = (await admin().post('/towers', { name: 'A' }).expect(201)).body;
  const f1 = (await admin().post('/flats', { towerId, number: '1' }).expect(201)).body.id;
  await admin().post(`/flats/${f1}/residents`, { name: 'R1', relation: 'owner', email: 'r1@engage.test' }).expect(201);
  await admin().post(`/flats/${f1}/residents`, { name: 'R2', relation: 'family', email: 'r2@engage.test' }).expect(201);
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('events', () => {
  let id: string;
  it('is managed by the admin only, and everyone is told', async () => {
    await as(res1.accessToken).post('/events', { title: 'Diwali', startsAt: inDays(3) }).expect(403);
    id = (await admin().post('/events', { title: 'Diwali', startsAt: inDays(3), capacity: 3 }).expect(201)).body.id;
    await admin().post('/events', { title: 'Bad', startsAt: inDays(3), endsAt: inDays(2) }).expect(400);
    expect(JSON.stringify((await as(res1.accessToken).get('/notifications').expect(200)).body)).toContain('New event: Diwali');
  });

  it('counts seats with guests, enforces capacity and allows changing or withdrawing', async () => {
    await as(res1.accessToken).put(`/events/${id}/rsvp`, { guests: 1 }).expect(204);
    await as(res2.accessToken).put(`/events/${id}/rsvp`, { guests: 1 }).expect(409);
    await as(res2.accessToken).put(`/events/${id}/rsvp`, {}).expect(204);
    await as(res1.accessToken).put(`/events/${id}/rsvp`, { guests: 2 }).expect(409);
    const row = (await as(res1.accessToken).get('/events').expect(200)).body[0];
    expect(row.seats_taken).toBe(3);
    expect(row.my_guests).toBe(1);
    await as(res2.accessToken).delete(`/events/${id}/rsvp`).expect(204);
    expect((await admin().get(`/events/${id}/attendees`).expect(200)).body).toHaveLength(1);
    await as(res1.accessToken).get(`/events/${id}/attendees`).expect(403);
  });

  it('cancels, tells those going, and then takes no more RSVPs', async () => {
    await admin().post(`/events/${id}/cancel`).expect(204);
    await admin().post(`/events/${id}/cancel`).expect(409);
    await as(res2.accessToken).put(`/events/${id}/rsvp`, {}).expect(409);
    expect(JSON.stringify((await as(res1.accessToken).get('/notifications').expect(200)).body)).toContain('Cancelled: Diwali');
  });
});

describe('polls', () => {
  let id: string;
  let options: { id: string; votes: number | null }[];
  it('needs two different options and a future close time', async () => {
    await admin().post('/polls', { question: 'Q', options: ['Yes'], closesAt: inDays(1) }).expect(400);
    await admin().post('/polls', { question: 'Q', options: ['Yes', 'yes'], closesAt: inDays(1) }).expect(400);
    await admin().post('/polls', { question: 'Q', options: ['Yes', 'No'], closesAt: inDays(-1) }).expect(400);
    await as(res1.accessToken).post('/polls', { question: 'Q', options: ['Yes', 'No'], closesAt: inDays(1) }).expect(403);
    id = (await admin().post('/polls', { question: 'Paint the gate?', options: ['Yes', 'No'], closesAt: inDays(1) }).expect(201)).body.id;
  });

  it('hides results until you vote, and counts one vote per flat', async () => {
    let poll = (await as(res1.accessToken).get('/polls').expect(200)).body[0];
    options = poll.options;
    expect(poll.total_votes).toBeNull();
    expect(options[0]!.votes).toBeNull();
    await as(outsider.accessToken).post(`/polls/${id}/vote`, { optionId: options[0]!.id }).expect(403);
    await as(res1.accessToken).post(`/polls/${id}/vote`, { optionId: options[0]!.id }).expect(204);
    await as(res2.accessToken).post(`/polls/${id}/vote`, { optionId: options[1]!.id }).expect(204); // same flat: replaces
    poll = (await as(res1.accessToken).get('/polls').expect(200)).body[0];
    expect(poll.total_votes).toBe(1);
    expect(poll.options.map((o: { votes: number }) => o.votes)).toEqual([0, 1]);
    await as(res1.accessToken).post(`/polls/${id}/vote`, { optionId: '00000000-0000-4000-8000-000000000000' }).expect(400);
    const admins = (await admin().get('/polls').expect(200)).body[0];
    expect(admins.total_votes).toBe(1);
  });

  it('shows everyone the result once closed, and refuses votes then', async () => {
    expect((await as(outsider.accessToken).get('/polls').expect(200)).body[0].total_votes).toBeNull();
    await as(res1.accessToken).post(`/polls/${id}/close`).expect(403);
    await admin().post(`/polls/${id}/close`).expect(204);
    await admin().post(`/polls/${id}/close`).expect(409);
    await as(res1.accessToken).post(`/polls/${id}/vote`, { optionId: options[0]!.id }).expect(409);
    const seen = (await as(outsider.accessToken).get('/polls').expect(200)).body[0];
    expect(seen.open).toBe(false);
    expect(seen.total_votes).toBe(1);
  });
});
