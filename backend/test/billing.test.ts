import { BadGatewayException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  checkoutSignature, PaymentGateway, webhookSignature, type GatewayCredentials, type GatewayPayment,
} from '../src/billing/index.js';
import { BillsService } from '../src/billing/index.js';
import {
  addMember, adminQuery, bearer, clearRateLimits, createOwner, createSociety, login, PASSWORD, startApp, type Harness,
} from './helpers.js';

/** Stands in for Razorpay: it hands out order ids and says which orders were paid. */
class FakeGateway extends PaymentGateway {
  orders: { id: string; amountPaise: number }[] = [];
  captured = new Map<string, GatewayPayment>();
  down = false;
  async createOrder(_: GatewayCredentials, order: { amountPaise: number }) {
    if (this.down) throw new BadGatewayException('down');
    const id = `order_${this.orders.length + 1}`;
    this.orders.push({ id, amountPaise: order.amountPaise });
    return { orderId: id };
  }
  async orderPayments(_: GatewayCredentials, orderId: string) {
    const payment = this.captured.get(orderId);
    return payment ? [payment] : [];
  }
}

const gateway = new FakeGateway();
const KEY_SECRET = 'key-secret-for-tests';
const WEBHOOK_SECRET = 'webhook-secret-for-tests';
let h: Harness;
let s: Awaited<ReturnType<typeof createSociety>>;
let other: Awaited<ReturnType<typeof createSociety>>;
let base: string;
let resident: { accessToken: string };
let flats: Record<string, string> = {};

const get = (path: string, token = s.accessToken) => h.http.get(base + path).set(bearer(token));
const post = (path: string, body: object = {}, token = s.accessToken) => h.http.post(base + path).set(bearer(token)).send(body);
const put = (path: string, body: object, token = s.accessToken) => h.http.put(base + path).set(bearer(token)).send(body);
const bills = async (query = '') => (await get(`/bills?${query}`).expect(200)).body as any[];
const account = async (flat = 'A-101') => (await get(`/my-flats/${flats[flat]}/account`, resident.accessToken).expect(200)).body;

beforeAll(async () => {
  h = await startApp([[PaymentGateway, gateway]]);
  const owner = await createOwner(h, 'owner@money.test');
  const ownerToken = (await h.http.post('/v1/auth/login').send({ email: owner.email, password: PASSWORD, code: owner.code() }).expect(200)).body.accessToken;
  await clearRateLimits();
  s = await createSociety(h, ownerToken, 'money-one');
  other = await createSociety(h, ownerToken, 'money-two');
  base = `/v1/societies/${s.id}`;
  resident = await addMember(h, s, 'ann@money.test', 'resident');
  await addMember(h, s, 'treasurer@money.test', 'treasurer');
  await h.http.post(`${base}/property-import`).set(bearer(s.accessToken))
    .attach('file', Buffer.from('tower,flat,area_sqft,owner_name,owner_email\nA,101,1000,Ann,ann@money.test\nA,102,500,Bob,\nA,103,,Cy,\n'), 'f.csv').expect(201);
  for (const flat of (await get('/flats').expect(200)).body) flats[`${flat.tower}-${flat.number}`] = flat.id;
});
beforeEach(clearRateLimits);
afterAll(() => h?.app.close());

describe('charges and settings', () => {
  it('limits who can set up billing, and keeps the payment secrets private', async () => {
    const treasurer = await login(h, 'treasurer@money.test');
    await get('/billing/charges', resident.accessToken).expect(403);
    await put('/billing/payment-account', { keyId: 'rzp_test_1', keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET }, treasurer.accessToken).expect(403);
    await put('/billing/payment-account', { keyId: 'rzp_test_1', keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET }).expect(204);
    const status = (await get('/billing/payment-account').expect(200)).body;
    expect(status).toEqual({ configured: true, keyId: 'rzp_test_1' });
    const stored = (await adminQuery('SELECT key_secret_enc FROM society_payment_account')).rows[0].key_secret_enc;
    expect(stored).not.toContain(KEY_SECRET);
    const log = JSON.stringify((await adminQuery('SELECT detail FROM audit_log')).rows);
    expect(log).not.toContain(KEY_SECRET);
    expect(log).not.toContain(WEBHOOK_SECRET);
  });

  it('sets heads, rates by flat type, and the due day and late fee', async () => {
    await post('/billing/charges', { name: 'Maintenance', basis: 'flat', amountPaise: 200000 }, (await login(h, 'treasurer@money.test')).accessToken).expect(201);
    await post('/billing/charges', { name: 'Sinking fund', basis: 'sqft', amountPaise: 100, taxBp: 1800 }).expect(201);
    await put('/billing/settings', { dueDay: 10, lateFeePaise: 50000, graceDays: 0 }).expect(204);
    expect((await get('/billing/settings').expect(200)).body).toEqual({ dueDay: 10, lateFeePaise: 50000, graceDays: 0 });
    await post('/billing/charges', { name: 'Maintenance', basis: 'flat', amountPaise: 1 }).expect(409);
  });
});

