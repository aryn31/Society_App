import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { NotificationsService } from '../notifications/index.js';
import { DatabaseService, type BookingStatus, type Tx } from '../database/index.js';
import type { BookingDto } from './community.dto.js';

const COLUMNS = [
  'b.id', 'b.user_id', 'b.title', 'b.event_date', 'b.start_time', 'b.end_time', 'b.guests', 'b.note', 'b.status', 'b.created_at',
  'b.facility_id', 'f.name as facility_name',
] as const;

/** Whole hours between two HH:MM times, as a decimal. */
const hoursBetween = (start: string, end: string) => {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return (mins(end) - mins(start)) / 60;
};

@Injectable()
export class BookingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  private base(tx: Tx) {
    return tx.selectFrom('booking as b').leftJoin('facility as f', 'f.id', 'b.facility_id').select([...COLUMNS]);
  }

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
  calendar(societyId: string, facilityId?: string) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('booking').select(['event_date', 'start_time', 'end_time', 'status'])
        .where('status', 'in', ['pending', 'approved'])
        .where('event_date', '>=', sql<string>`CURRENT_DATE`);
      q = facilityId ? q.where('facility_id', '=', facilityId) : q.where('facility_id', 'is', null);
      return q.orderBy('event_date').orderBy('start_time').limit(200).execute()
        .then((rows) => rows.map((r) => ({ ...r, start_time: r.start_time.slice(0, 5), end_time: r.end_time.slice(0, 5) })));
    });
  }

  listAll(societyId: string, page: { limit: number; offset: number }, status?: BookingStatus, facilityId?: string) {
    return this.db.run({ societyId }, async (tx) => {
      let q = this.base(tx).orderBy('b.event_date', 'desc').orderBy('b.start_time', 'desc');
      if (status) q = q.where('b.status', '=', status);
      if (facilityId) q = q.where('b.facility_id', '=', facilityId);
      return this.named(tx, await q.limit(page.limit).offset(page.offset).execute());
    });
  }

  listMine(societyId: string, userId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, async (tx) =>
      this.named(tx, await this.base(tx).where('b.user_id', '=', userId)
        .orderBy('b.event_date', 'desc').orderBy('b.start_time', 'desc').limit(page.limit).offset(page.offset).execute()),
    );
  }

  create(societyId: string, userId: string, input: BookingDto) {
    if (input.end <= input.start) throw new BadRequestException('The end time must be after the start time');
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ today: string }>`SELECT CURRENT_DATE AS today`.execute(tx);
      if (input.date < rows[0]!.today) throw new BadRequestException('Choose a date that is not in the past');
      const facility = await this.facility(tx, input);
      await this.assertFree(tx, societyId, input.date, input.start, input.end, undefined, input.facilityId ?? null);
      const row = await tx.insertInto('booking')
        .values({
          society_id: societyId, user_id: userId, facility_id: input.facilityId ?? null, title: input.title, event_date: input.date,
          start_time: input.start, end_time: input.end, guests: input.guests ?? null, note: input.note || null,
        })
        .returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId: userId, action: 'booking.requested', entityType: 'booking', entityId: row.id,
        detail: { name: input.title, date: input.date },
      });
      const managers = await this.notifications.idsWithRole(tx, societyId, ['society_admin', 'committee']);
      await this.notifications.notify(tx, societyId, managers.filter((m) => m !== userId), {
        kind: 'booking', title: `${facility} requested: ${input.title}`, body: `${input.date}, ${input.start}–${input.end}`,
        link: `/society/${societyId}/clubhouse`,
      });
      return row;
    });
  }

  /** Only approved bookings block a slot; the lock stops two approvals racing. */
  /** The facility must exist and be open; its hours and longest booking are enforced. Returns its name. */
  private async facility(tx: Tx, input: { facilityId?: string; start: string; end: string }): Promise<string> {
    if (!input.facilityId) return 'Clubhouse';
    const f = await tx.selectFrom('facility').select(['name', 'open_time', 'close_time', 'max_hours', 'active']).where('id', '=', input.facilityId).executeTakeFirst();
    if (!f) throw new BadRequestException('That facility does not exist');
    if (!f.active) throw new BadRequestException(`${f.name} is not open for booking`);
    if (input.start < f.open_time.slice(0, 5) || input.end > f.close_time.slice(0, 5)) {
      throw new BadRequestException(`${f.name} can be booked between ${f.open_time.slice(0, 5)} and ${f.close_time.slice(0, 5)}`);
    }
    if (f.max_hours && hoursBetween(input.start, input.end) > f.max_hours) {
      throw new BadRequestException(`${f.name} can be booked for at most ${f.max_hours} hour${f.max_hours > 1 ? 's' : ''} at a time`);
    }
    return f.name;
  }

  private async assertFree(tx: Tx, societyId: string, date: string, start: string, end: string, exceptId?: string, facilityId: string | null = null) {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + societyId}))`.execute(tx);
    let q = tx.selectFrom('booking').select('id')
      .where('event_date', '=', date).where('status', '=', 'approved')
      .where('start_time', '<', end).where('end_time', '>', start)
      .where((eb) => (facilityId ? eb('facility_id', '=', facilityId) : eb('facility_id', 'is', null)));
    if (exceptId) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw new ConflictException('That is already booked for that time');
  }

  decide(societyId: string, bookingId: string, decision: 'approved' | 'rejected', actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const b = await tx.selectFrom('booking').select(['id', 'user_id', 'title', 'event_date', 'start_time', 'end_time', 'status', 'facility_id'])
        .where('id', '=', bookingId).forUpdate().executeTakeFirst();
      if (!b) throw new NotFoundException('Booking not found');
      const name = b.facility_id ? (await tx.selectFrom('facility').select('name').where('id', '=', b.facility_id).executeTakeFirst())?.name ?? 'Facility' : 'Clubhouse';
      if (b.status !== 'pending') throw new ConflictException('This booking has already been decided');
      if (decision === 'approved') {
        await this.assertFree(tx, societyId, b.event_date, b.start_time, b.end_time, b.id, b.facility_id);
      }
      await tx.updateTable('booking').set({ status: decision, decided_by: actorUserId, decided_at: new Date() })
        .where('id', '=', b.id).execute();
      await this.audit.record(tx, {
        societyId, actorUserId, action: `booking.${decision}`, entityType: 'booking', entityId: b.id,
        detail: { name: b.title, date: b.event_date },
      });
      await this.notifications.notify(tx, societyId, [b.user_id], {
        kind: 'booking', title: `${name} booking ${decision}: ${b.title}`,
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
