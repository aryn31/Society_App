import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { DatabaseService } from '../database/index.js';
import type { AttendanceDto, ContractDto, StaffDto, VendorDto } from './upkeep.dto.js';

@Injectable()
export class PeopleService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  // --- staff -------------------------------------------------------------------

  listStaff(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('staff').select(['id', 'name', 'phone', 'job_title', 'duty_start', 'duty_end', 'duty_days', 'active'])
        .orderBy('active', 'desc').orderBy('name').execute()
        .then((rows) => rows.map((r) => ({ ...r, duty_start: r.duty_start?.slice(0, 5) ?? null, duty_end: r.duty_end?.slice(0, 5) ?? null }))),
    );
  }

  addStaff(societyId: string, input: StaffDto, actorUserId: string) {
    if (!!input.dutyStart !== !!input.dutyEnd) throw new BadRequestException('Give both duty start and duty end, or neither');
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('staff').values({
        society_id: societyId, name: input.name, phone: input.phone || null, job_title: input.jobTitle,
        duty_start: input.dutyStart ?? null, duty_end: input.dutyEnd ?? null, duty_days: input.dutyDays || null,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'staff.added', entityType: 'staff', entityId: row.id, detail: { name: input.name } });
      return row;
    });
  }

  setStaffActive(societyId: string, id: string, active: boolean, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const done = await tx.updateTable('staff').set({ active }).where('id', '=', id).returning('name').executeTakeFirst();
      if (!done) throw new NotFoundException('Staff member not found');
      await this.audit.record(tx, { societyId, actorUserId, action: active ? 'staff.activated' : 'staff.deactivated', entityType: 'staff', entityId: id, detail: { name: done.name } });
    });
  }

  /** Everyone on the active list for one day, with what was marked (null = not marked yet). */
  attendance(societyId: string, date: string) {
    return this.db.run({ societyId }, async (tx) => {
      const rows = await tx.selectFrom('staff as s')
        .leftJoin('attendance as a', (j) => j.onRef('a.staff_id', '=', 's.id').on('a.work_date', '=', date))
        .select(['s.id', 's.name', 's.job_title', 'a.status'])
        .where('s.active', '=', true).orderBy('s.name').execute();
      return rows;
    });
  }

  markAttendance(societyId: string, input: AttendanceDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
      if (input.date > today) throw new BadRequestException('Attendance cannot be marked for a future date');
      const staff = await tx.selectFrom('staff').select(['id', 'active']).where('id', '=', input.staffId).executeTakeFirst();
      if (!staff) throw new NotFoundException('Staff member not found');
      if (!staff.active) throw new ConflictException('This staff member is no longer active');
      await tx.insertInto('attendance')
        .values({ society_id: societyId, staff_id: input.staffId, work_date: input.date, status: input.status, recorded_by: actorUserId })
        .onConflict((oc) => oc.columns(['staff_id', 'work_date']).doUpdateSet({ status: input.status, recorded_by: actorUserId }))
        .execute();
    });
  }

  /** Days present, absent and on leave for one month. */
  async attendanceSummary(societyId: string, month: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ id: string; name: string; present: number; absent: number; leave: number }>`
        SELECT s.id, s.name,
          count(*) FILTER (WHERE a.status = 'present')::int AS present,
          count(*) FILTER (WHERE a.status = 'absent')::int AS absent,
          count(*) FILTER (WHERE a.status = 'leave')::int AS leave
        FROM staff s
        LEFT JOIN attendance a ON a.staff_id = s.id AND date_trunc('month', a.work_date) = ${month + '-01'}::date
        WHERE s.active GROUP BY s.id, s.name ORDER BY s.name`.execute(tx);
      return rows;
    });
  }

  // --- vendors and contracts ---------------------------------------------------

  /** Vendors with what is owed to each and when the nearest contract ends. */
  listVendors(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{
        id: string; name: string; phone: string | null; service: string; active: boolean;
        due_paise: number; jobs_done: number; contract_ends: string | null;
      }>`
        SELECT v.id, v.name, v.phone, v.service, v.active,
          COALESCE((SELECT sum(e.amount_paise) FROM expense e WHERE e.vendor_id = v.id AND e.status = 'due'), 0)::int AS due_paise,
          (SELECT count(*) FROM job j WHERE j.vendor_id = v.id AND j.status = 'completed')::int AS jobs_done,
          (SELECT min(c.ends_on)::text FROM contract c WHERE c.vendor_id = v.id AND c.ends_on >= CURRENT_DATE) AS contract_ends
        FROM vendor v ORDER BY v.active DESC, v.name`.execute(tx);
      return rows;
    });
  }

  addVendor(societyId: string, input: VendorDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('vendor').values({ society_id: societyId, name: input.name, phone: input.phone || null, service: input.service })
        .returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'vendor.added', entityType: 'vendor', entityId: row.id, detail: { name: input.name } });
      return row;
    });
  }

  setVendorActive(societyId: string, id: string, active: boolean, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const done = await tx.updateTable('vendor').set({ active }).where('id', '=', id).returning('name').executeTakeFirst();
      if (!done) throw new NotFoundException('Vendor not found');
      await this.audit.record(tx, { societyId, actorUserId, action: active ? 'vendor.activated' : 'vendor.deactivated', entityType: 'vendor', entityId: id, detail: { name: done.name } });
    });
  }

  /** Contracts, service history (completed jobs) and what is owed, for one vendor. */
  vendorDetail(societyId: string, id: string) {
    return this.db.run({ societyId }, async (tx) => {
      const vendor = await tx.selectFrom('vendor').select(['id', 'name', 'phone', 'service', 'active']).where('id', '=', id).executeTakeFirst();
      if (!vendor) throw new NotFoundException('Vendor not found');
      const contracts = await tx.selectFrom('contract').select(['id', 'title', 'starts_on', 'ends_on', 'amount_paise']).where('vendor_id', '=', id).orderBy('ends_on', 'desc').execute();
      const history = await tx.selectFrom('job').select(['id', 'title', 'completed_at', 'cost_paise']).where('vendor_id', '=', id).where('status', '=', 'completed').orderBy('completed_at', 'desc').limit(50).execute();
      const owed = await tx.selectFrom('expense').select(sql<number>`COALESCE(sum(amount_paise), 0)::int`.as('n')).where('vendor_id', '=', id).where('status', '=', 'due').executeTakeFirstOrThrow();
      return { ...vendor, contracts, history, duePaise: owed.n };
    });
  }

  addContract(societyId: string, vendorId: string, input: ContractDto, actorUserId: string) {
    if (input.endsOn < input.startsOn) throw new BadRequestException('The contract cannot end before it starts');
    return this.db.run({ societyId }, async (tx) => {
      if (!(await tx.selectFrom('vendor').select('id').where('id', '=', vendorId).executeTakeFirst())) throw new NotFoundException('Vendor not found');
      const row = await tx.insertInto('contract').values({
        society_id: societyId, vendor_id: vendorId, title: input.title, starts_on: input.startsOn, ends_on: input.endsOn, amount_paise: input.amountPaise ?? null,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'contract.added', entityType: 'contract', entityId: row.id, detail: { title: input.title } });
      return row;
    });
  }

  removeContract(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const done = await tx.deleteFrom('contract').where('id', '=', id).returning('title').executeTakeFirst();
      if (!done) throw new NotFoundException('Contract not found');
      await this.audit.record(tx, { societyId, actorUserId, action: 'contract.removed', entityType: 'contract', entityId: id, detail: { title: done.title } });
    });
  }
}
