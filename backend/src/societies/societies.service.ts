import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AuditService, type AuditFilter } from '../audit/index.js';
import { UsersService, type Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { PlansService, SubscriptionsService } from '../plans/index.js';
import { PropertyService } from '../property/index.js';
import type { CreateSocietyDto, SubscribeDto, UpdateSocietyDto } from './societies.dto.js';

const COLUMNS = ['id', 'name', 'address', 'registration_details', 'status', 'created_at', 'rules', 'emergency_contacts'] as const;

@Injectable()
export class SocietiesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly invitations: InvitationsService,
    private readonly memberships: MembershipsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly plans: PlansService,
    private readonly subscriptions: SubscriptionsService,
    private readonly property: PropertyService,
  ) {}

  /** Creates the society and its first admin invitation together. */
  async create(input: Omit<CreateSocietyDto, 'planId'> & { planId?: string }, actorUserId: string, groupId?: string) {
    const { societyId, token } = await this.db.run({ platform: true }, async (tx) => {
      const { id } = await tx.insertInto('society')
        .values({
          name: input.name,
          address: input.address,
          registration_details: input.registrationDetails ?? null,
          ...(groupId && { group_id: groupId }),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId: id,
        actorUserId,
        action: 'society.created',
        entityType: 'society',
        entityId: id,
        detail: { name: input.name, ...(groupId && { groupId }) },
      });
      if (input.planId) await this.plans.subscribe(tx, id, input.planId, undefined, actorUserId);
      const invitation = await this.invitations.create(tx, {
        societyId: id,
        email: input.adminEmail,
        name: input.adminName,
        role: 'society_admin',
        invitedBy: actorUserId,
      });
      return { societyId: id, token: invitation.token };
    });
    return { id: societyId, emailSent: await this.invitations.send(input.adminEmail, token) };
  }

  listAll(page: { limit: number; offset: number }) {
    return this.db.run({ platform: true }, (tx) =>
      tx.selectFrom('society').select([...COLUMNS, 'group_id'])
        .orderBy('created_at', 'desc').orderBy('id')
        .limit(page.limit).offset(page.offset)
        .execute(),
    );
  }

  async get(societyId: string) {
    const society = await this.db.run({ societyId }, (tx) =>
      tx.selectFrom('society').select(COLUMNS).where('id', '=', societyId).executeTakeFirst(),
    );
    if (!society) throw new NotFoundException('Society not found');
    return society;
  }

  async update(societyId: string, input: UpdateSocietyDto, actorUserId: string) {
    await this.db.run({ societyId }, async (tx) => {
      await tx.updateTable('society')
        .set({
          address: input.address,
          registration_details: input.registrationDetails || null,
          rules: input.rules || null,
          ...(input.emergencyContacts && { emergency_contacts: JSON.stringify(input.emergencyContacts) }),
        })
        .where('id', '=', societyId)
        .execute();
      await this.audit.record(tx, { societyId, actorUserId, action: 'society.updated', entityType: 'society', entityId: societyId });
    });
  }

  joinCode(societyId: string) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('society').select('join_code as joinCode').where('id', '=', societyId).executeTakeFirstOrThrow(),
    );
  }

  /** The old code stops working at once. */
  renewJoinCode(societyId: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.updateTable('society').set({ join_code: sql`new_join_code()` }).where('id', '=', societyId)
        .returning('join_code as joinCode').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'society.join_code_changed', entityType: 'society', entityId: societyId });
      return row;
    });
  }

  /** What the platform owner sees about one society: setup progress and plan, not residents. */
  async platformDetail(societyId: string) {
    const society = await this.get(societyId);
    const progress = await this.db.run({ societyId }, async (tx) => {
      const counts = await this.property.counts(tx);
      return {
        adminJoined: (await this.memberships.count(tx, societyId, 'society_admin')) > 0,
        profileCompleted: Boolean(society.rules) || society.emergency_contacts.length > 0
          || Boolean(await tx.selectFrom('emergency_contact').select('id').limit(1).executeTakeFirst()),
        flatsAdded: counts.flats > 0,
        residentsAdded: counts.residents > 0,
      };
    });
    const { subscription, billing } = await this.db.run({ platform: true }, async (tx) => ({
      subscription: await this.plans.current(tx, societyId),
      billing: await this.subscriptions.billing(tx, societyId),
    }));
    const { rules, emergency_contacts, ...basic } = society;
    return {
      ...basic,
      progress: { ...progress, planChosen: Boolean(subscription) },
      subscription: subscription ?? null,
      subscriptionBilling: billing,
    };
  }

  async subscribe(societyId: string, input: SubscribeDto, actorUserId: string) {
    await this.get(societyId);
    await this.db.run({ platform: true }, async (tx) => {
      await this.plans.subscribe(tx, societyId, input.planId, input.startsOn, actorUserId);
      await this.subscriptions.refreshStatus(tx, societyId, actorUserId);
    });
  }

  async activate(societyId: string, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      const result = await tx.updateTable('society').set({ status: 'active' })
        .where('id', '=', societyId).where('status', '=', 'setup').executeTakeFirst();
      if (!result.numUpdatedRows) throw new ConflictException('Only a society in setup can be marked active');
      await this.audit.record(tx, { societyId, actorUserId, action: 'society.activated', entityType: 'society', entityId: societyId });
    });
  }

  // --- groups of societies, managed by the platform owner ----------------------

  listGroups() {
    return this.db.run({ platform: true }, async (tx) => {
      const groups = await tx.selectFrom('society_group').select(['id', 'name', 'created_at']).orderBy('name').execute();
      const societies = await tx.selectFrom('society').select(['id', 'name', 'status', 'group_id'])
        .where('group_id', 'is not', null).orderBy('name').execute();
      const managers = await tx.selectFrom('group_manager').select(['group_id', 'user_id']).execute();
      const people = await this.users.findPublicByIds(tx, [...new Set(managers.map((m) => m.user_id))]);
      const byId = new Map(people.map((p) => [p.id, p]));
      return groups.map((g) => ({
        ...g,
        societies: societies.filter((s) => s.group_id === g.id),
        managers: managers.filter((m) => m.group_id === g.id).map((m) => ({ id: m.user_id, name: byId.get(m.user_id)?.name, email: byId.get(m.user_id)?.email })),
      }));
    });
  }

  createGroup(name: string, actorUserId: string) {
    return this.db.run({ platform: true }, async (tx) => {
      const exists = await tx.selectFrom('society_group').select('id').where(sql<boolean>`lower(name) = lower(${name})`).executeTakeFirst();
      if (exists) throw new ConflictException('A group with that name already exists');
      const group = await tx.insertInto('society_group').values({ name }).returning(['id', 'name']).executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId: null, actorUserId, action: 'group.created', entityType: 'group', entityId: group.id, detail: { name } });
      return group;
    });
  }

  async deleteGroup(groupId: string, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      const member = await tx.selectFrom('society').select('id').where('group_id', '=', groupId).executeTakeFirst();
      if (member) throw new ConflictException('Move the societies out of this group first');
      const gone = await tx.deleteFrom('society_group').where('id', '=', groupId).returning('name').executeTakeFirst();
      if (!gone) throw new NotFoundException('Group not found');
      await this.audit.record(tx, { societyId: null, actorUserId, action: 'group.deleted', entityType: 'group', entityId: groupId, detail: gone });
    });
  }

  async addGroupManager(groupId: string, email: string, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      const group = await tx.selectFrom('society_group').select('id').where('id', '=', groupId).executeTakeFirst();
      if (!group) throw new NotFoundException('Group not found');
      const user = await this.users.findByEmail(tx, email);
      if (!user) throw new NotFoundException('No account has that email. They need an account first, for example by accepting an invitation to a society.');
      await tx.insertInto('group_manager').values({ group_id: groupId, user_id: user.id })
        .onConflict((oc) => oc.doNothing()).execute();
      await this.audit.record(tx, { societyId: null, actorUserId, action: 'group.manager_added', entityType: 'group', entityId: groupId, detail: { email } });
    });
  }

  async removeGroupManager(groupId: string, userId: string, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      const gone = await tx.deleteFrom('group_manager').where('group_id', '=', groupId).where('user_id', '=', userId).executeTakeFirst();
      if (!gone.numDeletedRows) throw new NotFoundException('Manager not found');
      await this.audit.record(tx, { societyId: null, actorUserId, action: 'group.manager_removed', entityType: 'group', entityId: groupId, detail: { userId } });
    });
  }

  /** A group manager's view: each society's status and head counts, nothing personal. */
  async groupOverview(groupId: string, principal: Principal) {
    const found = await this.db.run({ userId: principal.userId }, async (tx) => {
      const group = await tx.selectFrom('society_group').select(['id', 'name']).where('id', '=', groupId).executeTakeFirst();
      if (!group) return null;
      const societies = await tx.selectFrom('society').select(['id', 'name', 'address', 'status']).where('group_id', '=', groupId).orderBy('name').execute();
      return { group, societies };
    });
    if (!found) throw new NotFoundException('Group not found');
    const societies = await Promise.all(found.societies.map(async (society) => ({
      ...society,
      ...(await this.db.run({ societyId: society.id }, (tx) => this.property.counts(tx))),
    })));
    return { ...found.group, societies };
  }

  async setGroup(societyId: string, groupId: string | null, actorUserId: string) {
    await this.db.run({ platform: true }, async (tx) => {
      if (groupId) {
        const group = await tx.selectFrom('society_group').select('id').where('id', '=', groupId).executeTakeFirst();
        if (!group) throw new NotFoundException('Group not found');
      }
      const result = await tx.updateTable('society').set({ group_id: groupId }).where('id', '=', societyId).executeTakeFirst();
      if (!result.numUpdatedRows) throw new NotFoundException('Society not found');
      await this.audit.record(tx, { societyId, actorUserId, action: 'society.group_changed', entityType: 'society', entityId: societyId, detail: { groupId } });
    });
  }

  me(principal: Principal) {
    return this.db.run({ userId: principal.userId }, async (tx) => {
      const memberships = await this.memberships.ownMemberships(tx, principal.userId);
      const ids = [...new Set(memberships.map((m) => m.society_id))];
      const societies = ids.length
        ? await tx.selectFrom('society').select(['id', 'name', 'status']).where('id', 'in', ids).execute()
        : [];
      const groups = await tx.selectFrom('group_manager')
        .innerJoin('society_group', 'society_group.id', 'group_manager.group_id')
        .select(['society_group.id', 'society_group.name']).where('group_manager.user_id', '=', principal.userId)
        .orderBy('society_group.name').execute();
      // The societies a group manager heads: they hold the admin role in each.
      const grouped = groups.length
        ? await tx.selectFrom('society').select(['id', 'name', 'status', 'group_id'])
          .where('group_id', 'in', groups.map((g) => g.id)).orderBy('name').execute()
        : [];
      return {
        groups: groups.map((g) => ({
          ...g,
          societies: grouped.filter((s) => s.group_id === g.id).map(({ id, name, status }) => ({ id, name, status })),
        })),
        id: principal.userId,
        email: principal.email,
        name: principal.name,
        platformOwner: principal.platform,
        societies: societies.map((society) => ({
          ...society,
          roles: memberships.filter((m) => m.society_id === society.id).map((m) => m.role),
        })),
      };
    });
  }

  auditForSociety(societyId: string, page: { limit: number; offset: number }, kind?: 'admin' | 'other', filter: AuditFilter = {}) {
    return this.db.run({ societyId }, (tx) => this.auditWithNames(tx, page, societyId, kind, { ...filter, societyId: undefined }));
  }

  auditForPlatform(page: { limit: number; offset: number }, filter: AuditFilter = {}) {
    return this.db.run({ platform: true }, (tx) => this.auditWithNames(tx, page, undefined, undefined, filter));
  }

  /** The values the filter drop-downs offer, with people and societies by name. */
  auditFilters(scope: { societyId: string } | { platform: true }, kind?: 'admin' | 'other') {
    return this.db.run(scope, async (tx) => {
      const societyId = 'societyId' in scope ? scope.societyId : undefined;
      const o = await this.audit.options(tx, societyId, kind);
      const people = await this.users.findPublicByIds(tx, o.actorIds);
      const societies = societyId ? [] : await tx.selectFrom('society').select(['id', 'name']).orderBy('name').execute();
      return {
        actions: o.actions, entityTypes: o.entityTypes, societies,
        actors: people.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
      };
    });
  }

  private async auditWithNames(tx: Tx, page: { limit: number; offset: number }, societyId?: string, kind?: 'admin' | 'other', filter: AuditFilter = {}) {
    const entries = await this.audit.list(tx, page, societyId, kind, filter);
    const ids = [...new Set(entries.flatMap((e) => e.actor_user_id ?? []))];
    const names = new Map((await this.users.findPublicByIds(tx, ids)).map((u) => [u.id, u.name]));
    return entries.map((e) => ({ ...e, actor_name: names.get(e.actor_user_id ?? '') ?? null }));
  }
}
