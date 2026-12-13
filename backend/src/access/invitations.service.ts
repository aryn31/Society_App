import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { hashPassword, RateLimiter, UsersService, verifyPassword } from '../auth/index.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Role, type Tx } from '../database/index.js';
import { Mailer } from '../mail/index.js';

const INVITE_DAYS = 7;

export interface NewInvitation {
  societyId: string;
  email: string;
  name: string;
  role: Role;
  invitedBy: string;
}

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger('Invitations');

  constructor(
    private readonly db: DatabaseService,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly mailer: Mailer,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Runs in the caller's transaction. Call send() after it commits. */
  async create(tx: Tx, input: NewInvitation): Promise<{ id: string; token: string }> {
    const user = await this.users.findByEmail(tx, input.email);
    if (user) {
      const member = await tx.selectFrom('membership').select('id')
        .where('society_id', '=', input.societyId)
        .where('user_id', '=', user.id)
        .where('role', '=', input.role)
        .where('ended_at', 'is', null)
        .executeTakeFirst();
      if (member) throw new ConflictException('This person already has that role');
    }
    // A new invitation replaces any earlier unused one.
    await tx.updateTable('invitation').set({ revoked_at: new Date() })
      .where('society_id', '=', input.societyId)
      .where('email', '=', input.email)
      .where('role', '=', input.role)
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .execute();
    const token = randomToken();
    const { id } = await tx.insertInto('invitation')
      .values({
        society_id: input.societyId,
        email: input.email,
        name: input.name,
        role: input.role,
        token_hash: sha256(token),
        invited_by: input.invitedBy,
        expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.audit.record(tx, {
      societyId: input.societyId,
      actorUserId: input.invitedBy,
      action: 'invitation.created',
      entityType: 'invitation',
      entityId: id,
      detail: { email: input.email, role: input.role },
    });
    return { id, token };
  }

  /** Withdraws unused invitations, for example when a resident moves out. */
  async revokeFor(tx: Tx, societyId: string, email: string, role: Role): Promise<void> {
    await tx.updateTable('invitation').set({ revoked_at: new Date() })
      .where('society_id', '=', societyId)
      .where('email', '=', email)
      .where('role', '=', role)
      .where('accepted_at', 'is', null)
      .where('revoked_at', 'is', null)
      .execute();
  }

  /** A failed email does not undo the invitation; it can be sent again. */
  async send(email: string, token: string): Promise<boolean> {
    try {
      await this.mailer.send({
        to: email,
        subject: 'You are invited to SocietyHub',
        text: `Accept within ${INVITE_DAYS} days:\n${this.config.appUrl}/accept-invite?token=${token}`,
      });
      return true;
    } catch (error) {
      this.logger.error(`Could not send invitation: ${(error as Error).message}`);
      return false;
    }
  }

  async invite(input: NewInvitation) {
    const { id, token } = await this.db.run({ societyId: input.societyId }, (tx) => this.create(tx, input));
    return { id, emailSent: await this.send(input.email, token) };
  }

  listPending(societyId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId }, (tx) =>
      tx.selectFrom('invitation').select(['id', 'email', 'name', 'role', 'expires_at', 'created_at'])
        .where('society_id', '=', societyId)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .orderBy('created_at', 'desc').orderBy('id')
        .limit(page.limit).offset(page.offset)
        .execute(),
    );
  }

  async revoke(societyId: string, invitationId: string, actorUserId: string): Promise<void> {
    await this.db.run({ societyId }, async (tx) => {
      const result = await tx.updateTable('invitation').set({ revoked_at: new Date() })
        .where('id', '=', invitationId)
        .where('society_id', '=', societyId)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (!result.numUpdatedRows) throw new NotFoundException('Invitation not found');
      await this.audit.record(tx, {
        societyId,
        actorUserId,
        action: 'invitation.revoked',
        entityType: 'invitation',
        entityId: invitationId,
      });
    });
  }

  /**
   * New users choose a password. Existing users must give their current one:
   * an invitation never changes the password of an account.
   */
  async accept(token: string, password: string, name: string | undefined, ip: string): Promise<void> {
    await this.limiter.hit(`invite:ip:${ip}`, 30, 900);
    const inviteHash = sha256(token);
    const invalid = new BadRequestException('This invitation is invalid or has expired');
    const found = await this.db.run({ inviteHash }, async (tx) => {
      const invitation = await tx.selectFrom('invitation').selectAll()
        .where('token_hash', '=', inviteHash)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', new Date())
        .executeTakeFirst();
      return invitation && { invitation, user: await this.users.findByEmail(tx, invitation.email) };
    });
    if (!found) throw invalid;
    const { invitation, user } = found;

    if (user) {
      await this.limiter.hit(`login:email:${user.email}`, 10, 900);
      if (!(await verifyPassword(user.password_hash, password))) {
        throw new UnauthorizedException('Enter the current password of your SocietyHub account');
      }
    }
    const passwordHash = user ? undefined : await hashPassword(password);

    await this.db.run({ societyId: invitation.society_id }, async (tx) => {
      const claimed = await tx.updateTable('invitation').set({ accepted_at: new Date() })
        .where('id', '=', invitation.id)
        .where('accepted_at', 'is', null)
        .where('revoked_at', 'is', null)
        .executeTakeFirst();
      if (!claimed.numUpdatedRows) throw invalid;
      const userId = user?.id ?? (await this.users.create(tx, {
        email: invitation.email,
        name: name ?? invitation.name,
        passwordHash: passwordHash!,
      }));
      await tx.insertInto('membership')
        .values({ society_id: invitation.society_id, user_id: userId, role: invitation.role })
        .onConflict((oc) => oc.columns(['society_id', 'user_id', 'role']).where('ended_at', 'is', null).doNothing())
        .execute();
      await this.audit.record(tx, {
        societyId: invitation.society_id,
        actorUserId: userId,
        action: 'invitation.accepted',
        entityType: 'invitation',
        entityId: invitation.id,
        detail: { role: invitation.role },
      });
    });
  }
}
