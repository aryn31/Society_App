import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { DatabaseService } from '../database/index.js';
import { EXPENSE_CATEGORIES, type BudgetDto, type ExpenseDto, type ExpenseQuery, type PayExpenseDto } from './upkeep.dto.js';

const monthList = (from: string, to: string): string[] => {
  const out: string[] = [];
  const [fy, fm] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  for (let y = fy, m = fm; y < ty || (y === ty && m <= tm); m === 12 ? (y++, (m = 1)) : m++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (out.length > 60) break;
  }
  return out;
};

@Injectable()
export class AccountsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  // --- expenses ----------------------------------------------------------------

  listExpenses(societyId: string, query: ExpenseQuery) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('expense as e').leftJoin('vendor as v', 'v.id', 'e.vendor_id')
        .select(['e.id', 'e.category', 'e.description', 'e.amount_paise', 'e.expense_date', 'e.status', 'e.paid_on', 'e.reference', 'e.vendor_id', 'v.name as vendor_name'])
        .orderBy('e.expense_date', 'desc').orderBy('e.created_at', 'desc');
      if (query.status) q = q.where('e.status', '=', query.status);
      if (query.category) q = q.where('e.category', '=', query.category);
      if (query.vendorId) q = q.where('e.vendor_id', '=', query.vendorId);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  addExpense(societyId: string, input: ExpenseDto, actorUserId: string) {
    const paid = input.paid ?? true;
    if (!paid && !input.vendorId) throw new BadRequestException('An amount that is still due must name the vendor it is owed to');
    return this.db.run({ societyId }, async (tx) => {
      if (input.vendorId && !(await tx.selectFrom('vendor').select('id').where('id', '=', input.vendorId).executeTakeFirst())) {
        throw new BadRequestException('That vendor does not exist');
      }
      if (input.jobId && !(await tx.selectFrom('job').select('id').where('id', '=', input.jobId).executeTakeFirst())) {
        throw new BadRequestException('That job does not exist');
      }
      const row = await tx.insertInto('expense').values({
        society_id: societyId, category: input.category, description: input.description, amount_paise: input.amountPaise,
        expense_date: input.date, vendor_id: input.vendorId ?? null, job_id: input.jobId ?? null,
        status: paid ? 'paid' : 'due', paid_on: paid ? input.date : null, reference: input.reference || null, created_by: actorUserId,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'expense.added', entityType: 'expense', entityId: row.id,
        detail: { category: input.category, amountPaise: input.amountPaise, description: input.description },
      });
      return row;
    });
  }

  /** Pays a vendor's due amount. */
  pay(societyId: string, id: string, input: PayExpenseDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const e = await tx.selectFrom('expense').select(['id', 'status', 'amount_paise', 'description']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!e) throw new NotFoundException('Expense not found');
      if (e.status === 'paid') throw new ConflictException('Already paid');
      const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
      await tx.updateTable('expense').set({ status: 'paid', paid_on: input.paidOn ?? today, reference: input.reference || null }).where('id', '=', id).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'expense.paid', entityType: 'expense', entityId: id, detail: { amountPaise: e.amount_paise, description: e.description } });
    });
  }

  /** Only a mistaken entry that is still unpaid may be removed; paid ones stay on the books. */
  remove(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const e = await tx.selectFrom('expense').select(['status', 'description']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!e) throw new NotFoundException('Expense not found');
      if (e.status === 'paid') throw new ConflictException('A paid expense cannot be deleted');
      await tx.deleteFrom('expense').where('id', '=', id).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'expense.removed', entityType: 'expense', entityId: id, detail: { description: e.description } });
    });
  }

  // --- budgets -----------------------------------------------------------------

  setBudget(societyId: string, input: BudgetDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      await tx.insertInto('budget')
        .values({ society_id: societyId, category: input.category, month: `${input.month}-01`, amount_paise: input.amountPaise })
        .onConflict((oc) => oc.columns(['society_id', 'category', 'month']).doUpdateSet({ amount_paise: input.amountPaise }))
        .execute();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'budget.set', entityType: 'budget', entityId: societyId,
        detail: { category: input.category, month: input.month, amountPaise: input.amountPaise },
      });
    });
  }

  /** Budget against what was actually spent, per category, for one month. */
  budgetVsActual(societyId: string, month: string) {
    return this.db.run({ societyId }, async (tx) => {
      const budgets = await tx.selectFrom('budget').select(['category', 'amount_paise']).where('month', '=', `${month}-01`).execute();
      const { rows } = await sql<{ category: string; n: number }>`
        SELECT category, sum(amount_paise)::int AS n FROM expense
        WHERE date_trunc('month', expense_date) = ${month + '-01'}::date GROUP BY category`.execute(tx);
      const budget = new Map(budgets.map((b) => [b.category, b.amount_paise]));
      const actual = new Map(rows.map((r) => [r.category, r.n]));
      return EXPENSE_CATEGORIES.map((category) => ({
        category, budgetPaise: budget.get(category) ?? 0, actualPaise: actual.get(category) ?? 0,
      }));
    });
  }

  // --- reports -----------------------------------------------------------------

  /** Income (collections post here by themselves), expenses, net, and what is still owed to vendors. */
  report(societyId: string, from: string, to: string) {
    if (to < from) throw new BadRequestException('"to" cannot be before "from"');
    const months = monthList(from, to);
    if (months.length > 36) throw new BadRequestException('A report covers at most 36 months');
    return this.db.run({ societyId }, async (tx) => {
      const start = `${from}-01`;
      const end = `${months[months.length - 1]}-01`;
      const income = await sql<{ m: string; method: string; n: number }>`
        SELECT to_char(received_on, 'YYYY-MM') AS m, method, sum(amount_paise)::int AS n FROM payment
        WHERE status = 'succeeded' AND received_on >= ${start}::date AND received_on < (${end}::date + interval '1 month')
        GROUP BY 1, 2`.execute(tx);
      const spent = await sql<{ m: string; category: string; n: number }>`
        SELECT to_char(expense_date, 'YYYY-MM') AS m, category, sum(amount_paise)::int AS n FROM expense
        WHERE expense_date >= ${start}::date AND expense_date < (${end}::date + interval '1 month')
        GROUP BY 1, 2`.execute(tx);
      const owed = await sql<{ id: string; name: string; due: number; oldest: string }>`
        SELECT v.id, v.name, sum(e.amount_paise)::int AS due, min(e.expense_date)::text AS oldest
        FROM expense e JOIN vendor v ON v.id = e.vendor_id WHERE e.status = 'due' GROUP BY v.id, v.name ORDER BY v.name`.execute(tx);
      const paidOut = await sql<{ id: string; name: string; paid: number }>`
        SELECT v.id, v.name, sum(e.amount_paise)::int AS paid FROM expense e JOIN vendor v ON v.id = e.vendor_id
        WHERE e.status = 'paid' AND e.paid_on >= ${start}::date AND e.paid_on < (${end}::date + interval '1 month')
        GROUP BY v.id, v.name ORDER BY v.name`.execute(tx);
      const rows = months.map((month) => {
        const inc = income.rows.filter((r) => r.m === month);
        const exp = spent.rows.filter((r) => r.m === month);
        const incomePaise = inc.reduce((s, r) => s + r.n, 0);
        const expensePaise = exp.reduce((s, r) => s + r.n, 0);
        return { month, incomePaise, expensePaise, netPaise: incomePaise - expensePaise };
      });
      return {
        from, to, rows,
        totals: {
          incomePaise: rows.reduce((s, r) => s + r.incomePaise, 0),
          expensePaise: rows.reduce((s, r) => s + r.expensePaise, 0),
          netPaise: rows.reduce((s, r) => s + r.netPaise, 0),
        },
        expenseByCategory: EXPENSE_CATEGORIES.map((category) => ({ category, paise: spent.rows.filter((r) => r.category === category).reduce((s, r) => s + r.n, 0) })).filter((c) => c.paise > 0),
        vendorDues: owed.rows.map((r) => ({ vendorId: r.id, vendor: r.name, duePaise: r.due, since: r.oldest })),
        vendorPayments: paidOut.rows.map((r) => ({ vendorId: r.id, vendor: r.name, paidPaise: r.paid })),
      };
    });
  }
}
