import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Tx } from '../database/index.js';
import { PropertyService } from '../property/index.js';

/** Bill numbers, receipt numbers and the rule that decides which bill a payment pays. */
@Injectable()
export class LedgerService {
  constructor(private readonly property: PropertyService) {}

  /** Gap-free per society, and rolled back with the work that used it. */
  async nextNumber(tx: Tx, societyId: string, name: 'bill' | 'receipt', prefix: string): Promise<string> {
    const row = await tx.insertInto('counter')
      .values({ society_id: societyId, name, value: 1 })
      .onConflict((oc) => oc.columns(['society_id', 'name']).doUpdateSet({ value: sql`counter.value + 1` }))
      .returning('value')
      .executeTakeFirstOrThrow();
    return `${prefix}-${String(row.value).padStart(6, '0')}`;
  }

  /**
   * Pays the oldest unpaid bills of a flat from its payments that are not used up yet.
   * It works from what the tables say now, so running it again changes nothing, and
   * it also applies advance payments to bills issued later.
   */
  async settle(tx: Tx, societyId: string, flatId: string): Promise<void> {
    await this.property.lockFlat(tx, flatId);
    const bills = (await sql<{ id: string; balance: number }>`
      SELECT b.id,
             (b.total_paise - COALESCE(SUM(a.amount_paise) FILTER (WHERE p.status = 'succeeded'), 0))::int AS balance
      FROM bill b
      LEFT JOIN payment_allocation a ON a.bill_id = b.id
      LEFT JOIN payment p ON p.id = a.payment_id
      WHERE b.flat_id = ${flatId} AND b.status = 'issued'
      GROUP BY b.id
      ORDER BY b.due_date, b.period, b.created_at`.execute(tx)).rows.filter((b) => b.balance > 0);
    if (!bills.length) return;
    const payments = (await sql<{ id: string; remaining: number }>`
      SELECT p.id,
             (p.amount_paise - COALESCE(SUM(a.amount_paise) FILTER (WHERE b.status = 'issued'), 0))::int AS remaining
      FROM payment p
      LEFT JOIN payment_allocation a ON a.payment_id = p.id
      LEFT JOIN bill b ON b.id = a.bill_id
      WHERE p.flat_id = ${flatId} AND p.status = 'succeeded'
      GROUP BY p.id
      ORDER BY p.created_at`.execute(tx)).rows.filter((p) => p.remaining > 0);

    for (const payment of payments) {
      for (const bill of bills) {
        if (payment.remaining <= 0) break;
        const amount = Math.min(payment.remaining, bill.balance);
        if (amount <= 0) continue;
        await tx.insertInto('payment_allocation')
          .values({ society_id: societyId, payment_id: payment.id, bill_id: bill.id, amount_paise: amount })
          .onConflict((oc) => oc.columns(['payment_id', 'bill_id']).doUpdateSet({
            amount_paise: sql`payment_allocation.amount_paise + excluded.amount_paise`,
          }))
          .execute();
        payment.remaining -= amount;
        bill.balance -= amount;
      }
    }
  }

  /** What a flat still owes, and any advance it has paid. */
  async position(tx: Tx, flatId: string): Promise<{ outstandingPaise: number; creditPaise: number }> {
    const { rows } = await sql<{ outstanding: number; credit: number }>`
      SELECT
        (SELECT COALESCE(SUM(b.total_paise), 0) FROM bill b WHERE b.flat_id = ${flatId} AND b.status = 'issued')::int
        - (SELECT COALESCE(SUM(a.amount_paise), 0) FROM payment_allocation a
           JOIN payment p ON p.id = a.payment_id JOIN bill b ON b.id = a.bill_id
           WHERE b.flat_id = ${flatId} AND b.status = 'issued' AND p.status = 'succeeded')::int AS outstanding,
        (SELECT COALESCE(SUM(p.amount_paise), 0) FROM payment p WHERE p.flat_id = ${flatId} AND p.status = 'succeeded')::int
        - (SELECT COALESCE(SUM(a.amount_paise), 0) FROM payment_allocation a
           JOIN payment p ON p.id = a.payment_id JOIN bill b ON b.id = a.bill_id
           WHERE p.flat_id = ${flatId} AND b.status = 'issued' AND p.status = 'succeeded')::int AS credit`.execute(tx);
    return { outstandingPaise: rows[0]!.outstanding, creditPaise: rows[0]!.credit };
  }
}
