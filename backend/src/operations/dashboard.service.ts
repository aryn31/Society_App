import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BillsService } from '../billing/index.js';
import { DatabaseService } from '../database/index.js';
import { PlansService } from '../plans/index.js';
import { PropertyService } from '../property/index.js';
import { ComplaintsService } from './complaints.service.js';

const months = (count: number): string[] => {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly db: DatabaseService,
    private readonly property: PropertyService,
    private readonly bills: BillsService,
    private readonly complaints: ComplaintsService,
    private readonly plans: PlansService,
  ) {}

  async get(societyId: string) {
    const trend = await Promise.all(months(6).map((period) => this.bills.summary(societyId, period)));
    const rest = await this.db.run({ societyId }, async (tx) => {
      const flats = await this.property.counts(tx);
      const bookings = await tx.selectFrom('booking').select(['id', 'title', 'event_date', 'start_time', 'end_time'])
        .where('status', '=', 'approved').where('event_date', '>=', sql<string>`CURRENT_DATE`)
        .orderBy('event_date').orderBy('start_time').limit(5).execute();
      const notices = await tx.selectFrom('notice').select(['id', 'kind', 'title', 'created_at']).orderBy('created_at', 'desc').limit(5).execute();
      const pending = await tx.selectFrom('join_request').select(sql<number>`count(*)::int`.as('n')).where('status', '=', 'pending').executeTakeFirstOrThrow();
      const count = async (query: ReturnType<typeof sql<{ n: number }>>) => (await query.execute(tx)).rows[0]!.n;
      // What is waiting for someone to act, for the strip at the top of the overview.
      const attention = {
        bookingsPending: await count(sql<{ n: number }>`SELECT count(*)::int AS n FROM booking WHERE status = 'pending' AND event_date >= CURRENT_DATE`),
        billsOverdue: await count(sql<{ n: number }>`
          SELECT count(*)::int AS n FROM bill b
          WHERE b.status <> 'cancelled' AND b.due_date < today_ist()
            AND COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocation a JOIN payment p ON p.id = a.payment_id
                          WHERE a.bill_id = b.id AND p.status = 'succeeded'), 0) < b.total_paise`),
        jobsOverdue: await count(sql<{ n: number }>`SELECT count(*)::int AS n FROM job WHERE status <> 'completed' AND due_date < CURRENT_DATE`),
      };
      const society = await tx.selectFrom('society').select('status').where('id', '=', societyId).executeTakeFirstOrThrow();
      const sub = await this.plans.current(tx, societyId);
      return {
        flats, notices, joinRequests: pending.n, attention, status: society.status,
        bookings: bookings.map((b) => ({ ...b, start_time: b.start_time.slice(0, 5), end_time: b.end_time.slice(0, 5) })),
        subscription: sub ? { plan: sub.name, ends_on: sub.ends_on } : null,
      };
    });
    const current = trend[trend.length - 1]!;
    return {
      flats: rest.flats,
      month: { period: current.period, billedPaise: current.billedPaise, collectedPaise: current.collectedPaise, pendingPaise: current.pendingPaise },
      trend: trend.map((t) => ({ period: t.period, billedPaise: t.billedPaise, collectedPaise: t.collectedPaise })),
      complaints: await this.complaints.summary(societyId),
      upcomingBookings: rest.bookings,
      recentNotices: rest.notices,
      pendingJoinRequests: rest.joinRequests,
      attention: rest.attention,
      status: rest.status,
      subscription: rest.subscription,
    };
  }
}
