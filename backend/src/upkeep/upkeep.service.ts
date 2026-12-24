import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import type { AssetDto, AssetUpdateDto, JobDto, JobQuery, JobStatusDto } from './upkeep.dto.js';

const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

@Injectable()
export class UpkeepService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  // --- assets ------------------------------------------------------------------

  listAssets(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('asset as a')
        .leftJoin('staff as s', 's.id', 'a.staff_id')
        .leftJoin('vendor as v', 'v.id', 'a.vendor_id')
        .select(['a.id', 'a.name', 'a.category', 'a.location', 'a.notes', 'a.repeat_days', 'a.active', 'a.staff_id', 'a.vendor_id', 's.name as staff_name', 'v.name as vendor_name'])
        .select((eb) => eb.selectFrom('job').select(sql<string | null>`min(due_date)`.as('d'))
          .whereRef('job.asset_id', '=', 'a.id').where('job.status', '<>', 'completed').as('next_due'))
        .orderBy('a.active', 'desc').orderBy('a.name').execute(),
    );
  }

  createAsset(societyId: string, input: AssetDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      await this.checkPeople(tx, input.staffId, input.vendorId);
      const row = await tx.insertInto('asset').values({
        society_id: societyId, name: input.name, category: input.category, location: input.location || null,
        notes: input.notes || null, repeat_days: input.repeatDays ?? null,
        staff_id: input.staffId ?? null, vendor_id: input.vendorId ?? null,
      }).returning('id').executeTakeFirstOrThrow();
      // A repeating asset gets its first job straight away; each completed job schedules the next.
      if (input.repeatDays) {
        const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
        await tx.insertInto('job').values({
          society_id: societyId, asset_id: row.id, title: `${input.name}: scheduled service`, description: null,
          due_date: addDays(today, input.repeatDays), staff_id: input.staffId ?? null, vendor_id: input.vendorId ?? null,
          cost_paise: null, created_by: actorUserId,
        }).execute();
      }
      await this.audit.record(tx, { societyId, actorUserId, action: 'asset.created', entityType: 'asset', entityId: row.id, detail: { name: input.name } });
      return row;
    });
  }

  updateAsset(societyId: string, id: string, input: AssetUpdateDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      if (input.active === undefined) return;
      const done = await tx.updateTable('asset').set({ active: input.active }).where('id', '=', id).returning('id').executeTakeFirst();
      if (!done) throw new NotFoundException('Asset not found');
      await this.audit.record(tx, { societyId, actorUserId, action: input.active ? 'asset.activated' : 'asset.retired', entityType: 'asset', entityId: id });
    });
  }

  // --- jobs --------------------------------------------------------------------

  listJobs(societyId: string, query: JobQuery) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('job as j')
        .leftJoin('asset as a', 'a.id', 'j.asset_id')
        .leftJoin('staff as s', 's.id', 'j.staff_id')
        .leftJoin('vendor as v', 'v.id', 'j.vendor_id')
        .select(['j.id', 'j.title', 'j.description', 'j.due_date', 'j.status', 'j.cost_paise', 'j.completed_at', 'j.asset_id', 'a.name as asset_name', 'j.staff_id', 's.name as staff_name', 'j.vendor_id', 'v.name as vendor_name'])
        // Open jobs first, soonest due; finished jobs are the service history, newest first.
        .orderBy(sql`(j.status = 'completed')`).orderBy(sql`CASE WHEN j.status = 'completed' THEN NULL ELSE j.due_date END`)
        .orderBy('j.completed_at', 'desc').orderBy('j.id');
      if (query.status) q = q.where('j.status', '=', query.status);
      if (query.assetId) q = q.where('j.asset_id', '=', query.assetId);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  createJob(societyId: string, input: JobDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      await this.checkPeople(tx, input.staffId, input.vendorId);
      if (input.assetId) await this.assetOrThrow(tx, input.assetId);
      const row = await tx.insertInto('job').values({
        society_id: societyId, asset_id: input.assetId ?? null, title: input.title, description: input.description || null,
        due_date: input.dueDate, staff_id: input.staffId ?? null, vendor_id: input.vendorId ?? null, cost_paise: null, created_by: actorUserId,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'job.created', entityType: 'job', entityId: row.id, detail: { title: input.title } });
      return row;
    });
  }

  setStatus(societyId: string, id: string, input: JobStatusDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const job = await tx.selectFrom('job').select(['id', 'title', 'status', 'asset_id', 'staff_id', 'vendor_id'])
        .where('id', '=', id).forUpdate().executeTakeFirst();
      if (!job) throw new NotFoundException('Job not found');
      if (job.status === 'completed') throw new BadRequestException('This job is already completed');
      if (input.status === job.status) return;
      if (input.status === 'pending') throw new BadRequestException('A job that has started cannot go back to pending');
      if (input.status === 'in_progress') {
        await tx.updateTable('job').set({ status: 'in_progress' }).where('id', '=', id).execute();
      } else {
        await tx.updateTable('job').set({ status: 'completed', completed_at: new Date(), cost_paise: input.costPaise ?? null }).where('id', '=', id).execute();
        await this.scheduleNext(tx, societyId, job, actorUserId);
      }
      await this.audit.record(tx, { societyId, actorUserId, action: `job.${input.status}`, entityType: 'job', entityId: id, detail: { title: job.title } });
    });
  }

  /** The service history of one asset: every completed job, newest first. */
  private async scheduleNext(tx: Tx, societyId: string, job: { asset_id: string | null; title: string; staff_id: string | null; vendor_id: string | null }, actorUserId: string) {
    if (!job.asset_id) return;
    const asset = await tx.selectFrom('asset').select(['repeat_days', 'active']).where('id', '=', job.asset_id).executeTakeFirst();
    if (!asset?.active || !asset.repeat_days) return;
    const open = await tx.selectFrom('job').select('id').where('asset_id', '=', job.asset_id).where('status', '<>', 'completed').limit(1).executeTakeFirst();
    if (open) return;
    const today = (await sql<{ d: string }>`SELECT CURRENT_DATE::text AS d`.execute(tx)).rows[0]!.d;
    await tx.insertInto('job').values({
      society_id: societyId, asset_id: job.asset_id, title: job.title, description: null, due_date: addDays(today, asset.repeat_days),
      staff_id: job.staff_id, vendor_id: job.vendor_id, cost_paise: null, created_by: actorUserId,
    }).execute();
  }

  private async assetOrThrow(tx: Tx, id: string) {
    const asset = await tx.selectFrom('asset').select('id').where('id', '=', id).executeTakeFirst();
    if (!asset) throw new BadRequestException('That asset does not exist');
  }

  private async checkPeople(tx: Tx, staffId?: string, vendorId?: string) {
    if (staffId && !(await tx.selectFrom('staff').select('id').where('id', '=', staffId).executeTakeFirst())) {
      throw new BadRequestException('That staff member does not exist');
    }
    if (vendorId && !(await tx.selectFrom('vendor').select('id').where('id', '=', vendorId).executeTakeFirst())) {
      throw new BadRequestException('That vendor does not exist');
    }
  }
}
