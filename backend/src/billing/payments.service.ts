import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { PropertyService } from '../property/index.js';
import type { RecordPaymentDto, VerifyPaymentDto } from './billing.dto.js';
import { BillsService } from './bills.service.js';
import { ChargesService } from './charges.service.js';
import { checkoutSignature, PaymentGateway, signaturesMatch, webhookSignature } from './gateway.js';
import { LedgerService } from './ledger.service.js';

const PENDING_CHECK_AFTER_MINUTES = 10;
const PENDING_GIVE_UP_HOURS = 24;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger('Payments');

  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly charges: ChargesService,
    private readonly ledger: LedgerService,
    private readonly property: PropertyService,
    private readonly bills: BillsService,
    private readonly gateway: PaymentGateway,
  ) {}

  private record(tx: Tx, societyId: string, actorUserId: string | null, action: string, entityId: string, detail: Record<string, unknown> = {}) {
    return this.audit.record(tx, { societyId, actorUserId, action, entityType: 'payment', entityId, detail: { ...detail, action } });
  }

  private async today(tx: Tx): Promise<string> {
    return (await sql<{ d: string }>`SELECT today_ist() AS d`.execute(tx)).rows[0]!.d;
  }

  /** Marks a payment as received: gives it a receipt number and puts it towards the oldest bills. */
  private async complete(tx: Tx, societyId: string, paymentId: string, flatId: string) {
    const number = await this.ledger.nextNumber(tx, societyId, 'receipt', 'RCT');
    await tx.insertInto('receipt').values({ society_id: societyId, payment_id: paymentId, number }).execute();
    await this.ledger.settle(tx, societyId, flatId);
    return number;
  }

  // --- money received by hand -------------------------------------------------

  recordOffline(societyId: string, input: RecordPaymentDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const today = await this.today(tx);
      if (input.receivedOn && input.receivedOn > today) throw new BadRequestException('The date cannot be in the future');
      const label = await this.property.flatLabel(tx, input.flatId);
      const payment = await tx.insertInto('payment')
        .values({
          society_id: societyId, flat_id: input.flatId, method: input.method, amount_paise: input.amountPaise,
          status: 'succeeded', received_on: input.receivedOn ?? today, reference: input.reference ?? null,
          note: input.note ?? null, recorded_by: actorUserId, gateway_order_id: null, gateway_payment_id: null,
        })
        .returning('id').executeTakeFirstOrThrow();
      const receipt = await this.complete(tx, societyId, payment.id, input.flatId);
      await this.record(tx, societyId, actorUserId, 'payment.recorded', payment.id, { flat: label, amountPaise: input.amountPaise, method: input.method });
      return { id: payment.id, receipt };
    });
  }

  /** A cheque that did not clear: its money is taken back from the bills it paid. */
  bounce(societyId: string, paymentId: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const payment = await tx.updateTable('payment').set({ status: 'bounced' })
        .where('id', '=', paymentId).where('method', '=', 'cheque').where('status', '=', 'succeeded')
        .returning(['flat_id', 'amount_paise']).executeTakeFirst();
      if (!payment) throw new NotFoundException('Cheque payment not found');
      await this.ledger.settle(tx, societyId, payment.flat_id);
      await this.record(tx, societyId, actorUserId, 'payment.bounced', paymentId, { amountPaise: payment.amount_paise });
    });
  }

  list(societyId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{
        id: string; flat: string; method: string; status: string; amount_paise: number; received_on: string | null;
        reference: string | null; receipt: string | null;
      }>`SELECT p.id, t.name || '-' || f.number AS flat, p.method, p.status, p.amount_paise, p.received_on, p.reference, r.number AS receipt
         FROM payment p JOIN flat f ON f.id = p.flat_id JOIN tower t ON t.id = f.tower_id
         LEFT JOIN receipt r ON r.payment_id = p.id
         WHERE p.status <> 'pending' ORDER BY p.created_at DESC LIMIT ${page.limit} OFFSET ${page.offset}`.execute(tx);
      return rows.map((p) => ({ id: p.id, flat: p.flat, method: p.method, status: p.status, amountPaise: p.amount_paise, receivedOn: p.received_on, reference: p.reference, receipt: p.receipt }));
    });
  }

  // --- online payments --------------------------------------------------------

  /** Starts a payment: we save it first, then ask Razorpay for an order for exactly that amount. */
  async startOnline(societyId: string, flatId: string, amountPaise: number | undefined, user: Principal) {
    const started = await this.db.run({ societyId }, async (tx) => {
      await this.property.assertPayer(tx, user.email, flatId);
      const creds = await this.charges.credentials(tx);
      if (!creds) throw new ConflictException('Online payment is not set up for this society yet');
      const { outstandingPaise } = await this.ledger.position(tx, flatId);
      const amount = amountPaise ?? outstandingPaise;
      if (amount < 100) throw new BadRequestException('There is nothing to pay. Enter an amount to pay in advance.');
      const payment = await tx.insertInto('payment')
        .values({
          society_id: societyId, flat_id: flatId, method: 'online', amount_paise: amount, status: 'pending',
          received_on: null, reference: null, note: null, gateway_order_id: null, gateway_payment_id: null, recorded_by: user.userId,
        })
        .returning('id').executeTakeFirstOrThrow();
      return { paymentId: payment.id, amount, creds };
    });
    try {
      const { orderId } = await this.gateway.createOrder(started.creds, { amountPaise: started.amount, receipt: started.paymentId.slice(0, 40) });
      await this.db.run({ societyId }, (tx) =>
        tx.updateTable('payment').set({ gateway_order_id: orderId }).where('id', '=', started.paymentId).execute(),
      );
      return { paymentId: started.paymentId, orderId, keyId: started.creds.keyId, amountPaise: started.amount };
    } catch (error) {
      await this.db.run({ societyId }, (tx) =>
        tx.updateTable('payment').set({ status: 'failed' }).where('id', '=', started.paymentId).execute(),
      );
      throw error;
    }
  }

  /**
   * The one place an online payment becomes "received". It is safe to call any number of
   * times, from the checkout, the webhook and the catch-up job.
   */
  private async confirm(tx: Tx, societyId: string, orderId: string, gatewayPaymentId: string, paidPaise?: number): Promise<'received' | 'already' | 'unknown' | 'mismatch'> {
    const payment = await tx.selectFrom('payment').select(['id', 'flat_id', 'status', 'amount_paise'])
      .where('gateway_order_id', '=', orderId).forUpdate().executeTakeFirst();
    if (!payment) return 'unknown';
    if (payment.status === 'succeeded') return 'already';
    if (payment.status === 'bounced') return 'unknown';
    if (paidPaise !== undefined && paidPaise !== payment.amount_paise) {
      await this.record(tx, societyId, null, 'payment.mismatch', payment.id, { expectedPaise: payment.amount_paise, paidPaise });
      return 'mismatch';
    }
    await tx.updateTable('payment')
      .set({ status: 'succeeded', gateway_payment_id: gatewayPaymentId, received_on: await this.today(tx) })
      .where('id', '=', payment.id).execute();
    await this.complete(tx, societyId, payment.id, payment.flat_id);
    await this.record(tx, societyId, null, 'payment.received', payment.id, { amountPaise: payment.amount_paise, method: 'online' });
    return 'received';
  }

  /** The browser reports a finished payment. Razorpay's signature proves it. */
  verifyOnline(societyId: string, flatId: string, input: VerifyPaymentDto, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      await this.property.assertPayer(tx, user.email, flatId);
      const creds = await this.charges.credentials(tx);
      if (!creds) throw new ConflictException('Online payment is not set up for this society yet');
      const expected = checkoutSignature(creds.keySecret, input.razorpay_order_id, input.razorpay_payment_id);
      if (!signaturesMatch(expected, input.razorpay_signature)) throw new BadRequestException('The payment could not be verified');
      const owns = await tx.selectFrom('payment').select('id')
        .where('gateway_order_id', '=', input.razorpay_order_id).where('flat_id', '=', flatId).executeTakeFirst();
      if (!owns) throw new NotFoundException('Payment not found');
      const outcome = await this.confirm(tx, societyId, input.razorpay_order_id, input.razorpay_payment_id);
      return { status: outcome === 'unknown' ? 'failed' : 'received' };
    });
  }

  /** Razorpay calls this by itself, as a backup for the browser. The signature proves who sent it. */
  async webhook(societyId: string, rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    const secret = await this.db.run({ societyId }, async (tx) => (await this.charges.credentials(tx))?.webhookSecret);
    if (!secret || !rawBody || !signaturesMatch(webhookSignature(secret, rawBody), signature)) {
      throw new ForbiddenException('Bad signature');
    }
    let event: any;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return;
    }
    const payment = event?.payload?.payment?.entity;
    if (!['payment.captured', 'order.paid'].includes(event?.event) || payment?.status !== 'captured' || !payment.order_id) return;
    await this.db.run({ societyId }, (tx) =>
      this.confirm(tx, societyId, String(payment.order_id), String(payment.id), Number(payment.amount)),
    );
  }

  /** Catches payments whose webhook and browser report never arrived. */
  async reconcile(societyId: string): Promise<number> {
    const { creds, pending } = await this.db.run({ societyId }, async (tx) => ({
      creds: await this.charges.credentials(tx),
      pending: await tx.selectFrom('payment').select(['id', 'gateway_order_id', 'created_at'])
        .where('method', '=', 'online').where('status', '=', 'pending').where('gateway_order_id', 'is not', null)
        .where(sql<boolean>`created_at < now() - ${`${PENDING_CHECK_AFTER_MINUTES} minutes`}::interval`)
        .limit(200).execute(),
    }));
    if (!creds) return 0;
    let received = 0;
    for (const payment of pending) {
      try {
        const captured = (await this.gateway.orderPayments(creds, payment.gateway_order_id!)).find((p) => p.captured);
        await this.db.run({ societyId }, async (tx) => {
          if (captured) {
            if ((await this.confirm(tx, societyId, payment.gateway_order_id!, captured.id, captured.amountPaise)) === 'received') received++;
          } else if (payment.created_at.getTime() < Date.now() - PENDING_GIVE_UP_HOURS * 3_600_000) {
            await tx.updateTable('payment').set({ status: 'failed' }).where('id', '=', payment.id).where('status', '=', 'pending').execute();
          }
        });
      } catch (error) {
        this.logger.warn(`Could not check payment ${payment.id}: ${(error as Error).message}`);
      }
    }
    return received;
  }

  // --- what a resident sees ---------------------------------------------------

  myAccount(societyId: string, flatId: string, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      await this.property.assertPayer(tx, user.email, flatId);
      const { rows: payments } = await sql<{ id: string; method: string; amount_paise: number; received_on: string; receipt: string | null; status: string }>`
        SELECT p.id, p.method, p.amount_paise, p.received_on, p.status, r.number AS receipt
        FROM payment p LEFT JOIN receipt r ON r.payment_id = p.id
        WHERE p.flat_id = ${flatId} AND p.status IN ('succeeded', 'bounced') ORDER BY p.created_at DESC LIMIT 50`.execute(tx);
      return {
        ...(await this.ledger.position(tx, flatId)),
        onlineEnabled: Boolean(await this.charges.credentials(tx)),
        bills: await this.bills.forFlat(tx, flatId),
        payments: payments.map((p) => ({ id: p.id, method: p.method, status: p.status, amountPaise: p.amount_paise, receivedOn: p.received_on, receipt: p.receipt })),
      };
    });
  }

  myBill(societyId: string, flatId: string, billId: string, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      await this.property.assertPayer(tx, user.email, flatId);
      return this.bills.detail(tx, billId, flatId);
    });
  }

  // --- receipts ---------------------------------------------------------------

  /** Everything a receipt shows. `payer` limits it to a flat's owner or tenant. */
  receipt(societyId: string, paymentId: string, payer?: { user: Principal; flatId: string }) {
    return this.db.run({ societyId }, async (tx) => {
      if (payer) await this.property.assertPayer(tx, payer.user.email, payer.flatId);
      const { rows } = await sql<{
        flat_id: string; flat: string; method: string; status: string; amount_paise: number; received_on: string;
        reference: string | null; number: string; society: string; address: string;
      }>`SELECT p.flat_id, t.name || '-' || f.number AS flat, p.method, p.status, p.amount_paise, p.received_on, p.reference,
                r.number, s.name AS society, s.address
         FROM payment p JOIN receipt r ON r.payment_id = p.id JOIN flat f ON f.id = p.flat_id JOIN tower t ON t.id = f.tower_id
         JOIN society s ON s.id = p.society_id
         WHERE p.id = ${paymentId} ${payer ? sql`AND p.flat_id = ${payer.flatId}` : sql``}`.execute(tx);
      const row = rows[0];
      if (!row) throw new NotFoundException('Receipt not found');
      if (row.status !== 'succeeded') throw new ConflictException('This payment did not go through, so it has no receipt');
      const { rows: bills } = await sql<{ number: string; amount_paise: number }>`
        SELECT b.number, a.amount_paise FROM payment_allocation a JOIN bill b ON b.id = a.bill_id
        WHERE a.payment_id = ${paymentId} AND b.status = 'issued' ORDER BY b.number`.execute(tx);
      return {
        number: row.number, society: row.society, address: row.address, flat: row.flat, method: row.method,
        amountPaise: row.amount_paise, receivedOn: row.received_on, reference: row.reference,
        bills: bills.map((b) => ({ number: b.number, amountPaise: b.amount_paise })),
      };
    });
  }
}
