import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import { UsersService, type Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import type { CreateFlatDto, FamilyMemberDto, FlatDetailsDto, FlatQuery, HelperDto, ParkingSlotDto, ResidentDto, VehicleDto } from './property.dto.js';

const flatValues = (input: FlatDetailsDto) => ({
  number: input.number,
  floor: input.floor ?? null,
  type: input.type || null,
  area_sqft: input.areaSqft ?? null,
});

@Injectable()
export class PropertyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly memberships: MembershipsService,
    private readonly invitations: InvitationsService,
  ) {}

  // Every query runs in the society's scope; row-level security does the filtering.
  private in<T>(societyId: string, work: (tx: Tx) => Promise<T>) {
    return this.db.run({ societyId }, work);
  }

  private record(tx: Tx, societyId: string, actorUserId: string, action: string, entityId: string, detail: Record<string, unknown> = {}) {
    return this.audit.record(tx, { societyId, actorUserId, action, entityType: action.split('.')[0]!, entityId, detail });
  }

  // --- counts -----------------------------------------------------------------

  async counts(tx: Tx) {
    const { rows } = await sql<{ towers: number; flats: number; occupied: number; rented: number; residents: number }>`
      SELECT (SELECT count(*) FROM tower)::int AS towers,
             (SELECT count(*) FROM flat)::int AS flats,
             (SELECT count(DISTINCT flat_id) FROM occupancy WHERE moved_out IS NULL AND lives_here)::int AS occupied,
             (SELECT count(DISTINCT flat_id) FROM occupancy WHERE moved_out IS NULL AND lives_here AND relation = 'tenant')::int AS rented,
             (SELECT count(*) FROM occupancy WHERE moved_out IS NULL)::int AS residents`.execute(tx);
    const counts = rows[0]!;
    return { ...counts, vacant: counts.flats - counts.occupied };
  }

  summary(societyId: string) {
    return this.in(societyId, (tx) => this.counts(tx));
  }

  // --- towers and flats -------------------------------------------------------

  listTowers(societyId: string) {
    return this.in(societyId, (tx) => tx.selectFrom('tower').select(['id', 'name'])
      .select(sql<number>`(SELECT count(*) FROM flat f WHERE f.tower_id = tower.id)::int`.as('flats'))
      .select(sql<number>`(SELECT count(DISTINCT o.flat_id) FROM occupancy o JOIN flat f ON f.id = o.flat_id
                           WHERE f.tower_id = tower.id AND o.moved_out IS NULL AND o.lives_here)::int`.as('occupied'))
      .orderBy('name').execute());
  }

  private like(search: string) {
    return `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  }

  /** Directory: who is this person or vehicle, and which flat do they belong to. */
  lookup(societyId: string, query: { search?: string; limit: number; offset: number }) {
    return this.in(societyId, async (tx) => {
      if (!query.search) return { people: [], vehicles: [] };
      const like = this.like(query.search);
      const people = await tx.selectFrom('occupancy')
        .innerJoin('flat', 'flat.id', 'occupancy.flat_id')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['occupancy.id', 'occupancy.name', 'occupancy.relation', 'occupancy.phone', 'occupancy.email',
          'occupancy.lives_here', 'flat.id as flat_id', 'flat.number', 'tower.name as tower'])
        .where('occupancy.moved_out', 'is', null)
        .where((eb) => eb.or([
          eb('occupancy.name', 'ilike', like), eb('occupancy.phone', 'ilike', like), eb('occupancy.email', 'ilike', like),
          eb(sql`tower.name || '-' || flat.number`, 'ilike', like),
        ]))
        .orderBy('occupancy.name').limit(query.limit).offset(query.offset).execute();
      const vehicles = await tx.selectFrom('vehicle')
        .innerJoin('flat', 'flat.id', 'vehicle.flat_id')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['vehicle.id', 'vehicle.number', 'vehicle.kind', 'flat.id as flat_id', 'flat.number as flat_number', 'tower.name as tower'])
        .where((eb) => eb.or([eb('vehicle.number', 'ilike', like), eb(sql`tower.name || '-' || flat.number`, 'ilike', like)]))
        .orderBy('vehicle.number').limit(query.limit).execute();
      // Flag anyone on the active blacklist, without revealing the reason.
      const listed = await tx.selectFrom('blacklist_entry').select(['name', 'phone', 'vehicle_number']).where('lifted_at', 'is', null).execute();
      const digits = (v: string | null) => (v ?? '').replace(/\D/g, '').slice(-10);
      const plate = (v: string | null) => (v ?? '').replace(/\s|-/g, '').toUpperCase();
      return {
        people: people.map((p) => ({
          ...p,
          blacklisted: listed.some((e) => e.name.toLowerCase() === p.name.toLowerCase() || (digits(e.phone).length >= 6 && digits(e.phone) === digits(p.phone))),
        })),
        vehicles: vehicles.map((v) => ({ ...v, blacklisted: listed.some((e) => e.vehicle_number && plate(e.vehicle_number) === plate(v.number)) })),
      };
    });
  }

  /** Every registered vehicle in the society. */
  listVehicles(societyId: string, query: { search?: string; limit: number; offset: number }) {
    return this.in(societyId, (tx) => {
      let q = tx.selectFrom('vehicle')
        .innerJoin('flat', 'flat.id', 'vehicle.flat_id')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['vehicle.id', 'vehicle.number', 'vehicle.kind', 'flat.id as flat_id', 'flat.number as flat_number', 'tower.name as tower']);
      if (query.search) {
        const like = this.like(query.search);
        q = q.where((eb) => eb.or([eb('vehicle.number', 'ilike', like), eb(sql`tower.name || '-' || flat.number`, 'ilike', like)]));
      }
      return q.orderBy('tower.name').orderBy('flat.number').orderBy('vehicle.number')
        .limit(query.limit).offset(query.offset).execute();
    });
  }

  createTower(societyId: string, name: string, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const tower = await tx.insertInto('tower').values({ society_id: societyId, name })
        .returning(['id', 'name']).executeTakeFirstOrThrow();
      await this.record(tx, societyId, actorUserId, 'tower.created', tower.id, { name });
      return tower;
    });
  }

  deleteTower(societyId: string, towerId: string, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const gone = await tx.deleteFrom('tower').where('id', '=', towerId).returning('name').executeTakeFirst();
      if (!gone) throw new NotFoundException('Tower not found');
      await this.record(tx, societyId, actorUserId, 'tower.deleted', towerId, gone);
    });
  }

  listFlats(societyId: string, query: FlatQuery) {
    return this.in(societyId, (tx) => {
      let select = tx.selectFrom('flat')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['flat.id', 'flat.number', 'flat.floor', 'flat.type', 'flat.area_sqft', 'tower.name as tower'])
        .select(sql<number>`(SELECT count(*) FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL)::int`.as('residents'))
        .select(sql<boolean>`EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here)`.as('occupied'))
        .select(sql<'owner' | 'rented' | null>`CASE
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here AND o.relation = 'tenant') THEN 'rented'
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here) THEN 'owner'
        END`.as('living'));
      if (query.living === 'vacant') {
        select = select.where(sql<boolean>`NOT EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here)`);
      } else if (query.living) {
        select = select.where(sql<boolean>`(CASE
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here AND o.relation = 'tenant') THEN 'rented'
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here) THEN 'owner'
        END) = ${query.living}`);
      }
      if (query.towerId) select = select.where('flat.tower_id', '=', query.towerId);
      if (query.search) {
        const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
        select = select.where((eb) => eb.or([
          eb(sql`tower.name || '-' || flat.number`, 'ilike', like),
          eb.exists(eb.selectFrom('occupancy').select('occupancy.id')
            .whereRef('occupancy.flat_id', '=', 'flat.id')
            .where('occupancy.moved_out', 'is', null)
            .where('occupancy.name', 'ilike', like)),
        ]));
      }
      return select.orderBy('tower.name').orderBy('flat.number').limit(query.limit).offset(query.offset).execute();
    });
  }

  createFlat(societyId: string, input: CreateFlatDto, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const flat = await tx.insertInto('flat')
        .values({ society_id: societyId, tower_id: input.towerId, ...flatValues(input) })
        .returning('id').executeTakeFirstOrThrow();
      await this.record(tx, societyId, actorUserId, 'flat.created', flat.id, { name: input.number });
      return flat;
    });
  }

  updateFlat(societyId: string, flatId: string, input: FlatDetailsDto, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const flat = await tx.updateTable('flat').set(flatValues(input)).where('id', '=', flatId)
        .returning('id').executeTakeFirst();
      if (!flat) throw new NotFoundException('Flat not found');
      await this.record(tx, societyId, actorUserId, 'flat.updated', flatId, { name: input.number });
    });
  }

  deleteFlat(societyId: string, flatId: string, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const gone = await tx.deleteFrom('flat').where('id', '=', flatId).returning('number').executeTakeFirst();
      if (!gone) throw new NotFoundException('Flat not found');
      await this.record(tx, societyId, actorUserId, 'flat.deleted', flatId, { name: gone.number });
    });
  }

  private async flatRow(tx: Tx, flatId: string) {
    const flat = await tx.selectFrom('flat')
      .innerJoin('tower', 'tower.id', 'flat.tower_id')
      .select(['flat.id', 'flat.number', 'flat.floor', 'flat.type', 'flat.area_sqft', 'tower.name as tower'])
      .select(sql<'owner' | 'rented' | null>`CASE
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here AND o.relation = 'tenant') THEN 'rented'
          WHEN EXISTS (SELECT 1 FROM occupancy o WHERE o.flat_id = flat.id AND o.moved_out IS NULL AND o.lives_here) THEN 'owner'
        END`.as('living'))
      .where('flat.id', '=', flatId)
      .executeTakeFirst();
    if (!flat) throw new NotFoundException('Flat not found');
    return flat;
  }

  private async flatDetail(tx: Tx, flatId: string) {
    return {
      ...(await this.flatRow(tx, flatId)),
      occupancies: await tx.selectFrom('occupancy')
        .select(['id', 'relation', 'name', 'email', 'phone', 'lives_here', 'moved_in', 'moved_out'])
        .where('flat_id', '=', flatId)
        .orderBy(sql`moved_out IS NOT NULL`).orderBy('moved_in').orderBy('name')
        .execute(),
      vehicles: await tx.selectFrom('vehicle').select(['id', 'number', 'kind'])
        .where('flat_id', '=', flatId).orderBy('number').execute(),
      parking_slots: await tx.selectFrom('parking_slot').select(['id', 'number', 'vehicle_id'])
        .where('flat_id', '=', flatId).orderBy('number').execute(),
    };
  }

  getFlat(societyId: string, flatId: string) {
    return this.in(societyId, (tx) => this.flatDetail(tx, flatId));
  }

  // --- residents --------------------------------------------------------------

  /** Runs in the caller's society transaction. */
  async addOccupancy(tx: Tx, societyId: string, flatId: string, input: ResidentDto) {
    await this.flatRow(tx, flatId);
    return tx.insertInto('occupancy')
      .values({
        society_id: societyId,
        flat_id: flatId,
        relation: input.relation,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        lives_here: input.livesHere ?? true,
        ...(input.movedIn && { moved_in: input.movedIn }),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
  }

  addResident(societyId: string, flatId: string, input: ResidentDto, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const row = await this.addOccupancy(tx, societyId, flatId, input);
      await this.record(tx, societyId, actorUserId, 'occupancy.added', row.id, { name: input.name, role: input.relation });
      return row;
    });
  }

  /** Ends the stay; if it was the person's last flat here, their resident access ends too. */
  private async endOccupancy(tx: Tx, societyId: string, occupancyId: string, date: string | undefined, actorUserId: string) {
    const row = await tx.selectFrom('occupancy').select(['id', 'name', 'email', 'relation', 'moved_in'])
      .where('id', '=', occupancyId).where('moved_out', 'is', null).forUpdate().executeTakeFirst();
    if (!row) throw new NotFoundException('Resident not found');
    const { rows } = await sql<{ today: string }>`SELECT CURRENT_DATE AS today`.execute(tx);
    const movedOut = date ?? rows[0]!.today;
    if (movedOut > rows[0]!.today) throw new BadRequestException('The move-out date cannot be in the future');
    if (movedOut < row.moved_in) throw new BadRequestException('The move-out date is before the move-in date');
    await tx.updateTable('occupancy').set({ moved_out: movedOut }).where('id', '=', row.id).execute();
    await this.record(tx, societyId, actorUserId, 'occupancy.ended', row.id, { name: row.name, role: row.relation });
    if (!row.email) return;
    const other = await tx.selectFrom('occupancy').select('id')
      .where('email', '=', row.email).where('moved_out', 'is', null).executeTakeFirst();
    if (other) return;
    await this.invitations.revokeFor(tx, societyId, row.email, 'resident');
    const user = await this.users.findByEmail(tx, row.email);
    if (user) await this.memberships.endRole(tx, societyId, user.id, 'resident');
  }

  moveOut(societyId: string, occupancyId: string, date: string | undefined, actorUserId: string) {
    return this.in(societyId, (tx) => this.endOccupancy(tx, societyId, occupancyId, date, actorUserId));
  }

  /** Sends, or sends again, a resident's invitation. */
  async invite(societyId: string, occupancyId: string, actorUserId: string) {
    const row = await this.in(societyId, (tx) =>
      tx.selectFrom('occupancy').select(['name', 'email'])
        .where('id', '=', occupancyId).where('moved_out', 'is', null).executeTakeFirst(),
    );
    if (!row) throw new NotFoundException('Resident not found');
    if (!row.email) throw new BadRequestException('Add an email address for this person first');
    return this.invitations.invite({ societyId, email: row.email, name: row.name, role: 'resident', invitedBy: actorUserId });
  }

  // --- facts for other modules (billing) -------------------------------------

  /** Every flat with what a charge may depend on. */
  async flatsForBilling(tx: Tx) {
    const { rows } = await sql<{
      id: string; label: string; type: string | null; area_sqft: number | null; cars: number; two_wheelers: number;
    }>`SELECT f.id, t.name || '-' || f.number AS label, f.type, f.area_sqft,
              (SELECT count(*) FROM vehicle v WHERE v.flat_id = f.id AND v.kind = 'car')::int AS cars,
              (SELECT count(*) FROM vehicle v WHERE v.flat_id = f.id AND v.kind = 'two_wheeler')::int AS two_wheelers
       FROM flat f JOIN tower t ON t.id = f.tower_id
       ORDER BY t.name, f.number`.execute(tx);
    return rows;
  }

  /** Email addresses of the current owner and tenant of each flat. */
  async payerEmails(tx: Tx, flatIds: string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (!flatIds.length) return result;
    const rows = await tx.selectFrom('occupancy').select(['flat_id', 'email'])
      .where('flat_id', 'in', flatIds).where('moved_out', 'is', null)
      .where('relation', 'in', ['owner', 'tenant']).where('email', 'is not', null).execute();
    for (const row of rows) result.set(row.flat_id, [...(result.get(row.flat_id) ?? []), row.email!]);
    return result;
  }

  async flatLabel(tx: Tx, flatId: string): Promise<string> {
    const flat = await this.flatRow(tx, flatId);
    return `${flat.tower}-${flat.number}`;
  }

  /** Locks the flat, so money for one flat is never settled by two requests at once. */
  async lockFlat(tx: Tx, flatId: string): Promise<void> {
    const flat = await tx.selectFrom('flat').select('id').where('id', '=', flatId).forUpdate().executeTakeFirst();
    if (!flat) throw new NotFoundException('Flat not found');
  }

  /** Only the owner or tenant of a flat may see its bills and pay them. */
  async assertPayer(tx: Tx, email: string, flatId: string): Promise<void> {
    await this.assertHolder(tx, email, flatId);
  }

  // --- vehicles ---------------------------------------------------------------

  private async insertVehicle(tx: Tx, societyId: string, flatId: string, input: VehicleDto, actorUserId: string) {
    await this.flatRow(tx, flatId);
    const row = await tx.insertInto('vehicle')
      .values({ society_id: societyId, flat_id: flatId, number: input.number, kind: input.kind })
      .returning('id').executeTakeFirstOrThrow();
    await this.record(tx, societyId, actorUserId, 'vehicle.added', row.id, { name: input.number });
    return row;
  }

  private async deleteVehicle(tx: Tx, societyId: string, flatId: string, vehicleId: string, actorUserId: string) {
    const gone = await tx.deleteFrom('vehicle').where('id', '=', vehicleId).where('flat_id', '=', flatId)
      .returning('number').executeTakeFirst();
    if (!gone) throw new NotFoundException('Vehicle not found');
    await this.record(tx, societyId, actorUserId, 'vehicle.removed', vehicleId, { name: gone.number });
  }

  addVehicle(societyId: string, flatId: string, input: VehicleDto, actorUserId: string) {
    return this.in(societyId, (tx) => this.insertVehicle(tx, societyId, flatId, input, actorUserId));
  }

  removeVehicle(societyId: string, flatId: string, vehicleId: string, actorUserId: string) {
    return this.in(societyId, (tx) => this.deleteVehicle(tx, societyId, flatId, vehicleId, actorUserId));
  }

  // --- parking slots ----------------------------------------------------------

  addParkingSlot(societyId: string, flatId: string, input: ParkingSlotDto, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      await this.flatRow(tx, flatId);
      const taken = await tx.selectFrom('parking_slot')
        .innerJoin('flat', 'flat.id', 'parking_slot.flat_id')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['tower.name as tower', 'flat.number as flat'])
        .where(sql<boolean>`lower(parking_slot.number) = lower(${input.number})`).executeTakeFirst();
      if (taken) throw new ConflictException(`Slot ${input.number} already belongs to flat ${taken.tower}-${taken.flat}`);
      const row = await tx.insertInto('parking_slot')
        .values({ society_id: societyId, flat_id: flatId, number: input.number })
        .returning('id').executeTakeFirstOrThrow();
      await this.record(tx, societyId, actorUserId, 'parking.added', row.id, { name: input.number });
      return row;
    });
  }

  removeParkingSlot(societyId: string, flatId: string, slotId: string, actorUserId: string) {
    return this.in(societyId, async (tx) => {
      const gone = await tx.deleteFrom('parking_slot').where('id', '=', slotId).where('flat_id', '=', flatId)
        .returning('number').executeTakeFirst();
      if (!gone) throw new NotFoundException('Parking slot not found');
      await this.record(tx, societyId, actorUserId, 'parking.removed', slotId, { name: gone.number });
    });
  }

  // --- a resident's own flats -------------------------------------------------

  private async myRelations(tx: Tx, email: string, flatId: string) {
    const rows = await tx.selectFrom('occupancy').select('relation')
      .where('flat_id', '=', flatId).where('email', '=', email).where('moved_out', 'is', null).execute();
    return rows.map((r) => r.relation);
  }

  /** Only the owner or tenant of a flat may change its family and vehicles. */
  private async assertHolder(tx: Tx, email: string, flatId: string) {
    const relations = await this.myRelations(tx, email, flatId);
    if (!relations.some((r) => r === 'owner' || r === 'tenant')) {
      throw new ForbiddenException('You do not have access to this');
    }
  }

  myFlats(societyId: string, user: Principal) {
    return this.in(societyId, async (tx) => {
      const mine = await tx.selectFrom('occupancy').select(['flat_id', 'relation'])
        .where('email', '=', user.email).where('moved_out', 'is', null).execute();
      return Promise.all(mine.map(async ({ flat_id, relation }) => {
        const flat = await this.flatDetail(tx, flat_id);
        return {
          ...flat,
          relation,
          helpers: await this.helpersOf(tx, flat_id),
          // Contact details of other people stay private, apart from the family list.
          occupancies: flat.occupancies.filter((o) => !o.moved_out).map((o) =>
            o.email === user.email || o.relation === 'family' ? o : { ...o, email: null, phone: null },
          ),
        };
      }));
    });
  }

  addFamily(societyId: string, flatId: string, input: FamilyMemberDto, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      const row = await this.addOccupancy(tx, societyId, flatId, { ...input, relation: 'family' });
      await this.record(tx, societyId, user.userId, 'occupancy.added', row.id, { name: input.name, role: 'family' });
      return row;
    });
  }

  removeFamily(societyId: string, flatId: string, occupancyId: string, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      const family = await tx.selectFrom('occupancy').select('id')
        .where('id', '=', occupancyId).where('flat_id', '=', flatId).where('relation', '=', 'family').executeTakeFirst();
      if (!family) throw new NotFoundException('Family member not found');
      await this.endOccupancy(tx, societyId, occupancyId, undefined, user.userId);
    });
  }

  addOwnVehicle(societyId: string, flatId: string, input: VehicleDto, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      return this.insertVehicle(tx, societyId, flatId, input, user.userId);
    });
  }

  removeOwnVehicle(societyId: string, flatId: string, vehicleId: string, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      await this.deleteVehicle(tx, societyId, flatId, vehicleId, user.userId);
    });
  }

  private helpersOf(tx: Tx, flatId: string) {
    return tx.selectFrom('flat_helper').select(['id', 'name', 'phone', 'job_title', 'work_days', 'work_start', 'work_end'])
      .where('flat_id', '=', flatId).orderBy('created_at').execute();
  }

  addHelper(societyId: string, flatId: string, input: HelperDto, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      if (!!input.workStart !== !!input.workEnd) throw new BadRequestException('Give both the start and the end time, or neither');
      const row = await tx.insertInto('flat_helper').values({
        society_id: societyId, flat_id: flatId, name: input.name, job_title: input.jobTitle, phone: input.phone || null,
        work_days: input.workDays || null, work_start: input.workStart || null, work_end: input.workEnd || null, added_by: user.userId,
      }).returning(['id', 'name', 'job_title']).executeTakeFirstOrThrow();
      await this.record(tx, societyId, user.userId, 'helper.added', row.id, { name: input.name, jobTitle: input.jobTitle });
      return row;
    });
  }

  removeHelper(societyId: string, flatId: string, helperId: string, user: Principal) {
    return this.in(societyId, async (tx) => {
      await this.assertHolder(tx, user.email, flatId);
      const gone = await tx.deleteFrom('flat_helper').where('id', '=', helperId).where('flat_id', '=', flatId)
        .returning(['id', 'name']).executeTakeFirst();
      if (!gone) throw new NotFoundException('Helper not found');
      await this.record(tx, societyId, user.userId, 'helper.removed', gone.id, { name: gone.name });
    });
  }
}
