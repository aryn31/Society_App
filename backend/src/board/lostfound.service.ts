import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { LostFoundDto, LostFoundQuery } from './board.dto.js';

@Injectable()
export class LostFoundService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  list(societyId: string, query: LostFoundQuery, user: Principal) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('lost_found_item as i').innerJoin('app_user as u', 'u.id', 'i.reported_by')
        .select(['i.id', 'i.kind', 'i.title', 'i.description', 'i.place', 'i.happened_on', 'i.contact_phone', 'i.status', 'i.resolved_note', 'i.resolved_at', 'i.created_at', 'u.name as reported_by_name'])
        .select(sql<boolean>`(i.reported_by = ${user.userId})`.as('is_mine'))
        .where('i.status', '<>', 'removed')
        .orderBy(sql`coalesce(i.resolved_at, i.created_at)`, 'desc').orderBy('i.id');
      q = q.where('i.status', '=', query.status ?? 'open');
      if (query.kind) q = q.where('i.kind', '=', query.kind);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  report(societyId: string, input: LostFoundDto, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
      if (input.date > today) throw new BadRequestException('The date cannot be in the future');
      const row = await tx.insertInto('lost_found_item').values({
        society_id: societyId, kind: input.kind, title: input.title, description: input.description || null, place: input.place || null,
        happened_on: input.date, contact_phone: input.contactPhone || null, reported_by: user.userId,
      }).returning('id').executeTakeFirstOrThrow();
      // Guards hear about found items so the item can be kept at the gate and handed over.
      if (input.kind === 'found') {
        const guards = await this.notifications.idsWithRole(tx, societyId, ['guard']);
        await this.notifications.notify(tx, societyId, guards.filter((g) => g !== user.userId), {
          kind: 'lost_found', title: `Found: ${input.title}`, link: `/society/${societyId}/lost-found`,
        });
      }
      return row;
    });
  }

  /** The reporter, or a moderator (admin or committee), marks it returned or found. */
  resolve(societyId: string, id: string, note: string | undefined, user: Principal, moderator = false) {
    return this.db.run({ societyId }, async (tx) => {
      const i = await this.item(tx, id);
      if (i.reported_by !== user.userId && !moderator) throw new ForbiddenException('Only the person who reported this, or a moderator, can close it');
      if (i.status !== 'open') throw new ConflictException('This is already closed');
      await tx.updateTable('lost_found_item').set({ status: 'resolved', resolved_note: note || null, resolved_at: new Date() }).where('id', '=', id).execute();
    });
  }

  remove(societyId: string, id: string, reason: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const i = await this.item(tx, id);
      if (i.status === 'removed') throw new ConflictException('This was already removed');
      await tx.updateTable('lost_found_item').set({ status: 'removed', removed_reason: reason }).where('id', '=', id).execute();
      await this.notifications.notify(tx, societyId, [i.reported_by], { kind: 'lost_found_removed', title: `Your report "${i.title}" was removed`, body: reason, link: `/society/${societyId}/lost-found` });
      await this.audit.record(tx, { societyId, actorUserId, action: 'lost_found.removed', entityType: 'lost_found_item', entityId: id, detail: { title: i.title } });
    });
  }

  private async item(tx: Parameters<Parameters<DatabaseService['run']>[1]>[0], id: string) {
    const i = await tx.selectFrom('lost_found_item').select(['reported_by', 'status', 'title']).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!i) throw new NotFoundException('Report not found');
    return i;
  }
}
