import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { DatabaseService } from '../database/index.js';
import type { BlacklistDto, BlacklistQuery } from './community.dto.js';

@Injectable()
export class BlacklistService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  list(societyId: string, query: BlacklistQuery) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('blacklist_entry')
        .select(['id', 'kind', 'name', 'phone', 'flat_label', 'vehicle_number', 'reason', 'created_by', 'created_at', 'lifted_at', 'lift_note'])
        .orderBy('created_at', 'desc');
      const show = query.show ?? 'active';
      if (show === 'active') q = q.where('lifted_at', 'is', null);
      if (show === 'lifted') q = q.where('lifted_at', 'is not', null);
      if (query.kind) q = q.where('kind', '=', query.kind);
      if (query.search) {
        const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
        q = q.where((eb) => eb.or([
          eb('name', 'ilike', like), eb('phone', 'ilike', like),
          eb('flat_label', 'ilike', like), eb('vehicle_number', 'ilike', like),
        ]));
      }
      const rows = await q.limit(query.limit).offset(query.offset).execute();
      const people = await this.users.findPublicByIds(tx, [...new Set(rows.map((r) => r.created_by))]);
      const byId = new Map(people.map((p) => [p.id, p.name]));
      return rows.map(({ created_by, ...r }) => ({ ...r, added_by: byId.get(created_by) ?? null }));
    });
  }

  add(societyId: string, input: BlacklistDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('blacklist_entry')
        .values({
          society_id: societyId, kind: input.kind, name: input.name, phone: input.phone || null,
          flat_label: input.flat || null, vehicle_number: input.vehicleNumber?.toUpperCase() || null,
          reason: input.reason, created_by: actorUserId,
        })
        .returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'blacklist.added', entityType: 'blacklist', entityId: row.id,
        detail: { name: input.name, kind: input.kind },
      });
      return row;
    });
  }

  lift(societyId: string, id: string, note: string | undefined, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.selectFrom('blacklist_entry').select(['id', 'name', 'lifted_at'])
        .where('id', '=', id).forUpdate().executeTakeFirst();
      if (!row) throw new NotFoundException('Entry not found');
      if (row.lifted_at) throw new ConflictException('Already removed from the blacklist');
      await tx.updateTable('blacklist_entry')
        .set({ lifted_at: new Date(), lifted_by: actorUserId, lift_note: note || null })
        .where('id', '=', id).execute();
      await this.audit.record(tx, {
        societyId, actorUserId, action: 'blacklist.lifted', entityType: 'blacklist', entityId: id,
        detail: { name: row.name },
      });
    });
  }
}