describe('the monthly run', () => {
  it('previews, then issues once, skipping flats that already have a bill', async () => {
    const preview = (await get('/billing/preview?period=2026-01').expect(200)).body;
    expect(preview).toMatchObject({ bills: 3, dueDate: '2026-01-10' });
    expect(preview.warnings.join(' ')).toContain('no area');
    expect((await bills()).length).toBe(0);

    expect((await post('/billing/issue', { period: '2026-01' }).expect(200)).body).toMatchObject({ created: 3, skipped: 0 });
    expect((await post('/billing/issue', { period: '2026-01' }).expect(200)).body).toMatchObject({ created: 0, skipped: 3 });
    const list = await bills('period=2026-01');
    expect(list.map((b) => b.number).sort()).toEqual(['INV-000001', 'INV-000002', 'INV-000003']);
    // A-101: maintenance 2000.00 + 1000 sq ft x 1.00 = 1000.00 plus 18% tax on it
    const a101 = list.find((b) => b.flat === 'A-101');
    expect(a101.totalPaise).toBe(200000 + 100000 + 18000);
    expect(a101.status).toBe('overdue');
    expect(list.find((b) => b.flat === 'A-103').totalPaise).toBe(200000);
  });

  it('keeps one flat out of another society’s view', async () => {
    expect((await h.http.get(`/v1/societies/${other.id}/bills`).set(bearer(s.accessToken))).status).toBe(403);
    expect((await h.http.get(`/v1/societies/${other.id}/bills`).set(bearer(other.accessToken)).expect(200)).body).toEqual([]);
  });
});

