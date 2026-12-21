import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { DatabaseService, type SocietyStatus, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import { PlansService } from './plans.service.js';

/** Days of full access after a subscription ends, then days of read-only before suspension. */
export const GRACE_DAYS = 15;
export const RESTRICTED_DAYS = 45;

/** overdue is how many days past the subscription's end date today is; negative means still covered. */
export function statusFor(overdue: number): Exclude<SocietyStatus, 'setup'> {
  if (overdue < 0) return 'active';
  if (overdue < GRACE_DAYS) return 'grace';
  if (overdue < GRACE_DAYS + RESTRICTED_DAYS) return 'restricted';
  return 'suspended';
}

const MESSAGES: Record<string, string> = {
  active: 'Your subscription is active again. Thank you.',
  grace: `Your subscription has ended. You have ${GRACE_DAYS} days of full access to renew.`,
  restricted: 'Your subscription was not renewed. Records are now read-only; residents can still pay existing bills.',
  suspended: 'Your society is suspended because its subscription was not renewed.',
};

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger('Subscriptions');

  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly plans: PlansService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Moves a society to the status its latest subscription calls for, and tells its admins. */
  async refreshStatus(tx: Tx, societyId: string, actorUserId: string | null): Promise<SocietyStatus | undefined> {
    const society = await tx.selectFrom('society').select('status').where('id', '=', societyId).forUpdate().executeTakeFirst();
    if (!society || society.status === 'setup') return society?.status;
    const { rows } = await sql<{ overdue: number }>`
      SELECT (CURRENT_DATE - ends_on)::int AS overdue FROM subscription
      WHERE society_id = ${societyId} ORDER BY created_at DESC LIMIT 1`.execute(tx);
    if (!rows[0]) return society.status;
    const next = statusFor(rows[0].overdue);
    if (next === society.status) return next;
    await tx.updateTable('society').set({ status: next }).where('id', '=', societyId).execute();
    await this.audit.record(tx, {
      societyId, actorUserId, action: 'society.status_changed', entityType: 'society', entityId: societyId,
      detail: { from: society.status, to: next },
    });
    await this.notifications.notify(tx, societyId, await this.notifications.adminIds(tx, societyId), {
      kind: 'subscription', title: `Subscription: ${next}`, body: MESSAGES[next]!, link: `/society/${societyId}`,
    });
    return next;
  }

  /** Reminds admins a week before the end, and every five days while the society is past it. */
  private async remind(tx: Tx, societyId: string): Promise<void> {
    const { rows } = await sql<{ days_left: number }>`
      SELECT (ends_on - CURRENT_DATE)::int AS days_left FROM subscription
      WHERE society_id = ${societyId} ORDER BY created_at DESC LIMIT 1`.execute(tx);
    const left = rows[0]?.days_left;
    if (left === undefined || left > 7) return;
    const recent = await tx.selectFrom('notification').select('id')
      .where('society_id', '=', societyId).where('kind', '=', 'subscription-reminder')
      .where('created_at', '>', sql<Date>`now() - interval '5 days'`).executeTakeFirst();
    if (recent) return;
    const text = left >= 0 ? `Your subscription ends in ${left} day${left === 1 ? '' : 's'}.` : 'Your subscription has ended. Please renew.';
    await this.notifications.notify(tx, societyId, await this.notifications.adminIds(tx, societyId), {
      kind: 'subscription-reminder', title: 'Subscription renewal', body: text, link: `/society/${societyId}`,
    });
  }

  /** Background pass over every society that has started. */
  async sweep(): Promise<void> {
    try {
      await this.db.run({ platform: true }, async (tx) => {
        const lock = await sql<{ ok: boolean }>`SELECT pg_try_advisory_xact_lock(hashtext('job:subscription-status')) AS ok`.execute(tx);
        if (!lock.rows[0]?.ok) return;
        const ids = await tx.selectFrom('society').select('id').where('status', '<>', 'setup').execute();
        for (const { id } of ids) {
          await this.refreshStatus(tx, id, null);
          await this.remind(tx, id);
        }
      });
    } catch (error) {
      this.logger.error(`Subscription check failed: ${(error as Error).message}`);
    }
  }

  // --- renewals and payments (recorded by hand) ------------------------------------

  /** A renewal starts when the current period ends, or today if that has passed. */
  async renew(societyId: string, input: { planId?: string; startsOn?: string }, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      const current = await this.plans.current(tx, societyId);
      const planId = input.planId ?? current?.plan_id;
      if (!planId) throw new BadRequestException('Choose a plan');
      const startsOn = input.startsOn ?? (await sql<{ d: string }>`
        SELECT GREATEST(CURRENT_DATE, ${current?.ends_on ?? null}::date)::text AS d`.execute(tx)).rows[0]!.d;
      await this.plans.subscribe(tx, societyId, planId, startsOn, actorUserId);
      await this.refreshStatus(tx, societyId, actorUserId);
    });
  }

  async recordPayment(
    societyId: string,
    input: { amountPaise: number; receivedOn?: string; reference?: string; note?: string },
    actorUserId: string,
  ) {
    return this.db.run({ platform: true }, async (tx) => {
      const current = await this.plans.current(tx, societyId);
      if (!current) throw new BadRequestException('This society has no subscription yet');
      const row = await tx.insertInto('subscription_payment')
        .values({
          society_id: societyId, subscription_id: current.id, amount_paise: input.amountPaise,
          ...(input.receivedOn && { received_on: input.receivedOn }),
          reference: input.reference || null, note: input.note || null, recorded_by: actorUserId,
        })
        .returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'subscription.payment_recorded', entityType: 'subscription', entityId: current.id,
        detail: { amountPaise: input.amountPaise },
      });
      return row;
    });
  }

  /** The current subscription with what has been paid against it. */
  async billing(tx: Tx, societyId: string) {
    const current = await this.plans.current(tx, societyId);
    if (!current) return null;
    const payments = await tx.selectFrom('subscription_payment')
      .select(['id', 'amount_paise', 'received_on', 'reference', 'note'])
      .where('subscription_id', '=', current.id).orderBy('received_on', 'desc').orderBy('created_at', 'desc').execute();
    const paid = payments.reduce((n, p) => n + p.amount_paise, 0);
    return { paid_paise: paid, due_paise: Math.max(0, current.price_paise - paid), payments };
  }

  async dashboard() {
    return this.db.run({ platform: true }, async (tx) => {
      const byStatus = await tx.selectFrom('society').select(['status', sql<number>`count(*)::int`.as('n')]).groupBy('status').execute();
      const total = byStatus.reduce((n, r) => n + r.n, 0);
      const residents = await sql<{ n: number }>`
        SELECT count(DISTINCT user_id)::int AS n FROM membership WHERE role = 'resident' AND ended_at IS NULL`.execute(tx);
      const latest = await sql<{ id: string; society_id: string; name: string; price_paise: number; ends_on: string; paid: number; days_left: number }>`
        SELECT l.id, l.society_id, s.name, l.price_paise, l.ends_on::text AS ends_on, (l.ends_on - CURRENT_DATE)::int AS days_left,
               COALESCE((SELECT sum(p.amount_paise) FROM subscription_payment p WHERE p.subscription_id = l.id), 0)::int AS paid
        FROM (SELECT DISTINCT ON (society_id) * FROM subscription ORDER BY society_id, created_at DESC) l
        JOIN society s ON s.id = l.society_id`.execute(tx);
      const unpaid = latest.rows.filter((r) => r.price_paise > r.paid);
      const trend = await sql<{ month: string; paise: number }>`
        SELECT to_char(m, 'YYYY-MM') AS month,
               COALESCE((SELECT sum(amount_paise) FROM subscription_payment WHERE date_trunc('month', received_on) = m), 0)::int AS paise
        FROM generate_series(date_trunc('month', CURRENT_DATE) - interval '5 months', date_trunc('month', CURRENT_DATE), interval '1 month') m
        ORDER BY m`.execute(tx);
      const recent = await tx.selectFrom('society').select(['id', 'name', 'status', 'created_at']).orderBy('created_at', 'desc').limit(5).execute();
      return {
        societies: { total, byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) },
        registeredResidents: residents.rows[0]!.n,
        pendingPayments: { count: unpaid.length, paise: unpaid.reduce((n, r) => n + r.price_paise - r.paid, 0) },
        revenueTrend: trend.rows,
        renewalsDue: latest.rows.filter((r) => r.days_left <= 30).sort((a, b) => a.days_left - b.days_left).slice(0, 10)
          .map((r) => ({ id: r.society_id, name: r.name, ends_on: r.ends_on, days_left: r.days_left })),
        recentSocieties: recent,
      };
    });
  }
}
