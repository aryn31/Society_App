import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { UsersService } from '../auth/index.js';
import { DatabaseService, type Role, type Tx } from '../database/index.js';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The roles a person holds in a society. The manager of the society's group is the head of the group and
   * holds the society admin's role in every society of it, without a membership row of their own.
   */
  async rolesOf(societyId: string, userId: string): Promise<Role[]> {
    const rows = await this.db.run({ societyId }, (tx) =>
      tx.selectFrom('membership').select('role')
        .where('society_id', '=', societyId)
        .where('user_id', '=', userId)
        .where('ended_at', 'is', null)
        .execute(),
    );
    const roles = rows.map((row) => row.role);
    if (!roles.includes('society_admin') && (await this.isGroupManagerOf(societyId, userId))) roles.push('society_admin');
    return roles;
  }

  /** True when the user manages the group this society belongs to. */
  async isGroupManagerOf(societyId: string, userId: string): Promise<boolean> {
    return this.isGroupViewer(societyId, userId);
  }

  /** True when the user manages the group this society belongs to. */
  async isGroupViewer(societyId: string, userId: string): Promise<boolean> {
    const row = await this.db.run({ userId }, (tx) =>
      tx.selectFrom('society')
        .innerJoin('group_manager', 'group_manager.group_id', 'society.group_id')
        .select('society.id')
        .where('society.id', '=', societyId)
        .where('group_manager.user_id', '=', userId)
        .executeTakeFirst(),
    );
    return !!row;
  }

  async societyStatus(societyId: string) {
    const row = await this.db.run({ societyId }, (tx) =>
      tx.selectFrom('society').select('status').where('id', '=', societyId).executeTakeFirst(),
    );
    return row?.status;
  }

  /** The caller's own memberships, across societies. */
  ownMemberships(tx: Tx, userId: string) {
    return tx.selectFrom('membership').select(['id', 'society_id', 'role'])
      .where('user_id', '=', userId)
      .where('ended_at', 'is', null)
      .execute();
  }

  list(societyId: string, page: { limit: number; offset: number }, filter: { role?: Role; search?: string } = {}) {
    return this.db.run({ societyId }, async (tx) => {
      let q = tx.selectFrom('membership').select(['id', 'user_id', 'role', 'created_at'])
        .where('society_id', '=', societyId)
        .where('ended_at', 'is', null);
      if (filter.role) q = q.where('role', '=', filter.role);
      if (filter.search) {
        const like = `%${filter.search.replace(/[\\%_]/g, '\\$&')}%`;
        q = q.where('user_id', 'in', tx.selectFrom('app_user').select('id')
          .where((eb) => eb.or([eb('name', 'ilike', like), eb('email', 'ilike', like)])));
      }
      const rows = await q.orderBy('created_at').orderBy('id').limit(page.limit).offset(page.offset).execute();
      const users = await this.users.findPublicByIds(tx, rows.map((row) => row.user_id));
      const byId = new Map(users.map((user) => [user.id, user]));
      return rows.map((row) => ({
        id: row.id,
        role: row.role,
        since: row.created_at,
        name: byId.get(row.user_id)?.name,
        email: byId.get(row.user_id)?.email,
      }));
    });
  }

  /** Adds a role inside the caller's society transaction; does nothing if already held. */
  async grant(tx: Tx, societyId: string, userId: string, role: Role): Promise<void> {
    await tx.insertInto('membership')
      .values({ society_id: societyId, user_id: userId, role })
      .onConflict((oc) => oc.columns(['society_id', 'user_id', 'role']).where('ended_at', 'is', null).doNothing())
      .execute();
  }

  async endRole(tx: Tx, societyId: string, userId: string, role: Exclude<Role, 'society_admin'>): Promise<void> {
    await tx.updateTable('membership').set({ ended_at: new Date() })
      .where('society_id', '=', societyId)
      .where('user_id', '=', userId)
      .where('role', '=', role)
      .where('ended_at', 'is', null)
      .execute();
  }

  async count(tx: Tx, societyId: string, role: Role): Promise<number> {
    const rows = await tx.selectFrom('membership').select('id')
      .where('society_id', '=', societyId).where('role', '=', role).where('ended_at', 'is', null)
      .execute();
    return rows.length;
  }

  /** Ends access at once; the row stays as history. */
  async end(societyId: string, membershipId: string, actorUserId: string): Promise<void> {
    await this.db.run({ societyId }, async (tx) => {
      // Locked so two admins cannot remove each other at the same moment.
      const admins = await tx.selectFrom('membership').select('id')
        .where('society_id', '=', societyId)
        .where('role', '=', 'society_admin')
        .where('ended_at', 'is', null)
        .orderBy('id')
        .forUpdate()
        .execute();
      const target = await tx.selectFrom('membership').select(['id', 'role', 'user_id'])
        .where('id', '=', membershipId)
        .where('society_id', '=', societyId)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (!target) throw new NotFoundException('Member not found');
      if (target.role === 'society_admin' && admins.length <= 1) {
        throw new ConflictException('A society must keep at least one admin');
      }
      await tx.updateTable('membership').set({ ended_at: new Date() }).where('id', '=', target.id).execute();
      await this.audit.record(tx, {
        societyId,
        actorUserId,
        action: 'membership.ended',
        entityType: 'membership',
        entityId: target.id,
        detail: { userId: target.user_id, role: target.role },
      });
    });
  }
}
