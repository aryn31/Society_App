import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService } from '../database/index.js';

@Injectable()
export class ParkingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  overview(societyId: string) {
    return this.db.run({ societyId }, async (tx) => ({
      slots: await tx.selectFrom('parking_slot as p')
        .innerJoin('flat as f', 'f.id', 'p.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
        .leftJoin('vehicle as v', 'v.id', 'p.vehicle_id')
        .select(['p.id', 'p.number', 'p.flat_id', 'f.number as flat_number', 't.name as tower', 'p.vehicle_id', 'v.number as vehicle_number'])
        .orderBy('p.number').execute(),
      vehicles: await tx.selectFrom('vehicle').select(['id', 'flat_id', 'number', 'kind']).orderBy('number').execute(),
      visitorSlots: await tx.selectFrom('visitor_slot as s')
        .leftJoin('visitor as v', (j) => j.onRef('v.slot_id', '=', 's.id').on('v.status', '=', 'inside'))
        .select(['s.id', 's.number', 'v.id as visitor_id', 'v.name as visitor_name'])
        .orderBy('s.number').execute(),
    }));
  }

  assignVehicle(societyId: string, slotId: string, vehicleId: string | undefined, actorUserId: string, resident?: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const slot = await tx.selectFrom('parking_slot').select(['id', 'number', 'flat_id']).where('id', '=', slotId).forUpdate().executeTakeFirst();
      if (!slot) throw new NotFoundException('Parking slot not found');
      if (resident) {
        // A resident may only manage the slots of a flat they live in.
        const lives = await tx.selectFrom('occupancy').select('id').where('flat_id', '=', slot.flat_id)
          .where('email', '=', resident.email).where('moved_out', 'is', null).executeTakeFirst();
        if (!lives) throw new ForbiddenException('That is not your slot');
      }
      if (vehicleId) {
        const vehicle = await tx.selectFrom('vehicle').select(['id', 'flat_id']).where('id', '=', vehicleId).executeTakeFirst();
        if (!vehicle || vehicle.flat_id !== slot.flat_id) throw new BadRequestException('That vehicle does not belong to this slot\'s flat');
        const other = await tx.selectFrom('parking_slot').select('number').where('vehicle_id', '=', vehicleId).where('id', '<>', slotId).executeTakeFirst();
        if (other) throw new ConflictException(`That vehicle already has slot ${other.number}`);
      }
      await tx.updateTable('parking_slot').set({ vehicle_id: vehicleId ?? null }).where('id', '=', slotId).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'parking.vehicle_set', entityType: 'parking_slot', entityId: slotId, detail: { name: slot.number } });
    });
  }

  addVisitorSlot(societyId: string, number: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const clash = await tx.selectFrom('visitor_slot').select('id').where((eb) => eb(eb.fn('lower', ['number']), '=', number.toLowerCase())).executeTakeFirst();
      if (clash) throw new ConflictException('A visitor slot with that number exists');
      const row = await tx.insertInto('visitor_slot').values({ society_id: societyId, number }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'visitor_slot.added', entityType: 'visitor_slot', entityId: row.id, detail: { name: number } });
      return row;
    });
  }

  removeVisitorSlot(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const used = await tx.selectFrom('visitor').select('id').where('slot_id', '=', id).limit(1).executeTakeFirst();
      if (used) throw new ConflictException('Visitors have used this slot, so it cannot be removed');
      const gone = await tx.deleteFrom('visitor_slot').where('id', '=', id).returning('number').executeTakeFirst();
      if (!gone) throw new NotFoundException('Visitor slot not found');
      await this.audit.record(tx, { societyId, actorUserId, action: 'visitor_slot.removed', entityType: 'visitor_slot', entityId: id, detail: { name: gone.number } });
    });
  }

  /** Puts a visitor who is inside into a free visitor slot, or frees them when no slot is given. */
  assignVisitor(societyId: string, visitorId: string, slotId: string | undefined, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const v = await tx.selectFrom('visitor').select(['id', 'status']).where('id', '=', visitorId).forUpdate().executeTakeFirst();
      if (!v) throw new NotFoundException('Visitor not found');
      if (v.status !== 'inside') throw new ConflictException('Only a visitor who is inside can be given a parking slot');
      if (slotId) {
        if (!(await tx.selectFrom('visitor_slot').select('id').where('id', '=', slotId).executeTakeFirst())) throw new BadRequestException('That visitor slot does not exist');
        const busy = await tx.selectFrom('visitor').select('name').where('slot_id', '=', slotId).where('status', '=', 'inside').where('id', '<>', visitorId).executeTakeFirst();
        if (busy) throw new ConflictException(`That slot is in use by ${busy.name}`);
      }
      await tx.updateTable('visitor').set({ slot_id: slotId ?? null }).where('id', '=', visitorId).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'visitor.slot_set', entityType: 'visitor', entityId: visitorId });
    });
  }

  /** What the guard needs to know about a vehicle at the gate. */
  async checkVehicle(societyId: string, raw: string) {
    const number = raw.replace(/[\s-]/g, '').toUpperCase();
    if (number.length < 3) throw new BadRequestException('Enter at least 3 characters of the vehicle number');
    const norm = (col: string) => sql<string>`upper(regexp_replace(${sql.ref(col)}, '[\s-]', '', 'g'))`;
    return this.db.run({ societyId }, async (tx) => {
      const resident = await tx.selectFrom('vehicle as v')
        .innerJoin('flat as f', 'f.id', 'v.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
        .leftJoin('parking_slot as p', 'p.vehicle_id', 'v.id')
        .select(['v.number', 'v.kind', 'f.number as flat_number', 't.name as tower', 'p.number as slot_number'])
        .where(norm('v.number'), '=', number).execute();
      const expected = await tx.selectFrom('visitor as v')
        .innerJoin('flat as f', 'f.id', 'v.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
        .select(['v.id', 'v.name', 'v.status', 'v.expected_on', 'f.number as flat_number', 't.name as tower'])
        .where(norm('v.vehicle_number'), '=', number)
        .where((eb) => eb.or([eb('v.status', 'in', ['waiting', 'approved', 'inside']), eb.and([eb('v.status', '=', 'expected'), eb('v.expected_on', '=', sql<string>`CURRENT_DATE`)])]))
        .execute();
      const blacklisted = await tx.selectFrom('blacklist_entry').select(['name', 'reason'])
        .where('lifted_at', 'is', null).where(norm('vehicle_number'), '=', number).execute();
      return { number, resident, expected, blacklisted };
    });
  }
}
