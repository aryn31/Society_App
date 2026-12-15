import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { AuditService } from '../audit/index.js';
import { inr, monthName } from '../common/money.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { Mailer } from '../mail/index.js';
import { PropertyService } from '../property/index.js';
import type { BillQuery } from './billing.dto.js';
import { ChargesService } from './charges.service.js';
import { LedgerService } from './ledger.service.js';

export interface PlannedLine {
  description: string;
  amountPaise: number;
  taxPaise: number;
}

/** A bill as people see it. The status is worked out from the payments, so it is never stale. */
const billRows = (where: RawBuilder<unknown>) => sql`
  SELECT * FROM (
    SELECT x.*,
           CASE WHEN x.stored_status = 'cancelled' THEN 'cancelled'
                WHEN x.paid_paise >= x.total_paise THEN 'paid'
                WHEN x.due_date < today_ist() THEN 'overdue'
                WHEN x.paid_paise > 0 THEN 'partially_paid'
                ELSE 'issued' END AS status
    FROM (
      SELECT b.id, b.number, b.period, b.due_date, b.total_paise, b.flat_id, b.status AS stored_status,
             b.last_reminded_at, b.cancelled_reason, b.late_fee_applied,
             t.name || '-' || f.number AS flat,
             COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocation a
                       JOIN payment p ON p.id = a.payment_id
                       WHERE a.bill_id = b.id AND p.status = 'succeeded'), 0)::int AS paid_paise,
             (SELECT o.name FROM occupancy o
              WHERE o.flat_id = f.id AND o.moved_out IS NULL AND o.relation IN ('owner', 'tenant')
              ORDER BY (o.relation = 'tenant') DESC, o.moved_in LIMIT 1) AS billed_to
      FROM bill b JOIN flat f ON f.id = b.flat_id JOIN tower t ON t.id = f.tower_id
    ) x
  ) y WHERE ${where}`;

export interface BillRow {
  id: string; number: string; period: string; due_date: string; total_paise: number; paid_paise: number;
  flat_id: string; flat: string; billed_to: string | null; status: string;
  last_reminded_at: Date | null; cancelled_reason: string | null; late_fee_applied: boolean;
}

const conditions = (parts: RawBuilder<unknown>[]) => (parts.length ? sql.join(parts, sql` AND `) : sql`TRUE`);

