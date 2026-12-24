import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AuditService, type AuditFilter } from '../audit/index.js';
import { UsersService, type Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import type { GroupAdminDto, GroupSocietyDto } from './societies.dto.js';
import { SocietiesService } from './societies.service.js';

/** What the head of a group does for the group: add societies, look after their admins, oversee activity. */
@Injectable()
export class GroupHeadService {
  constructor(
    private readonly db: DatabaseService,
    private readonly societies: SocietiesService,
    private readonly invitations: InvitationsService,
    private readonly memberships: MembershipsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  /** Same answer for "no such group" and "not its manager". */
  private async societyIds(groupId: string, user: Principal): Promise<string[]> {
    return this.db.run({ userId: user.userId }, async (tx) => {
      const mine = await tx.selectFrom('group_manager').select('group_id').where('group_id', '=', groupId).where('user_id', '=', user.userId).executeTakeFirst();
      if (!mine) throw new NotFoundException('Group not found');
      return (await tx.selectFrom('society').select('id').where('group_id', '=', groupId).execute()).map((r) => r.id);
    });
  }

  private async inGroup(groupId: string, societyId: string, user: Principal) {
    if (!(await this.societyIds(groupId, user)).includes(societyId)) throw new NotFoundException('Society not found in this group');
  }

  async createSociety(groupId: string, input: GroupSocietyDto, user: Principal) {
    await this.societyIds(groupId, user);
    return this.societies.create({ ...input }, user.userId, groupId);
  }

  /** Every society's admins, and who has been invited but has not accepted yet. */
  async admins(groupId: string, user: Principal) {
    const ids = await this.societyIds(groupId, user);
    return Promise.all(ids.map(async (societyId) => this.db.run({ societyId }, async (tx) => {
      const society = await tx.selectFrom('society').select(['id', 'name']).where('id', '=', societyId).executeTakeFirstOrThrow();
      const admins = await this.memberships.list(societyId, { limit: 100, offset: 0 }, { role: 'society_admin' });
      const pending = await tx.selectFrom('invitation').select(['id', 'email', 'name', 'expires_at'])
        .where('society_id', '=', societyId).where('role', '=', 'society_admin')
        .where('accepted_at', 'is', null).where('revoked_at', 'is', null).where('expires_at', '>', sql<Date>`now()`)
        .orderBy('created_at', 'desc').execute();
      return { societyId: society.id, society: society.name, admins, pending };
    })));
  }

  async inviteAdmin(groupId: string, societyId: string, input: GroupAdminDto, user: Principal) {
    await this.inGroup(groupId, societyId, user);
    const sent = await this.invitations.invite({ societyId, email: input.email, name: input.name, role: 'society_admin', invitedBy: user.userId });
    await this.db.run({ societyId }, (tx) => this.audit.record(tx, {
      societyId, actorUserId: user.userId, action: 'group.admin_invited', entityType: 'society', entityId: societyId, detail: { email: input.email },
    }));
    return sent;
  }

  /** A society keeps at least one admin; removing the last one is refused. */
  async removeAdmin(groupId: string, societyId: string, membershipId: string, user: Principal) {
    await this.inGroup(groupId, societyId, user);
    const target = await this.db.run({ societyId }, (tx) =>
      tx.selectFrom('membership').select('role').where('id', '=', membershipId).where('society_id', '=', societyId).where('ended_at', 'is', null).executeTakeFirst());
    if (!target) throw new NotFoundException('Admin not found');
    if (target.role !== 'society_admin') throw new ConflictException('That person is not an admin');
    await this.memberships.end(societyId, membershipId, user.userId);
  }

  /** The log of every society in the group, newest first. */
  async activity(groupId: string, page: { limit: number; offset: number }, filter: AuditFilter, user: Principal) {
    const ids = await this.societyIds(groupId, user);
    if (!ids.length) return [];
    return this.db.run({ userId: user.userId }, async (tx) => {
      const entries = await this.audit.listFor(tx, ids, page, filter);
      const names = new Map((await this.users.findPublicByIds(tx, [...new Set(entries.flatMap((e) => e.actor_user_id ?? []))])).map((u) => [u.id, u.name]));
      const societies = new Map((await tx.selectFrom('society').select(['id', 'name']).where('id', 'in', ids).execute()).map((s) => [s.id, s.name]));
      return entries.map((e) => ({ ...e, actor_name: names.get(e.actor_user_id ?? '') ?? null, society_name: societies.get(e.society_id ?? '') ?? null }));
    });
  }

  async activityFilters(groupId: string, user: Principal) {
    const ids = await this.societyIds(groupId, user);
    return this.db.run({ userId: user.userId }, async (tx: Tx) => {
      const o = ids.length ? await this.audit.optionsFor(tx, ids) : { actions: [], entityTypes: [], actorIds: [] };
      const people = await this.users.findPublicByIds(tx, o.actorIds);
      const societies = ids.length ? await tx.selectFrom('society').select(['id', 'name']).where('id', 'in', ids).orderBy('name').execute() : [];
      return { actions: o.actions, entityTypes: o.entityTypes, societies, actors: people.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)) };
    });
  }
}
