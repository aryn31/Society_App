import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { NotificationsService } from '../notifications/index.js';
import { DatabaseService, type BookingStatus, type Tx } from '../database/index.js';
import type { BookingDto } from './community.dto.js';

const COLUMNS = [
  'id', 'user_id', 'title', 'event_date', 'start_time', 'end_time', 'guests', 'note', 'status', 'created_at',
] as const;

@Injectable()
export class BookingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  private async named(tx: Tx, rows: { user_id: string; start_time: string; end_time: string }[]) {
    const people = await this.users.findPublicByIds(tx, [...new Set(rows.map((r) => r.user_id))]);
    const byId = new Map(people.map((p) => [p.id, p.name]));
    return rows.map((r) => ({
      ...r,
      start_time: r.start_time.slice(0, 5),
      end_time: r.end_time.slice(0, 5),
      booked_by: byId.get(r.user_id) ?? null,
    }));
  }

  /** The clubhouse calendar: dates that are taken, with no personal details. */
  calendar(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('booking').select(['event_date', 'start_time', 'end_time', 'status'])
        .where('status', 'in', ['pending', 'approved'])
        .where('event_date', '>=', sql<string>`CURRENT_DATE`)
        .orderBy('event_date').orderBy('start_time').limit(200).execute()
        .then((rows) => rows.map((r) => ({ ...r, start_time: r.start_time.slice(0, 5), end_time: r.end_time.slice(0, 5) }))),
    );
  }

  listAll(societyId: string, page: { limit: number; offset: number }, status?: BookingStatus) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('booking').select(COLUMNS).orderBy('event_date', 'desc').orderBy('start_time', 'desc');
      if (status) q = q.where('status', '=', status);
      return this.named(tx, await q.limit(page.limit).offset(page.offset).execute());
    });
  }

  listMine(societyId: string, userId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, async (tx) =>
      this.named(tx, await tx.selectFrom('booking').select(COLUMNS).where('user_id', '=', userId)
        .orderBy('event_date', 'desc').orderBy('start_time', 'desc').limit(page.limit).offset(page.offset).execute()),
    );
  }

  create(societyId: string, userId: string, input: BookingDto) {
    if (input.end <= input.start) throw new BadRequestException('The end time must be after the start time');
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ today: string }>`SELECT CURRENT_DATE AS today`.execute(tx);
      if (input.date < rows[0]!.today) throw new BadRequestException('Choose a date that is not in the past');
      await this.assertFree(tx, societyId, input.date, input.start, input.end);
      const row = await tx.insertInto('booking')
        .values({
          society_id: societyId, user_id: userId, title: input.title, event_date: input.date,
          start_time: input.start, end_time: input.end, guests: input.guests ?? null, note: input.note || null,
        })
        .returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId: userId, action: 'booking.requested', entityType: 'booking', entityId: row.id,
        detail: { name: input.title, date: input.date },
      });
      const managers = await this.notifications.idsWithRole(tx, societyId, ['society_admin', 'committee']);
      await this.notifications.notify(tx, societyId, managers.filter((m) => m !== userId), {
        kind: 'booking', title: `Clubhouse requested: ${input.title}`, body: `${input.date}, ${input.start}–${input.end}`,
        link: `/society/${societyId}/clubhouse`,
      });
      return row;
    });
  }

  /** Only approved bookings block a slot; the lock stops two approvals racing. */
  private async assertFree(tx: Tx, societyId: string, date: string, start: string, end: string, exceptId?: string) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + societyId}))`.execute(tx);
    let q = tx.selectFrom('booking').select('id')
      .where('event_date', '=', date).where('status', '=', 'approved')
      .where('start_time', '<', end).where('end_time', '>', start);
    if (exceptId) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw new ConflictException('The clubhouse is already booked for that time');
  }

  decide(societyId: string, bookingId: string, decision: 'approved' | 'rejected', actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const b = await tx.selectFrom('booking').select(['id', 'user_id', 'title', 'event_date', 'start_time', 'end_time', 'status'])
        .where('id', '=', bookingId).forUpdate().executeTakeFirst();
      if (!b) throw new NotFoundException('Booking not found');
      if (b.status !== 'pending') throw new ConflictException('This booking has already been decided');
      if (decision === 'approved') {
        await this.assertFree(tx, societyId, b.event_date, b.start_time, b.end_time, b.id);
      }
      await tx.updateTable('booking').set({ status: decision, decided_by: actorUserId, decided_at: new Date() })
        .where('id', '=', b.id).execute();
      await this.audit.record(tx, {
        societyId, actorUserId, action: `booking.${decision}`, entityType: 'booking', entityId: b.id,
        detail: { name: b.title, date: b.event_date },
      });
      await this.notifications.notify(tx, societyId, [b.user_id], {
        kind: 'booking', title: `Clubhouse booking ${decision}: ${b.title}`,
        body: `Your request for ${b.event_date}, ${b.start_time.slice(0, 5)}–${b.end_time.slice(0, 5)} was ${decision}.`,
        link: `/society/${societyId}/clubhouse`,
      });
    });
  }

  /** The person who booked, or a manager, may cancel before it happens. */
  cancel(societyId: string, bookingId: string, actorUserId: string, isManager: boolean) {
    return this.db.run({ societyId }, async (tx) => {
      const b = await tx.selectFrom('booking').select(['id', 'user_id', 'title', 'event_date', 'status'])
        .where('id', '=', bookingId).forUpdate().executeTakeFirst();
      if (!b || (!isManager && b.user_id !== actorUserId)) throw new NotFoundException('Booking not found');
      if (b.status !== 'pending' && b.status !== 'approved') throw new ConflictException('This booking can no longer be cancelled');
      await tx.updateTable('booking').set({ status: 'cancelled' }).where('id', '=', b.id).execute();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'booking.cancelled', entityType: 'booking', entityId: b.id,
        detail: { name: b.title, date: b.event_date },
      });
    });
  }
}
