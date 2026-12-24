import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can, MembershipsService, ROLES } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { PollDto, VoteDto } from './engage.dto.js';
import { PageQuery } from '../common/page.dto.js';

@Injectable()
export class PollsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly memberships: MembershipsService,
  ) {}

  async canManage(societyId: string, userId: string): Promise<boolean> {
    return can(await this.memberships.rolesOf(societyId, userId), 'events.manage');
  }

  /** Results are shown to those who manage polls, to people who have voted, and to everyone once the poll is over. */
  list(societyId: string, query: PageQuery, user: Principal, manager: boolean) {
    return this.db.run({ societyId }, async (tx) => {
      const polls = await tx.selectFrom('poll').select(['id', 'question', 'description', 'closes_at', 'closed_at'])
        .orderBy('created_at', 'desc').orderBy('id').limit(query.limit).offset(query.offset).execute();
      if (!polls.length) return [];
      const ids = polls.map((p) => p.id);
      const options = await tx.selectFrom('poll_option').select(['id', 'poll_id', 'label']).where('poll_id', 'in', ids).orderBy('position').execute();
      const votes = await tx.selectFrom('poll_vote').select(['poll_id', 'flat_id', 'option_id']).where('poll_id', 'in', ids).execute();
      const flats = await this.myFlats(tx, user);
      const now = new Date();
      return polls.map((p) => {
        const open = !p.closed_at && p.closes_at > now;
        const mine = flats.map((f) => ({ flat_id: f.id, flat: f.label, option_id: votes.find((v) => v.poll_id === p.id && v.flat_id === f.id)?.option_id ?? null }));
        const showResults = manager || !open || mine.some((m) => m.option_id);
        const own = votes.filter((v) => v.poll_id === p.id);
        return {
          ...p, open, my_votes: mine, total_votes: showResults ? own.length : null,
          options: options.filter((o) => o.poll_id === p.id).map((o) => ({ id: o.id, label: o.label, votes: showResults ? own.filter((v) => v.option_id === o.id).length : null })),
        };
      });
    });
  }

  create(societyId: string, input: PollDto, actorUserId: string) {
    const closes = new Date(input.closesAt);
    if (closes <= new Date()) throw new BadRequestException('The closing time must be in the future');
    const labels = input.options.map((o) => o.trim());
    if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw new BadRequestException('Each option must be different');
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('poll').values({
        society_id: societyId, question: input.question, description: input.description || null, closes_at: closes, created_by: actorUserId,
      }).returning('id').executeTakeFirstOrThrow();
      await tx.insertInto('poll_option').values(labels.map((label, position) => ({ society_id: societyId, poll_id: row.id, label, position }))).execute();
      const everyone = await this.notifications.idsWithRole(tx, societyId, ROLES);
      await this.notifications.notify(tx, societyId, everyone.filter((id) => id !== actorUserId), {
        kind: 'poll_new', title: `New poll: ${input.question}`, link: `/society/${societyId}/polls`,
      });
      await this.audit.record(tx, { societyId, actorUserId, action: 'poll.created', entityType: 'poll', entityId: row.id, detail: { title: input.question } });
      return row;
    });
  }

  close(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const p = await tx.selectFrom('poll').select(['question', 'closed_at', 'closes_at']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!p) throw new NotFoundException('Poll not found');
      if (p.closed_at || p.closes_at <= new Date()) throw new ConflictException('This poll is already closed');
      await tx.updateTable('poll').set({ closed_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'poll.closed', entityType: 'poll', entityId: id, detail: { title: p.question } });
    });
  }

  vote(societyId: string, id: string, input: VoteDto, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const p = await tx.selectFrom('poll').select(['closed_at', 'closes_at']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!p) throw new NotFoundException('Poll not found');
      if (p.closed_at || p.closes_at <= new Date()) throw new ConflictException('This poll is closed');
      if (!(await tx.selectFrom('poll_option').select('id').where('id', '=', input.optionId).where('poll_id', '=', id).executeTakeFirst())) {
        throw new BadRequestException('That is not an option of this poll');
      }
      const flats = await this.myFlats(tx, user);
      if (!flats.length) throw new ForbiddenException('Only people who live in a flat can vote');
      const flat = input.flatId ? flats.find((f) => f.id === input.flatId) : flats.length === 1 ? flats[0] : undefined;
      if (!flat) throw new BadRequestException(input.flatId ? 'That is not your flat' : 'Say which flat you are voting for');
      await tx.insertInto('poll_vote').values({ society_id: societyId, poll_id: id, flat_id: flat.id, option_id: input.optionId, voted_by: user.userId })
        .onConflict((oc) => oc.columns(['poll_id', 'flat_id']).doUpdateSet({ option_id: input.optionId, voted_by: user.userId, voted_at: new Date() })).execute();
    });
  }

  private async myFlats(tx: Tx, user: Principal) {
    const rows = await tx.selectFrom('occupancy as o').innerJoin('flat as f', 'f.id', 'o.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
      .select(['f.id', 'f.number', 't.name as tower']).where('o.email', '=', user.email).where('o.moved_out', 'is', null).execute();
    return rows.map((r) => ({ id: r.id, label: `${r.tower} ${r.number}` }));
  }
}
