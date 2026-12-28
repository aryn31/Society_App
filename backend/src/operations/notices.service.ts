import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { sql } from 'kysely';
import { ROLES } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { DatabaseService, type Role, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { NoticeDto } from './operations.dto.js';

const KIND_NAMES = { notice: 'Notice', circular: 'Circular', water: 'Water update', power: 'Power update' };

@Injectable()
export class NoticesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Managers see every notice; everyone else sees what is addressed to them. */
  list(societyId: string, reader: { userId: string; email: string; roles: Role[]; manager: boolean }, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('notice').select(['id', 'kind', 'title', 'body', 'audience', 'expires_at', 'created_by', 'created_at'])
        .select(sql<string[]>`COALESCE((SELECT array_agg(t.value ORDER BY t.value) FROM notice_target t WHERE t.notice_id = notice.id), '{}')`.as('targets'));
      // An expired notice is gone at once, even before the sweep below deletes it.
      q = q.where((eb) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', sql<Date>`now()`)]));
      if (!reader.manager) {
        const mine = sql`(SELECT o.flat_id::text FROM occupancy o WHERE o.email = ${reader.email} AND o.moved_out IS NULL)`;
        q = q.where(sql<boolean>`(
          notice.audience = 'all'
          OR (notice.audience = 'role' AND EXISTS (SELECT 1 FROM notice_target t WHERE t.notice_id = notice.id AND t.value = ANY(${reader.roles}::text[])))
          OR (notice.audience = 'flat' AND EXISTS (SELECT 1 FROM notice_target t WHERE t.notice_id = notice.id AND t.value IN ${mine}))
          OR (notice.audience = 'tower' AND EXISTS (SELECT 1 FROM notice_target t JOIN flat f ON f.tower_id::text = t.value
                                                    WHERE t.notice_id = notice.id AND f.id::text IN ${mine}))
        )`);
      }
      const rows = await q.orderBy('created_at', 'desc').orderBy('id').limit(page.limit).offset(page.offset).execute();
      const names = new Map((await this.users.findPublicByIds(tx, [...new Set(rows.map((r) => r.created_by))])).map((u) => [u.id, u.name]));
      return rows.map(({ created_by, ...r }) => ({ ...r, posted_by: names.get(created_by) ?? null }));
    });
  }

  private async validate(tx: Tx, input: NoticeDto): Promise<string[]> {
    if (input.audience === 'all') return [];
    const targets = [...new Set(input.targets ?? [])];
    if (input.audience === 'role') {
      if (!targets.every((t) => ROLES.includes(t as Role))) throw new BadRequestException('Unknown role');
    } else {
      if (!targets.every((t) => isUUID(t))) throw new BadRequestException('Unknown tower or flat');
      const table = input.audience === 'tower' ? 'tower' : 'flat';
      const found = await tx.selectFrom(table).select('id').where('id', 'in', targets).execute();
      if (found.length !== targets.length) throw new BadRequestException(`Unknown ${input.audience}`);
    }
    return targets;
  }

  /** Everyone a notice is addressed to who has a sign-in here. */
  private async recipients(tx: Tx, societyId: string, audience: NoticeDto['audience'], targets: string[]): Promise<string[]> {
    if (audience === 'all') return this.notifications.idsWithRole(tx, societyId, ['society_admin', 'treasurer', 'committee', 'resident', 'guard', 'staff']);
    if (audience === 'role') return this.notifications.idsWithRole(tx, societyId, targets);
    const flats = audience === 'flat'
      ? sql`${targets}::uuid[]`
      : sql`(SELECT f.id FROM flat f WHERE f.tower_id = ANY(${targets}::uuid[]))`;
    const { rows } = await sql<{ id: string }>`
      SELECT DISTINCT u.id FROM app_user u
      JOIN occupancy o ON o.email = u.email AND o.moved_out IS NULL
      JOIN membership m ON m.user_id = u.id AND m.society_id = ${societyId} AND m.ended_at IS NULL
      WHERE o.flat_id = ANY(${flats})`.execute(tx);
    return rows.map((r) => r.id);
  }

  create(societyId: string, userId: string, input: NoticeDto) {
    return this.db.run({ societyId }, async (tx) => {
      const targets = await this.validate(tx, input);
      const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
      if (expiresAt && expiresAt.getTime() <= Date.now()) throw new BadRequestException('The time to delete the notice must be in the future');
      const row = await tx.insertInto('notice')
        .values({ society_id: societyId, kind: input.kind, title: input.title, body: input.body, audience: input.audience, expires_at: expiresAt, created_by: userId })
        .returning('id').executeTakeFirstOrThrow();
      if (targets.length) {
        await tx.insertInto('notice_target').values(targets.map((value) => ({ society_id: societyId, notice_id: row.id, value }))).execute();
      }
      await this.audit.record(tx, {
        societyId, actorUserId: userId, action: 'notice.published', entityType: 'notice', entityId: row.id,
        detail: { name: input.title, audience: input.audience, ...(expiresAt && { expiresAt: expiresAt.toISOString() }) },
      });
      const to = (await this.recipients(tx, societyId, input.audience, targets)).filter((u) => u !== userId);
      await this.notifications.notify(tx, societyId, to, {
        kind: 'notice', title: `${KIND_NAMES[input.kind]}: ${input.title}`, body: input.body, link: `/society/${societyId}/notices`,
      });
      return row;
    });
  }

  remove(societyId: string, id: string, userId: string) {
    return this.db.run({ societyId }, async (tx) => {
      await tx.deleteFrom('notice_target').where('notice_id', '=', id).execute();
      const gone = await tx.deleteFrom('notice').where('id', '=', id).returning('title').executeTakeFirst();
      if (!gone) throw new NotFoundException('Notice not found');
      await this.audit.record(tx, { societyId, actorUserId: userId, action: 'notice.deleted', entityType: 'notice', entityId: id, detail: { name: gone.title } });
    });
  }

  /** Deletes the notices whose time is up. */
  sweep(societyId: string): Promise<number> {
    return this.db.run({ societyId }, async (tx) => {
      const due = await tx.selectFrom('notice').select(['id', 'title']).where('expires_at', '<=', sql<Date>`now()`).forUpdate().execute();
      for (const n of due) {
        await tx.deleteFrom('notice_target').where('notice_id', '=', n.id).execute();
        await tx.deleteFrom('notice').where('id', '=', n.id).execute();
        await this.audit.record(tx, { societyId, actorUserId: null, action: 'notice.expired', entityType: 'notice', entityId: n.id, detail: { name: n.title } });
      }
      return due.length;
    });
  }
}
