import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { ROLES } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { EventDto, EventQuery, RsvpDto } from './engage.dto.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  list(societyId: string, query: EventQuery, user: Principal) {
    return this.db.run({ societyId }, (tx) => {
      const over = sql<boolean>`coalesce(e.ends_at, e.starts_at) < now()`;
      let q = tx.selectFrom('event as e')
        .select(['e.id', 'e.title', 'e.description', 'e.location', 'e.starts_at', 'e.ends_at', 'e.capacity', 'e.cancelled_at'])
        .select((eb) => eb.selectFrom('event_rsvp as r').select(sql<number>`coalesce(sum(1 + r.guests), 0)::int`.as('n')).whereRef('r.event_id', '=', 'e.id').as('seats_taken'))
        .select((eb) => eb.selectFrom('event_rsvp as r').select('r.guests').whereRef('r.event_id', '=', 'e.id').where('r.user_id', '=', user.userId).as('my_guests'));
      q = query.when === 'past'
        ? q.where(over).orderBy('e.starts_at', 'desc')
        : q.where(sql<boolean>`not (${over})`).orderBy('e.starts_at');
      return q.orderBy('e.id').limit(query.limit).offset(query.offset).execute();
    });
  }

  create(societyId: string, input: EventDto, actorUserId: string) {
    const starts = new Date(input.startsAt);
    const ends = input.endsAt ? new Date(input.endsAt) : null;
    if (ends && ends < starts) throw new BadRequestException('The event cannot end before it starts');
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('event').values({
        society_id: societyId, title: input.title, description: input.description || null, location: input.location || null,
        starts_at: starts, ends_at: ends, capacity: input.capacity ?? null, created_by: actorUserId,
      }).returning('id').executeTakeFirstOrThrow();
      const everyone = await this.notifications.idsWithRole(tx, societyId, ROLES);
      await this.notifications.notify(tx, societyId, everyone.filter((id) => id !== actorUserId), {
        kind: 'event_new', title: `New event: ${input.title}`, link: `/society/${societyId}/events`,
      });
      await this.audit.record(tx, { societyId, actorUserId, action: 'event.created', entityType: 'event', entityId: row.id, detail: { title: input.title } });
      return row;
    });
  }

  cancel(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const e = await tx.selectFrom('event').select(['title', 'cancelled_at']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!e) throw new NotFoundException('Event not found');
      if (e.cancelled_at) throw new ConflictException('This event is already cancelled');
      await tx.updateTable('event').set({ cancelled_at: new Date() }).where('id', '=', id).execute();
      const going = (await tx.selectFrom('event_rsvp').select('user_id').where('event_id', '=', id).execute()).map((r) => r.user_id);
      await this.notifications.notify(tx, societyId, going, { kind: 'event_cancelled', title: `Cancelled: ${e.title}`, link: `/society/${societyId}/events` });
      await this.audit.record(tx, { societyId, actorUserId, action: 'event.cancelled', entityType: 'event', entityId: id, detail: { title: e.title } });
    });
  }

  rsvp(societyId: string, id: string, input: RsvpDto, user: Principal) {
    const guests = input.guests ?? 0;
    return this.db.run({ societyId }, async (tx) => {
      // The lock on the event row makes two people taking the last seats queue up.
      const e = await tx.selectFrom('event').select(['capacity', 'cancelled_at', 'starts_at', 'ends_at']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!e) throw new NotFoundException('Event not found');
      if (e.cancelled_at) throw new ConflictException('This event is cancelled');
      if ((e.ends_at ?? e.starts_at) < new Date()) throw new ConflictException('This event is over');
      if (e.capacity) {
        const taken = (await tx.selectFrom('event_rsvp').select(sql<number>`coalesce(sum(1 + guests), 0)::int`.as('n'))
          .where('event_id', '=', id).where('user_id', '<>', user.userId).executeTakeFirstOrThrow()).n;
        if (taken + 1 + guests > e.capacity) throw new ConflictException('There is not enough room left for that many people');
      }
      await tx.insertInto('event_rsvp').values({ society_id: societyId, event_id: id, user_id: user.userId, guests })
        .onConflict((oc) => oc.columns(['event_id', 'user_id']).doUpdateSet({ guests })).execute();
    });
  }

  unrsvp(societyId: string, id: string, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      await tx.deleteFrom('event_rsvp').where('event_id', '=', id).where('user_id', '=', user.userId).execute();
    });
  }

  attendees(societyId: string, id: string) {
    return this.db.run({ societyId }, async (tx) => {
      const rows = await tx.selectFrom('event_rsvp').select(['user_id', 'guests', 'created_at']).where('event_id', '=', id).orderBy('created_at').execute();
      const names = new Map((await tx.selectFrom('app_user').select(['id', 'name']).where('id', 'in', rows.length ? rows.map((r) => r.user_id) : ['00000000-0000-0000-0000-000000000000']).execute()).map((u) => [u.id, u.name]));
      return rows.map((r) => ({ name: names.get(r.user_id) ?? 'Unknown', guests: r.guests }));
    });
  }
}