describe('payments by hand', () => {
  it('pays the oldest bill first, handles part payment, and numbers receipts', async () => {
    await post('/billing/issue', { period: '2026-02' }).expect(200);
    const a101 = flats['A-101'];
    const first = (await post('/payments', { flatId: a101, amountPaise: 100000, method: 'cash' }).expect(201)).body;
    expect(first.receipt).toBe('RCT-000001');
    let list = await bills();
    const jan = list.find((b) => b.flat === 'A-101' && b.period === '2026-01-01');
    expect(jan).toMatchObject({ paidPaise: 100000, status: 'overdue' });
    expect(list.find((b) => b.flat === 'A-101' && b.period === '2026-02-01').paidPaise).toBe(0);

    await post('/payments', { flatId: a101, amountPaise: 218000, method: 'bank_transfer', reference: 'UTR1' }).expect(201);
    list = await bills();
    expect(list.find((b) => b.flat === 'A-101' && b.period === '2026-01-01').status).toBe('paid');
    expect(list.find((b) => b.flat === 'A-101' && b.period === '2026-02-01').paidPaise).toBe(0);
    await post('/payments', { flatId: a101, amountPaise: 10000, method: 'cash', receivedOn: '2999-01-01' }).expect(400);
  });

  it('applies an advance to the next bill that is issued', async () => {
    const a102 = flats['A-102'];
    // A-102 owes two bills (Jan, Feb); pay both and then a little extra.
    const totals = (await bills()).filter((b) => b.flat === 'A-102').reduce((sum, b) => sum + b.totalPaise, 0);
    await post('/payments', { flatId: a102, amountPaise: totals + 50000, method: 'cash' }).expect(201);
    expect((await get(`/payments?limit=1`).expect(200)).body.length).toBe(1);
    await post('/billing/issue', { period: '2026-03' }).expect(200);
    const mar = (await bills('period=2026-03')).find((b) => b.flat === 'A-102');
    expect(mar.paidPaise).toBe(50000);
    expect(mar.status).toBe('overdue'); // past its due date, even though part is paid
  });

  it('takes a bounced cheque back out of the bills it paid', async () => {
    const a103 = flats['A-103'];
    const cheque = (await post('/payments', { flatId: a103, amountPaise: 200000, method: 'cheque', reference: '000123' }).expect(201)).body;
    expect((await bills('period=2026-01')).find((b) => b.flat === 'A-103').status).toBe('paid');
    await post(`/payments/${cheque.id}/bounce`).expect(204);
    expect((await bills('period=2026-01')).find((b) => b.flat === 'A-103')).toMatchObject({ status: 'overdue', paidPaise: 0 });
    await post(`/payments/${cheque.id}/bounce`).expect(404);
    await get(`/payments/${cheque.id}/receipt`).expect(409);
  });

  it('downloads a receipt as a PDF', async () => {
    const payments = (await get('/payments').expect(200)).body;
    const ok = payments.find((p: any) => p.status === 'succeeded');
    const response = await get(`/payments/${ok.id}/receipt`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect((response.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('bill changes', () => {
  it('cancels a bill with a reason and adjusts with a new line', async () => {
    const bill = (await bills('period=2026-03')).find((b) => b.flat === 'A-103');
    await post(`/bills/${bill.id}/adjustments`, { description: 'Waived', amountPaise: -50000 }).expect(204);
    const detail = (await get(`/bills/${bill.id}`).expect(200)).body;
    expect(detail.totalPaise).toBe(bill.totalPaise - 50000);
    expect(detail.lines.at(-1)).toMatchObject({ kind: 'adjustment', amountPaise: -50000 });
    await post(`/bills/${bill.id}/adjustments`, { description: 'Too much', amountPaise: -10_000_000 }).expect(400);
    await post(`/bills/${bill.id}/cancel`, { reason: 'Issued by mistake' }).expect(204);
    expect((await get(`/bills/${bill.id}`).expect(200)).body).toMatchObject({ status: 'cancelled', balancePaise: 0 });
    await post(`/bills/${bill.id}/cancel`, { reason: 'again' }).expect(404);
    // A cancelled bill no longer blocks the month: it can be billed again.
    expect((await post('/billing/issue', { period: '2026-03' }).expect(200)).body).toMatchObject({ created: 1 });
  });
});

describe('late fees and reminders', () => {
  it('adds the late fee once, and reminds at most once a day', async () => {
    const jobs = h.app.get(BillsService);
    const before = (await bills('period=2026-02')).find((b) => b.flat === 'A-102');
    expect(await jobs.applyLateFees(s.id)).toBeGreaterThan(0);
    expect(await jobs.applyLateFees(s.id)).toBe(0);
    const after = (await bills('period=2026-02')).find((b) => b.flat === 'A-102');
    expect(after.totalPaise).toBe(before.totalPaise);   // A-102's Feb bill was already paid, so it gets no fee
    const unpaid = (await bills('period=2026-02')).find((b) => b.flat === 'A-103');
    expect(unpaid.totalPaise).toBe(200000 + 50000);

    h.mailer.sent.length = 0;
    const first = (await post('/billing/reminders', {}).expect(200)).body;
    expect(first.bills).toBeGreaterThan(0);
    expect((await post('/billing/reminders', {}).expect(200)).body.bills).toBe(0);
  });
});

describe('online payments', () => {
  it('starts, verifies by signature, and never counts a payment twice', async () => {
    const flat = flats['A-101'];
    await post(`/my-flats/${flat}/pay`, {}, s.accessToken).expect(403);
    const outstanding = (await account()).outstandingPaise;
    expect(outstanding).toBeGreaterThan(0);
    expect((await account()).onlineEnabled).toBe(true);

    const started = (await post(`/my-flats/${flat}/pay`, {}, resident.accessToken).expect(200)).body;
    expect(started).toMatchObject({ keyId: 'rzp_test_1', amountPaise: outstanding });
    expect((await account()).outstandingPaise).toBe(outstanding); // not paid until confirmed

    await post(`/my-flats/${flat}/pay/verify`, { razorpay_order_id: started.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'forged' }, resident.accessToken).expect(400);
    expect((await account()).outstandingPaise).toBe(outstanding);

    const signature = checkoutSignature(KEY_SECRET, started.orderId, 'pay_1');
    const verify = () => post(`/my-flats/${flat}/pay/verify`, { razorpay_order_id: started.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: signature }, resident.accessToken).expect(200);
    expect((await verify()).body.status).toBe('received');
    await verify();
    expect((await account()).outstandingPaise).toBe(0);
    const mine = (await account()).payments.filter((p: any) => p.method === 'online');
    expect(mine).toHaveLength(1);
    expect(mine[0].receipt).toMatch(/^RCT-/);
    await h.http.get(`${base}/my-flats/${flat}/payments/${mine[0].id}/receipt`).set(bearer(resident.accessToken)).expect(200);
  });

  it('accepts a signed webhook once, refuses a bad one, and ignores amount mismatches', async () => {
    const flat = flats['A-102'];
    await post('/billing/issue', { period: '2026-04' }).expect(200);
    const amount = (await account('A-101')).outstandingPaise; // A-101 gets billed too
    expect(amount).toBeGreaterThan(0);
    const started = (await post(`/my-flats/${flats['A-101']}/pay`, {}, resident.accessToken).expect(200)).body;
    const event = (amountPaise: number) => Buffer.from(JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_9', order_id: started.orderId, amount: amountPaise, status: 'captured' } } },
    }));
    const send = (body: Buffer, secret = WEBHOOK_SECRET) =>
      h.http.post(`/v1/webhooks/razorpay/${s.id}`).set('X-Razorpay-Signature', webhookSignature(secret, body)).set('Content-Type', 'application/json').send(body.toString());

    await send(event(amount), 'wrong-secret').expect(403);
    await h.http.post(`/v1/webhooks/razorpay/${s.id}`).set('Content-Type', 'application/json').send(event(amount).toString()).expect(403);
    await h.http.post(`/v1/webhooks/razorpay/${other.id}`).set('X-Razorpay-Signature', webhookSignature(WEBHOOK_SECRET, event(amount))).set('Content-Type', 'application/json').send(event(amount).toString()).expect(403);

    await send(event(amount - 100)).expect(200);
    expect((await account()).outstandingPaise).toBe(amount); // wrong amount: nothing counted
    await send(event(amount)).expect(200);
    await send(event(amount)).expect(200);
    expect((await account()).outstandingPaise).toBe(0);
    const count = (await adminQuery("SELECT count(*)::int AS n FROM receipt WHERE payment_id IN (SELECT id FROM payment WHERE gateway_payment_id = 'pay_9')")).rows[0].n;
    expect(count).toBe(1);
    void flat;
  });

  it('catches a payment the browser and webhook both missed', async () => {
    await post('/billing/issue', { period: '2026-05' }).expect(200);
    const flat = flats['A-101'];
    const started = (await post(`/my-flats/${flat}/pay`, {}, resident.accessToken).expect(200)).body;
    gateway.captured.set(started.orderId, { id: 'pay_lost', amountPaise: started.amountPaise, captured: true });
    await adminQuery("UPDATE payment SET created_at = now() - interval '1 hour' WHERE gateway_order_id = $1", [started.orderId]);
    const { PaymentsService } = await import('../src/billing/payments.service.js');
    expect(await h.app.get(PaymentsService).reconcile(s.id)).toBe(1);
    expect((await account()).outstandingPaise).toBe(0);
  });

  it('marks the payment failed when the gateway is down, and refuses strangers and unset-up societies', async () => {
    await post('/billing/issue', { period: '2026-06' }).expect(200);
    gateway.down = true;
    await post(`/my-flats/${flats['A-101']}/pay`, {}, resident.accessToken).expect(502);
    gateway.down = false;
    expect((await adminQuery("SELECT count(*)::int AS n FROM payment WHERE status = 'failed'")).rows[0].n).toBe(1);
    const other2 = await addMember(h, s, 'dan@money.test', 'resident');
    await post(`/my-flats/${flats['A-101']}/pay`, {}, other2.accessToken).expect(403);
    await h.http.get(`${base}/my-flats/${flats['A-101']}/account`).set(bearer(other2.accessToken)).expect(403);
    await h.http.post(`/v1/societies/${other.id}/my-flats/${randomUUID()}/pay`).set(bearer(other.accessToken)).send({}).expect(403);
  });
});

describe('reports', () => {
  it('shows billed, collected and pending, and exports CSV and PDF', async () => {
    const summary = (await get('/billing/summary?period=2026-01').expect(200)).body;
    expect(summary.billedPaise).toBeGreaterThan(0);
    expect(summary.billedPaise).toBe(summary.collectedPaise + summary.pendingPaise);
    const csv = (await get('/billing/report?period=2026-01&format=csv').expect(200)).text;
    expect(csv.split('\n')[0]).toBe('Flat,Billed to,Bill total (INR),Paid (INR),Balance (INR),Status');
    expect(csv).toContain('A-101');
    await get('/billing/report?period=2026-01&format=pdf').buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200).expect((r) => expect((r.body as Buffer).subarray(0, 4).toString()).toBe('%PDF'));
  });

  it('gives gap-free numbers per society', async () => {
    const numbers = (await bills('limit=200')).map((b) => Number(b.number.slice(4))).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });
});
