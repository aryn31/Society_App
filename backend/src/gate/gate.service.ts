import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService, type Tx, type VisitorStatus } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { ExpectedVisitorDto, VisitorQuery, WalkInDto } from './gate.dto.js';

const COLUMNS = ['v.id', 'v.flat_id', 'v.name', 'v.phone', 'v.kind', 'v.vehicle_number', 'v.purpose', 'v.status', 'v.expected_on', 'v.expected_out_at', 'v.entered_at', 'v.left_at', 'v.created_at', 'v.slot_id', 'f.number as flat_number', 't.name as tower_name'] as const;

/** A visitor nobody has answered after this long is flagged to the guard. */
const UNANSWERED_AFTER_MINUTES = 2;

@Injectable()
export class GateService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- the guard and committee ---------------------------------------------------

  list(societyId: string, query: VisitorQuery) {
    return this.db.run({ societyId }, (tx) => {
      let q = this.base(tx).orderBy('v.created_at', 'desc').orderBy('v.id');
      if (query.status) q = q.where('v.status', '=', query.status);
      if (query.search) {
        const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
        q = q.where((eb) => eb.or([eb('v.name', 'ilike', like), eb('v.phone', 'ilike', like), eb('v.vehicle_number', 'ilike', like), eb('f.number', 'ilike', like)]));
      }
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  /**
   * Everything a guard needs on one screen. Someone waiting for more than 2 minutes is flagged as unanswered
   * and comes with the flat's phone numbers so the guard can call; entry is never approved automatically.
   */
  desk(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const minutes = sql<number>`floor(extract(epoch FROM (now() - v.created_at)) / 60)::int`;
      const ordered = (status: VisitorStatus) => this.base(tx).where('v.status', '=', status).limit(100);
      const waiting = await ordered('waiting').select(minutes.as('waiting_minutes')).orderBy('v.created_at').execute();
      const phones = waiting.length
        ? await tx.selectFrom('occupancy').select(['flat_id', 'name', 'phone']).where('flat_id', 'in', waiting.map((w) => w.flat_id))
          .where('moved_out', 'is', null).where('phone', 'is not', null).orderBy('lives_here', 'desc').execute()
        : [];
      return {
        waiting: waiting.map((w) => ({
          ...w, unanswered: w.waiting_minutes >= UNANSWERED_AFTER_MINUTES,
          flat_phones: phones.filter((p) => p.flat_id === w.flat_id).map((p) => ({ name: p.name, phone: p.phone! })),
        })),
        approved: await ordered('approved').orderBy('v.created_at').execute(),
        denied: await ordered('denied').where(sql<boolean>`v.created_at > now() - interval '2 hours'`).orderBy('v.created_at', 'desc').execute(),
        inside: await ordered('inside').orderBy('v.entered_at').execute(),
        expected_today: await ordered('expected').where('v.expected_on', '=', sql<string>`CURRENT_DATE`).orderBy('v.name').execute(),
      };
    });
  }

  /** Household staff (maids, cooks, drivers) registered by each flat, so the guard can recognise them at the gate. */
  helpers(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('flat_helper as h').innerJoin('flat as f', 'f.id', 'h.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
        .select(['h.id', 'h.name', 'h.phone', 'h.job_title', 'h.work_days', 'h.work_start', 'h.work_end', 'f.number as flat_number', 't.name as tower_name'])
        .orderBy('h.name').orderBy('h.id').limit(1000).execute(),
    );
  }

  /** Flats to choose from at the gate; guards have no access to the property pages. */
  flats(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('flat as f').innerJoin('tower as t', 't.id', 'f.tower_id')
        .select(['f.id', 'f.number', 't.name as tower']).orderBy('t.name').orderBy('f.number').execute(),
    );
  }

  /** Someone at the gate with no announcement: wait for the flat's decision. Blacklisted people are turned away. */
  walkIn(societyId: string, input: WalkInDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      await this.flatOrThrow(tx, input.flatId);
      await this.refuseIfBlacklisted(tx, input.name, input.phone, input.vehicleNumber);
      const row = await this.insert(tx, societyId, input, 'waiting', null, null, actorUserId);
      const people = await this.flatPeople(tx, input.flatId);
      await this.notifications.notify(tx, societyId, people, {
        kind: 'visitor_waiting', title: `${input.name} is at the gate`, body: input.purpose ?? '', link: `/society/${societyId}/my-flat`,
      });
      return row;
    });
  }

  /** The guard types the 6 digit code the visitor was given; an expected visitor goes inside. */
  checkIn(societyId: string, code: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const v = await tx.selectFrom('visitor').select(['id', 'name', 'phone', 'vehicle_number', 'expected_on', 'flat_id'])
        .where('code', '=', code).where('status', '=', 'expected').forUpdate().executeTakeFirst();
      if (!v) throw new NotFoundException('No expected visitor has that code');
      const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
      if (v.expected_on !== today) throw new BadRequestException(`This visitor is expected on ${v.expected_on}, not today`);
      await this.refuseIfBlacklisted(tx, v.name, v.phone, v.vehicle_number);
      await tx.updateTable('visitor').set({ status: 'inside', entered_at: new Date() }).where('id', '=', v.id).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'visitor.entered', entityType: 'visitor', entityId: v.id, detail: { name: v.name } });
      return { id: v.id, name: v.name };
    });
  }

  /** A visitor whose flat approved them walks in. */
  enter(societyId: string, id: string, actorUserId: string) {
    return this.move(societyId, id, ['approved'], 'inside', 'visitor.entered', actorUserId);
  }

  exit(societyId: string, id: string, actorUserId: string) {
    return this.move(societyId, id, ['inside'], 'left', 'visitor.left', actorUserId);
  }

  // --- residents -----------------------------------------------------------------

  mine(societyId: string, user: Principal, query: VisitorQuery) {
    return this.db.run({ societyId }, async (tx) => {
      const flats = await this.myFlatIds(tx, user);
      if (!flats.length) return [];
      let q = this.base(tx).where('v.flat_id', 'in', flats).orderBy('v.created_at', 'desc').orderBy('v.id');
      if (query.status) q = q.where('v.status', '=', query.status);
      const rows = await q.select('v.code').limit(query.limit).offset(query.offset).execute();
      // The code is only useful while the visitor is still expected.
      return rows.map((r) => (r.status === 'expected' ? r : { ...r, code: null }));
    });
  }

  expect(societyId: string, input: ExpectedVisitorDto, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      await this.requireMyFlat(tx, user, input.flatId);
      const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
      if (input.expectedOn < today) throw new BadRequestException('The date cannot be in the past');
      const code = await this.freshCode(tx);
      const row = await this.insert(tx, societyId, input, 'expected', input.expectedOn, code, user.userId);
      return { ...row, code };
    });
  }

  cancel(societyId: string, id: string, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const v = await this.mineOrThrow(tx, user, id);
      if (v.status !== 'expected' && v.status !== 'waiting' && v.status !== 'approved') throw new ConflictException('This visit can no longer be cancelled');
      await tx.updateTable('visitor').set({ status: 'cancelled', code: null }).where('id', '=', id).execute();
    });
  }

  decide(societyId: string, id: string, approve: boolean, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const v = await this.mineOrThrow(tx, user, id);
      if (v.status !== 'waiting') throw new ConflictException('This visitor is not waiting for a decision');
      await tx.updateTable('visitor').set({ status: approve ? 'approved' : 'denied', decided_by: user.userId }).where('id', '=', id).execute();
      const guards = await this.notifications.idsWithRole(tx, societyId, ['guard']);
      await this.notifications.notify(tx, societyId, guards, {
        kind: 'visitor_decision', title: `${v.name} was ${approve ? 'approved' : 'denied'}`, link: `/society/${societyId}/guard`,
      });
      await this.audit.record(tx, { societyId, actorUserId: user.userId, action: approve ? 'visitor.approved' : 'visitor.denied', entityType: 'visitor', entityId: id, detail: { name: v.name } });
    });
  }

  // --- helpers -------------------------------------------------------------------

  private base(tx: Tx) {
    return tx.selectFrom('visitor as v')
      .innerJoin('flat as f', 'f.id', 'v.flat_id')
      .innerJoin('tower as t', 't.id', 'f.tower_id')
      .leftJoin('visitor_slot as vs', 'vs.id', 'v.slot_id')
      .select([...COLUMNS, 'vs.number as slot_number']);
  }

  private async insert(tx: Tx, societyId: string, input: WalkInDto, status: VisitorStatus, expectedOn: string | null, code: string | null, userId: string) {
    return tx.insertInto('visitor').values({
      society_id: societyId, flat_id: input.flatId, name: input.name, phone: input.phone || null, kind: input.kind,
      vehicle_number: input.vehicleNumber?.toUpperCase() || null, purpose: input.purpose || null,
      status, expected_on: expectedOn, expected_out_at: input.expectedOutAt ? new Date(input.expectedOutAt) : null, code, created_by: userId,
    }).returning(['id', 'status']).executeTakeFirstOrThrow();
  }

  private async move(societyId: string, id: string, from: VisitorStatus[], to: 'inside' | 'left', action: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const v = await tx.selectFrom('visitor').select(['id', 'name', 'status']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!v) throw new NotFoundException('Visitor not found');
      if (!from.includes(v.status)) throw new ConflictException(`A visitor who is ${v.status} cannot be moved to ${to}`);
      await tx.updateTable('visitor').set(to === 'inside' ? { status: to, entered_at: new Date() } : { status: to, left_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record(tx, { societyId, actorUserId, action, entityType: 'visitor', entityId: id, detail: { name: v.name } });
    });
  }

  private async freshCode(tx: Tx): Promise<string> {
    for (let i = 0; i < 20; i++) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      if (!(await tx.selectFrom('visitor').select('id').where('code', '=', code).where('status', '=', 'expected').executeTakeFirst())) return code;
    }
    throw new ConflictException('Could not make a code; try again');
  }

  private async refuseIfBlacklisted(tx: Tx, name: string, phone?: string | null, vehicle?: string | null) {
    const hit = await tx.selectFrom('blacklist_entry').select('reason').where('lifted_at', 'is', null)
      .where((eb) => eb.or([
        ...(phone ? [eb('phone', '=', phone)] : []),
        ...(vehicle ? [eb(sql`upper(vehicle_number)`, '=', vehicle.toUpperCase())] : []),
        eb(sql`lower(name)`, '=', name.toLowerCase()),
      ])).executeTakeFirst();
    if (hit) throw new ForbiddenException(`Blacklisted: ${hit.reason}`);
  }

  private async flatOrThrow(tx: Tx, flatId: string) {
    if (!(await tx.selectFrom('flat').select('id').where('id', '=', flatId).executeTakeFirst())) throw new BadRequestException('That flat does not exist');
  }

  private async myFlatIds(tx: Tx, user: Principal): Promise<string[]> {
    const rows = await tx.selectFrom('occupancy').select('flat_id').where('email', '=', user.email).where('moved_out', 'is', null).execute();
    return rows.map((r) => r.flat_id);
  }

  private async requireMyFlat(tx: Tx, user: Principal, flatId: string) {
    if (!(await this.myFlatIds(tx, user)).includes(flatId)) throw new ForbiddenException('That is not your flat');
  }

  private async mineOrThrow(tx: Tx, user: Principal, id: string) {
    const v = await tx.selectFrom('visitor').select(['id', 'name', 'status', 'flat_id']).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!v) throw new NotFoundException('Visitor not found');
    await this.requireMyFlat(tx, user, v.flat_id);
    return v;
  }

  private async flatPeople(tx: Tx, flatId: string): Promise<string[]> {
    const emails = (await tx.selectFrom('occupancy').select('email').where('flat_id', '=', flatId).where('moved_out', 'is', null).execute())
      .flatMap((r) => (r.email ? [r.email] : []));
    if (!emails.length) return [];
    return (await tx.selectFrom('app_user').select('id').where('email', 'in', emails).execute()).map((u) => u.id);
  }
}