@Injectable()
export class BillsService {
  private readonly logger = new Logger('Billing');

  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly charges: ChargesService,
    private readonly property: PropertyService,
    private readonly ledger: LedgerService,
    private readonly mailer: Mailer,
  ) {}

  private record(tx: Tx, societyId: string, actorUserId: string | null, action: string, entityId: string, detail: Record<string, unknown> = {}) {
    return this.audit.record(tx, { societyId, actorUserId, action, entityType: action.split('.')[0]!, entityId, detail });
  }

  // --- working out the month's bills ------------------------------------------

  private async plan(tx: Tx, period: string) {
    const settings = await this.charges.settings(tx);
    const heads = (await this.charges.heads(tx)).filter((h) => h.active);
    const rates = new Map<string, Map<string, number>>();
    for (const r of await this.charges.rates(tx)) {
      rates.set(r.head_id, (rates.get(r.head_id) ?? new Map()).set(r.flat_type, r.amount_paise));
    }
    const billed = new Set(
      (await tx.selectFrom('bill').select('flat_id').where('period', '=', `${period}-01`).where('status', '<>', 'cancelled').execute())
        .map((b) => b.flat_id),
    );
    const missingArea = new Map<string, number>();
    const flats = (await this.property.flatsForBilling(tx)).map((flat) => {
      const lines: PlannedLine[] = [];
      for (const head of heads) {
        let units = 1;
        let rate = head.amount_paise;
        let description = head.name;
        if (head.basis === 'flat') {
          rate = rates.get(head.id)?.get((flat.type ?? '').toLowerCase()) ?? rate;
        } else if (head.basis === 'sqft') {
          if (!flat.area_sqft) {
            missingArea.set(head.name, (missingArea.get(head.name) ?? 0) + 1);
            continue;
          }
          units = flat.area_sqft;
          description = `${head.name} (${units} sq ft)`;
        } else {
          units = head.basis === 'car' ? flat.cars : flat.two_wheelers;
          description = `${head.name} (${units} × ${inr(rate)})`;
        }
        const amountPaise = units * rate;
        if (amountPaise <= 0) continue;
        lines.push({ description, amountPaise, taxPaise: Math.round((amountPaise * head.tax_bp) / 10_000) });
      }
      const totalPaise = lines.reduce((sum, l) => sum + l.amountPaise + l.taxPaise, 0);
      return { flatId: flat.id, flat: flat.label, lines, totalPaise, alreadyBilled: billed.has(flat.id) };
    });
    const dueDate = `${period}-${String(settings.due_day).padStart(2, '0')}`;
    const warnings = [...missingArea].map(([name, n]) => `${n} flat${n === 1 ? ' has' : 's have'} no area, so "${name}" is left out for them.`);
    const empty = flats.filter((f) => !f.alreadyBilled && f.totalPaise === 0).length;
    if (empty) warnings.push(`${empty} flat${empty === 1 ? ' has' : 's have'} no charges and will not get a bill.`);
    return { dueDate, flats, warnings };
  }

  /** Shows what issuing would do. Nothing is saved. */
  preview(societyId: string, period: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { dueDate, flats, warnings } = await this.plan(tx, period);
      const fresh = flats.filter((f) => !f.alreadyBilled && f.totalPaise > 0);
      return {
        period,
        dueDate,
        bills: fresh.length,
        alreadyBilled: flats.filter((f) => f.alreadyBilled).length,
        totalPaise: fresh.reduce((sum, f) => sum + f.totalPaise, 0),
        warnings,
        flats: fresh.map((f) => ({ flat: f.flat, totalPaise: f.totalPaise, lines: f.lines })),
      };
    });
  }

  /** Flats that already have this month's bill are skipped, so running it twice is harmless. */
  async issue(societyId: string, period: string, actorUserId: string) {
    const result = await this.db.run({ societyId }, async (tx) => {
      // One run at a time per society, so numbers stay in order and nothing is billed twice.
      await sql`SELECT pg_advisory_xact_lock(hashtext(${`bills:${societyId}`}))`.execute(tx);
      const { dueDate, flats } = await this.plan(tx, period);
      const fresh = flats.filter((f) => !f.alreadyBilled && f.totalPaise > 0);
      const created: { flatId: string; number: string; totalPaise: number }[] = [];
      for (const flat of fresh) {
        const number = await this.ledger.nextNumber(tx, societyId, 'bill', 'INV');
        const bill = await tx.insertInto('bill')
          .values({ society_id: societyId, flat_id: flat.flatId, number, period: `${period}-01`, due_date: dueDate, total_paise: flat.totalPaise, cancelled_reason: null, last_reminded_at: null })
          .returning('id').executeTakeFirstOrThrow();
        await tx.insertInto('bill_line').values(flat.lines.map((l) => ({
          society_id: societyId, bill_id: bill.id, kind: 'charge' as const, description: l.description,
          amount_paise: l.amountPaise, tax_paise: l.taxPaise,
        }))).execute();
        // An advance the flat already paid goes straight to the new bill.
        await this.ledger.settle(tx, societyId, flat.flatId);
        created.push({ flatId: flat.flatId, number, totalPaise: flat.totalPaise });
      }
      const totalPaise = created.reduce((sum, b) => sum + b.totalPaise, 0);
      if (created.length) {
        await this.record(tx, societyId, actorUserId, 'bills.issued', societyId, { period, count: created.length, totalPaise });
      }
      const emails = await this.property.payerEmails(tx, created.map((b) => b.flatId));
      return { created, skipped: flats.length - created.length, totalPaise, dueDate, emails };
    });

    void this.notify(result.created.map((b) => ({ emails: result.emails.get(b.flatId) ?? [], number: b.number, totalPaise: b.totalPaise })), period, result.dueDate);
    return { created: result.created.length, skipped: result.skipped, totalPaise: result.totalPaise };
  }

  private async notify(bills: { emails: string[]; number: string; totalPaise: number }[], period: string, dueDate: string) {
    for (const bill of bills) {
      for (const to of bill.emails) {
        await this.mailer.send({
          to,
          subject: `Your maintenance bill for ${monthName(period)}`,
          text: `Bill ${bill.number}: ${inr(bill.totalPaise)}, due on ${dueDate}. Sign in to SocietyHub to pay.`,
        }).catch((error) => this.logger.error(`Could not send bill notice: ${error.message}`));
      }
    }
  }

  // --- reading bills ----------------------------------------------------------

  list(societyId: string, query: BillQuery) {
    return this.db.run({ societyId }, async (tx) => {
      const where: RawBuilder<unknown>[] = [];
      if (query.period) where.push(sql`period = ${`${query.period}-01`}::date`);
      if (query.status === 'unpaid') where.push(sql`status IN ('issued', 'partially_paid', 'overdue')`);
      else if (query.status) where.push(sql`status = ${query.status}`);
      if (query.search) {
        const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
        where.push(sql`(flat ILIKE ${like} OR billed_to ILIKE ${like} OR number ILIKE ${like})`);
      }
      const { rows } = await sql<BillRow>`${billRows(conditions(where))} ORDER BY period DESC, flat LIMIT ${query.limit} OFFSET ${query.offset}`.execute(tx);
      return rows.map(this.shape);
    });
  }

  private shape = (row: BillRow) => ({
    id: row.id, number: row.number, period: row.period, dueDate: row.due_date, flatId: row.flat_id, flat: row.flat,
    billedTo: row.billed_to, status: row.status, totalPaise: row.total_paise, paidPaise: row.paid_paise,
    balancePaise: row.status === 'cancelled' ? 0 : row.total_paise - row.paid_paise,
  });

  /** One bill with its lines and the payments that went into it. */
  async detail(tx: Tx, billId: string, flatId?: string) {
    const { rows } = await sql<BillRow>`${billRows(sql`id = ${billId} ${flatId ? sql`AND flat_id = ${flatId}` : sql``}`)}`.execute(tx);
    if (!rows[0]) throw new NotFoundException('Bill not found');
    const lines = await tx.selectFrom('bill_line').select(['kind', 'description', 'amount_paise', 'tax_paise'])
      .where('bill_id', '=', billId).orderBy('seq').execute();
    const { rows: payments } = await sql<{ id: string; method: string; amount_paise: number; received_on: string; receipt: string | null }>`
      SELECT p.id, p.method, a.amount_paise, p.received_on, r.number AS receipt
      FROM payment_allocation a JOIN payment p ON p.id = a.payment_id LEFT JOIN receipt r ON r.payment_id = p.id
      WHERE a.bill_id = ${billId} AND p.status = 'succeeded' ORDER BY p.created_at`.execute(tx);
    return {
      ...this.shape(rows[0]),
      cancelledReason: rows[0].cancelled_reason,
      lines: lines.map((l) => ({ kind: l.kind, description: l.description, amountPaise: l.amount_paise, taxPaise: l.tax_paise })),
      payments: payments.map((p) => ({ id: p.id, method: p.method, amountPaise: p.amount_paise, receivedOn: p.received_on, receipt: p.receipt })),
    };
  }

  get(societyId: string, billId: string) {
    return this.db.run({ societyId }, (tx) => this.detail(tx, billId));
  }

  forFlat(tx: Tx, flatId: string) {
    return sql<BillRow>`${billRows(sql`flat_id = ${flatId}`)} ORDER BY period DESC`.execute(tx).then((r) => r.rows.map(this.shape));
  }

  // --- changing a bill: only by cancelling it or adding a line ----------------

  cancel(societyId: string, billId: string, reason: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const bill = await tx.updateTable('bill').set({ status: 'cancelled', cancelled_reason: reason })
        .where('id', '=', billId).where('status', '=', 'issued').returning(['flat_id', 'number']).executeTakeFirst();
      if (!bill) throw new NotFoundException('Bill not found');
      // What it had received goes back to the flat, to pay its other bills.
      await this.ledger.settle(tx, societyId, bill.flat_id);
      await this.record(tx, societyId, actorUserId, 'bill.cancelled', billId, { number: bill.number, reason });
    });
  }

  adjust(societyId: string, billId: string, description: string, amountPaise: number, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ flat_id: string; number: string; total_paise: number; paid_paise: number }>`
        SELECT id, flat_id, number, total_paise, paid_paise FROM (${billRows(sql`id = ${billId} AND stored_status = 'issued'`)}) b`.execute(tx);
      const bill = rows[0];
      if (!bill) throw new NotFoundException('Bill not found');
      const total = bill.total_paise + amountPaise;
      if (total < 0) throw new BadRequestException('A bill cannot go below zero');
      if (total < bill.paid_paise) throw new ConflictException('This would take the bill below what has already been paid');
      await this.ledger.settle(tx, societyId, bill.flat_id); // locks the flat before the change
      await tx.insertInto('bill_line').values({ society_id: societyId, bill_id: billId, kind: 'adjustment', description, amount_paise: amountPaise }).execute();
      await tx.updateTable('bill').set({ total_paise: total }).where('id', '=', billId).execute();
      await this.ledger.settle(tx, societyId, bill.flat_id);
      await this.record(tx, societyId, actorUserId, 'bill.adjusted', billId, { number: bill.number, description, amountPaise });
    });
  }

  // --- late fees and reminders ------------------------------------------------

  /** Adds the society's late fee once to each bill that is past due and still unpaid. */
  async applyLateFees(societyId: string): Promise<number> {
    return this.db.run({ societyId }, async (tx) => {
      const settings = await this.charges.settings(tx);
      if (settings.late_fee_paise <= 0) return 0;
      const { rows } = await sql<{ id: string; flat_id: string }>`
        SELECT id, flat_id FROM (${billRows(sql`stored_status = 'issued' AND late_fee_applied = false AND paid_paise < total_paise
          AND due_date + ${settings.grace_days}::int < today_ist()`)}) b`.execute(tx);
      let count = 0;
      for (const bill of rows) {
        // The flag is flipped in the same statement that claims the bill, so it happens once.
        const claimed = await tx.updateTable('bill')
          .set({ late_fee_applied: true, total_paise: sql`total_paise + ${settings.late_fee_paise}::int` })
          .where('id', '=', bill.id).where('late_fee_applied', '=', false).where('status', '=', 'issued')
          .executeTakeFirst();
        if (!claimed.numUpdatedRows) continue;
        await tx.insertInto('bill_line').values({ society_id: societyId, bill_id: bill.id, kind: 'late_fee', description: 'Late fee', amount_paise: settings.late_fee_paise }).execute();
        await this.ledger.settle(tx, societyId, bill.flat_id);
        count++;
      }
      if (count) await this.record(tx, societyId, null, 'billing.late_fees_applied', societyId, { count });
      return count;
    });
  }

  /** At most one reminder a day for each bill. */
  async remind(societyId: string, period: string | undefined, actorUserId: string) {
    const { due, emails } = await this.db.run({ societyId }, async (tx) => {
      const where = [sql`status IN ('issued', 'partially_paid', 'overdue')`, sql`(last_reminded_at IS NULL OR last_reminded_at < now() - interval '1 day')`];
      if (period) where.push(sql`period = ${`${period}-01`}::date`);
      const { rows } = await sql<BillRow>`${billRows(conditions(where))}`.execute(tx);
      const addresses = await this.property.payerEmails(tx, [...new Set(rows.map((r) => r.flat_id))]);
      const reachable = rows.filter((r) => addresses.get(r.flat_id)?.length);
      if (reachable.length) {
        await tx.updateTable('bill').set({ last_reminded_at: new Date() }).where('id', 'in', reachable.map((r) => r.id)).execute();
        await this.record(tx, societyId, actorUserId, 'billing.reminders_sent', societyId, { bills: reachable.length });
      }
      return { due: reachable, emails: addresses };
    });
    let sent = 0;
    for (const bill of due) {
      for (const to of emails.get(bill.flat_id) ?? []) {
        await this.mailer.send({
          to,
          subject: `Reminder: maintenance bill ${bill.number}`,
          text: `${inr(bill.total_paise - bill.paid_paise)} is still due for ${monthName(bill.period)} (due ${bill.due_date}). Sign in to SocietyHub to pay.`,
        }).then(() => sent++, (error) => this.logger.error(`Could not send reminder: ${error.message}`));
      }
    }
    return { bills: due.length, emails: sent };
  }

  // --- totals and the collection report ---------------------------------------

  summary(societyId: string, period: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ billed: number; collected: number; bills: number }>`
        SELECT COALESCE(SUM(total_paise), 0)::int AS billed, COALESCE(SUM(paid_paise), 0)::int AS collected, count(*)::int AS bills
        FROM (${billRows(sql`period = ${`${period}-01`}::date AND stored_status = 'issued'`)}) b`.execute(tx);
      const r = rows[0]!;
      return { period, billedPaise: r.billed, collectedPaise: r.collected, pendingPaise: r.billed - r.collected, bills: r.bills };
    });
  }

  async report(societyId: string, period: string) {
    const summary = await this.summary(societyId, period);
    const rows = await this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<BillRow>`${billRows(sql`period = ${`${period}-01`}::date AND stored_status = 'issued'`)} ORDER BY flat`.execute(tx);
      return rows.map(this.shape);
    });
    return { ...summary, rows };
  }
}
