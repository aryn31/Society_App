import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { DatabaseService } from '../database/index.js';
import type { FacilityDto, FacilityUpdateDto } from './community.dto.js';

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** Members see the facilities open for booking; managers see retired ones too. */
  list(societyId: string, manager: boolean) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('facility').select(['id', 'name', 'description', 'open_time', 'close_time', 'max_hours', 'active']).orderBy('name');
      if (!manager) q = q.where('active', '=', true);
      const rows = await q.execute();
      return rows.map((r) => ({ ...r, open_time: r.open_time.slice(0, 5), close_time: r.close_time.slice(0, 5) }));
    });
  }

  create(societyId: string, input: FacilityDto, actorUserId: string) {
    const open = input.openTime ?? '06:00';
    const close = input.closeTime ?? '22:00';
    if (close <= open) throw new BadRequestException('It must close after it opens');
    return this.db.run({ societyId }, async (tx) => {
      const clash = await tx.selectFrom('facility').select('id').where((eb) => eb(eb.fn('lower', ['name']), '=', input.name.toLowerCase())).executeTakeFirst();
      if (clash || input.name.toLowerCase() === 'clubhouse') throw new ConflictException('A facility with that name exists');
      const row = await tx.insertInto('facility').values({
        society_id: societyId, name: input.name, description: input.description || null,
        open_time: open, close_time: close, max_hours: input.maxHours ?? null,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'facility.created', entityType: 'facility', entityId: row.id, detail: { name: input.name } });
      return row;
    });
  }

  update(societyId: string, id: string, input: FacilityUpdateDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      if (input.active === undefined) return;
      const f = await tx.updateTable('facility').set({ active: input.active }).where('id', '=', id).returning('name').executeTakeFirst();
      if (!f) throw new NotFoundException('Facility not found');
      await this.audit.record(tx, { societyId, actorUserId, action: input.active ? 'facility.opened' : 'facility.closed', entityType: 'facility', entityId: id, detail: { name: f.name } });
    });
  }
}
