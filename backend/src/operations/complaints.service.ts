import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { DatabaseService, type ComplaintPriority, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { ComplaintDto, ComplaintQuery, StatusDto, TriageDto } from './operations.dto.js';

export interface Actor {
  userId: string;
  /** Society admin or committee. */
  manager: boolean;
  /** A group manager looking in: sees what a manager sees, changes nothing. */
  readOnly?: boolean;
}

const LIST = [
  'complaint.id', 'complaint.number', 'complaint.category', 'complaint.priority', 'complaint.title', 'complaint.status',
  'complaint.created_by', 'complaint.assigned_to', 'complaint.created_at', 'complaint.rating',
] as const;

const AUTO_CLOSE_DAYS = 7;

@Injectable()
export class ComplaintsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  private async named<T extends { created_by: string; assigned_to: string | null }>(tx: Tx, rows: T[]) {
    const ids = [...new Set(rows.flatMap((r) => [r.created_by, ...(r.assigned_to ? [r.assigned_to] : [])]))];
    const byId = new Map((await this.users.findPublicByIds(tx, ids)).map((u) => [u.id, u.name]));
    return rows.map((r) => ({ ...r, raised_by: byId.get(r.created_by) ?? null, assignee: r.assigned_to ? byId.get(r.assigned_to) ?? null : null }));
  }

  private async nextNumber(tx: Tx, societyId: string): Promise<string> {
    const row = await tx.insertInto('counter')
      .values({ society_id: societyId, name: 'complaint', value: 1 })
      .onConflict((oc) => oc.columns(['society_id', 'name']).doUpdateSet({ value: sql`counter.value + 1` }))
      .returning('value').executeTakeFirstOrThrow();
    return `C-${String(row.value).padStart(3, '0')}`;
  }

  private event(tx: Tx, societyId: string, complaintId: string, actor: string | null, kind: 'comment' | 'status' | 'assigned' | 'priority' | 'rating', body = '', internal = false) {
    return tx.insertInto('complaint_event')
      .values({ society_id: societyId, complaint_id: complaintId, actor_user_id: actor, kind, body, internal }).execute();
  }

  // --- lists --------------------------------------------------------------------

  listAll(societyId: string, query: ComplaintQuery) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('complaint').select(LIST).orderBy('complaint.created_at', 'desc');
      if (query.status) q = q.where('complaint.status', '=', query.status);
      if (query.priority) q = q.where('complaint.priority', '=', query.priority);
      return this.named(tx, await q.limit(query.limit).offset(query.offset).execute());
    });
  }

  /** What the person raised, plus what is assigned to them. */
  listMine(societyId: string, userId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, async (tx) =>
      this.named(tx, await tx.selectFrom('complaint').select(LIST)
        .where((eb) => eb.or([eb('complaint.created_by', '=', userId), eb('complaint.assigned_to', '=', userId)]))
        .orderBy('complaint.created_at', 'desc').limit(page.limit).offset(page.offset).execute()),
    );
  }

  summary(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const { rows } = await sql<{ open: number; in_progress: number; resolved_this_month: number }>`
        SELECT count(*) FILTER (WHERE status = 'open')::int AS open,
               count(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
               count(*) FILTER (WHERE resolved_at >= date_trunc('month', now()))::int AS resolved_this_month
        FROM complaint`.execute(tx);
      return rows[0]!;
    });
  }

  /** Staff members a complaint can be given to. */
  async assignees(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const rows = await tx.selectFrom('membership').select('user_id').where('society_id', '=', societyId)
        .where('role', '=', 'staff').where('ended_at', 'is', null).execute();
      return (await this.users.findPublicByIds(tx, rows.map((r) => r.user_id))).map((u) => ({ userId: u.id, name: u.name }));
    });
  }

  // --- one complaint ----------------------------------------------------------------

  async detail(societyId: string, id: string, actor: Actor) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await tx.selectFrom('complaint').selectAll().where('id', '=', id).executeTakeFirst();
      if (!c) throw new NotFoundException('Complaint not found');
      const isAssignee = c.assigned_to === actor.userId;
      if (!actor.manager && c.created_by !== actor.userId && !isAssignee) throw new NotFoundException('Complaint not found');
      const sees = actor.manager || isAssignee;
      let events = tx.selectFrom('complaint_event').select(['id', 'actor_user_id', 'kind', 'body', 'internal', 'created_at'])
        .where('complaint_id', '=', id).orderBy('created_at').orderBy('id');
      if (!sees) events = events.where('internal', '=', false);
      const rows = await events.execute();
      const names = new Map((await this.users.findPublicByIds(tx, [...new Set([c.created_by, ...(c.assigned_to ? [c.assigned_to] : []), ...rows.flatMap((e) => e.actor_user_id ?? [])])]))
        .map((u) => [u.id, u.name]));
      return {
        ...c,
        raised_by: names.get(c.created_by) ?? null,
        assignee: c.assigned_to ? names.get(c.assigned_to) ?? null : null,
        can_manage: actor.manager && !actor.readOnly,
        can_work: !actor.readOnly && (actor.manager || isAssignee),
        is_owner: c.created_by === actor.userId,
        events: rows.map((e) => ({ ...e, actor: e.actor_user_id ? names.get(e.actor_user_id) ?? null : null })),
      };
    });
  }

  // --- actions ----------------------------------------------------------------------

  create(societyId: string, userId: string, input: ComplaintDto) {
    return this.db.run({ societyId }, async (tx) => {
      const number = await this.nextNumber(tx, societyId);
      const row = await tx.insertInto('complaint')
        .values({
          society_id: societyId, number, created_by: userId, flat_id: input.flatId ?? null,
          category: input.category, title: input.title, description: input.description,
        })
        .returning(['id', 'number']).executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId, actorUserId: userId, action: 'complaint.created', entityType: 'complaint', entityId: row.id,
        detail: { name: `${number} ${input.title}` },
      });
      const managers = await this.notifications.idsWithRole(tx, societyId, ['society_admin', 'committee']);
      await this.notifications.notify(tx, societyId, managers.filter((m) => m !== userId), {
        kind: 'complaint', title: `New complaint ${number}: ${input.title}`, link: `/society/${societyId}/complaints/${row.id}`,
      });
      return row;
    });
  }

  private async load(tx: Tx, id: string) {
    const c = await tx.selectFrom('complaint').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!c) throw new NotFoundException('Complaint not found');
    return c;
  }

  private canSee(c: { created_by: string; assigned_to: string | null }, actor: Actor) {
    return actor.manager || c.created_by === actor.userId || c.assigned_to === actor.userId;
  }

  comment(societyId: string, id: string, actor: Actor, text: string, internal: boolean) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await this.load(tx, id);
      if (!this.canSee(c, actor)) throw new NotFoundException('Complaint not found');
      const staffSide = actor.manager || c.assigned_to === actor.userId;
      if (internal && !staffSide) throw new ForbiddenException('Only managers and the assignee can write internal notes');
      await this.event(tx, societyId, id, actor.userId, 'comment', text, internal);
      if (!internal) {
        const others = [c.created_by, ...(c.assigned_to ? [c.assigned_to] : [])].filter((u) => u !== actor.userId);
        await this.notifications.notify(tx, societyId, others, {
          kind: 'complaint', title: `New comment on ${c.number}`, body: text, link: `/society/${societyId}/complaints/${id}`,
        });
      }
    });
  }

  triage(societyId: string, id: string, actor: Actor, input: TriageDto) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await this.load(tx, id);
      if (c.status === 'closed') throw new ConflictException('A closed complaint cannot be changed');
      if (input.priority && input.priority !== c.priority) {
        await tx.updateTable('complaint').set({ priority: input.priority as ComplaintPriority }).where('id', '=', id).execute();
        await this.event(tx, societyId, id, actor.userId, 'priority', input.priority);
      }
      if (input.assigneeUserId !== undefined && input.assigneeUserId !== c.assigned_to) {
        if (input.assigneeUserId) {
          const staff = await tx.selectFrom('membership').select('id')
            .where('society_id', '=', societyId).where('user_id', '=', input.assigneeUserId)
            .where('role', '=', 'staff').where('ended_at', 'is', null).executeTakeFirst();
          if (!staff) throw new BadRequestException('Assign the complaint to a staff member of this society');
        }
        await tx.updateTable('complaint').set({ assigned_to: input.assigneeUserId }).where('id', '=', id).execute();
        const [who] = input.assigneeUserId ? await this.users.findPublicByIds(tx, [input.assigneeUserId]) : [];
        await this.event(tx, societyId, id, actor.userId, 'assigned', who?.name ?? 'Nobody');
        await this.audit.record(tx, {
          societyId, actorUserId: actor.userId, action: 'complaint.assigned', entityType: 'complaint', entityId: id,
          detail: { name: `${c.number} → ${who?.name ?? 'nobody'}` },
        });
        if (input.assigneeUserId) {
          await this.notifications.notify(tx, societyId, [input.assigneeUserId], {
            kind: 'complaint', title: `Complaint ${c.number} assigned to you`, body: c.title, link: `/society/${societyId}/complaints/${id}`,
          });
        }
      }
    });
  }

  setStatus(societyId: string, id: string, actor: Actor, input: StatusDto) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await this.load(tx, id);
      if (!this.canSee(c, actor) || !(actor.manager || c.assigned_to === actor.userId)) throw new NotFoundException('Complaint not found');
      if (c.status === 'closed') throw new ConflictException('A closed complaint cannot be changed');
      if (input.status === 'resolved' && !input.note) throw new BadRequestException('Say what was done to resolve it');
      if (c.status === input.status) throw new ConflictException(`Already ${input.status.replace('_', ' ')}`);
      await tx.updateTable('complaint').set({
        status: input.status,
        ...(input.status === 'resolved' && { resolution_note: input.note!, resolved_at: new Date() }),
      }).where('id', '=', id).execute();
      await this.event(tx, societyId, id, actor.userId, 'status', input.status === 'resolved' ? `Resolved: ${input.note}` : 'In progress');
      await this.audit.record(tx, {
        societyId, actorUserId: actor.userId, action: `complaint.${input.status}`, entityType: 'complaint', entityId: id,
        detail: { name: c.number },
      });
      await this.notifications.notify(tx, societyId, [c.created_by].filter((u) => u !== actor.userId), {
        kind: 'complaint',
        title: input.status === 'resolved' ? `Complaint ${c.number} was resolved` : `Complaint ${c.number} is being worked on`,
        body: input.note ?? '', link: `/society/${societyId}/complaints/${id}`,
      });
    });
  }

  /** Only the person who raised it closes it, and may rate the work. */
  close(societyId: string, id: string, userId: string, rating?: number) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await this.load(tx, id);
      if (c.created_by !== userId) throw new NotFoundException('Complaint not found');
      if (c.status !== 'resolved') throw new ConflictException('Only a resolved complaint can be closed');
      await tx.updateTable('complaint').set({ status: 'closed', closed_at: new Date(), ...(rating && { rating }) }).where('id', '=', id).execute();
      await this.event(tx, societyId, id, userId, 'status', rating ? `Closed, rated ${rating} of 5` : 'Closed');
      await this.audit.record(tx, { societyId, actorUserId: userId, action: 'complaint.closed', entityType: 'complaint', entityId: id, detail: { name: c.number } });
    });
  }

  reopen(societyId: string, id: string, userId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const c = await this.load(tx, id);
      if (c.created_by !== userId) throw new NotFoundException('Complaint not found');
      if (c.status !== 'resolved') throw new ConflictException('Only a resolved complaint can be reopened');
      await tx.updateTable('complaint').set({ status: 'open', resolved_at: null }).where('id', '=', id).execute();
      await this.event(tx, societyId, id, userId, 'status', 'Reopened by the resident');
      await this.audit.record(tx, { societyId, actorUserId: userId, action: 'complaint.reopened', entityType: 'complaint', entityId: id, detail: { name: c.number } });
      const staff = [...(c.assigned_to ? [c.assigned_to] : []), ...(await this.notifications.idsWithRole(tx, societyId, ['society_admin']))];
      await this.notifications.notify(tx, societyId, staff, {
        kind: 'complaint', title: `Complaint ${c.number} was reopened`, link: `/society/${societyId}/complaints/${id}`,
      });
    });
  }

  /** Resolved complaints nobody objected to for a week are closed. */
  async autoClose(societyId: string): Promise<number> {
    return this.db.run({ societyId }, async (tx) => {
      const due = await tx.selectFrom('complaint').select(['id', 'number'])
        .where('status', '=', 'resolved').where('resolved_at', '<', sql<Date>`now() - make_interval(days => ${AUTO_CLOSE_DAYS})`)
        .forUpdate().execute();
      for (const c of due) {
        await tx.updateTable('complaint').set({ status: 'closed', closed_at: new Date() }).where('id', '=', c.id).execute();
        await this.event(tx, societyId, c.id, null, 'status', `Closed automatically after ${AUTO_CLOSE_DAYS} days`);
      }
      return due.length;
    });
  }
}
