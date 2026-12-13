import { Injectable, NotFoundException } from '@nestjs/common';
import { InvitationsService, MembershipsService } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import { UsersService, type Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import type { CreateSocietyDto } from './societies.dto.js';

const COLUMNS = ['id', 'name', 'address', 'registration_details', 'status', 'created_at'] as const;

@Injectable()
export class SocietiesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly invitations: InvitationsService,
    private readonly memberships: MembershipsService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
  ) {}

  /** Creates the society and its first admin invitation together. */
  async create(input: CreateSocietyDto, actorUserId: string) {
    const { societyId, token } = await this.db.run({ platform: true }, async (tx) => {
      const { id } = await tx.insertInto('society')
        .values({
          name: input.name,
          address: input.address,
          registration_details: input.registrationDetails ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        societyId: id,
        actorUserId,
        action: 'society.created',
        entityType: 'society',
        entityId: id,
        detail: { name: input.name },
      });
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
      tx.selectFrom('society').select(COLUMNS)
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

  me(principal: Principal) {
    return this.db.run({ userId: principal.userId }, async (tx) => {
      const memberships = await this.memberships.ownMemberships(tx, principal.userId);
      const ids = [...new Set(memberships.map((m) => m.society_id))];
      const societies = ids.length
        ? await tx.selectFrom('society').select(['id', 'name', 'status']).where('id', 'in', ids).execute()
        : [];
      return {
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

  auditForSociety(societyId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, (tx) => this.auditWithNames(tx, page, societyId));
  }

  auditForPlatform(page: { limit: number; offset: number }) {
    return this.db.run({ platform: true }, (tx) => this.auditWithNames(tx, page));
  }

  private async auditWithNames(tx: Tx, page: { limit: number; offset: number }, societyId?: string) {
    const entries = await this.audit.list(tx, page, societyId);
    const ids = [...new Set(entries.flatMap((e) => e.actor_user_id ?? []))];
    const names = new Map((await this.users.findPublicByIds(tx, ids)).map((u) => [u.id, u.name]));
    return entries.map((e) => ({ ...e, actor_name: names.get(e.actor_user_id ?? '') ?? null }));
  }
}
