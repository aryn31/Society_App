import { BadRequestException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuditService } from '../audit/index.js';
import { decrypt, matchTotp, randomToken, sha256 } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { Mailer } from '../mail/index.js';
import { RateLimiter } from './rate-limiter.js';
import { hashPassword, UsersService, verifyPassword } from './users.service.js';

const SESSION_DAYS = 30;
const RESET_MINUTES = 60;
/** The only account the development code works for. */
const SAMPLE_OWNER = 'owner@societyhub.test';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface Principal {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
  /** Platform owner who passed the second factor in this session. */
  platform: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');
  private readonly dummyHash = hashPassword(randomToken());

  constructor(
    private readonly db: DatabaseService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly mailer: Mailer,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async login(email: string, password: string, code: string | undefined, ip: string): Promise<Tokens> {
    await this.limiter.hit(`login:ip:${ip}`, 30, 900);
    await this.limiter.hit(`login:email:${email}`, 10, 900);
    const user = await this.db.run({}, (tx) => this.users.findByEmail(tx, email));
    // Verify even for unknown emails, so timing does not reveal who has an account.
    const ok = await verifyPassword(user?.password_hash ?? (await this.dummyHash), password);
    const invalid = new UnauthorizedException('Invalid email, password or code');
    if (!user || !ok) throw invalid;

    return this.db.run({}, async (tx) => {
      const devCode =
        user.email === SAMPLE_OWNER && this.config.devOwnerCode !== undefined && code === this.config.devOwnerCode;
      if (user.is_platform_owner && !devCode) {
        const secret = decrypt(user.totp_secret_enc!, this.config.encryptionKey);
        const step = code ? matchTotp(secret, code) : null;
        if (step === null) throw invalid;
        // Each code works once.
        const used = await tx
          .updateTable('app_user')
          .set({ totp_last_step: step })
          .where('id', '=', user.id)
          .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
          .executeTakeFirst();
        if (!used.numUpdatedRows) throw invalid;
      }
      return this.startSession(tx, user.id, user.is_platform_owner);
    });
  }

  async refresh(refreshToken: string): Promise<Tokens> {
    const hash = sha256(refreshToken);
    const next = randomToken();
    // Failures return null instead of throwing, so a revocation is committed.
    const tokens = await this.db.run({}, async (tx) => {
      const session = await tx
        .updateTable('session')
        .set({ refresh_hash: sha256(next), previous_refresh_hash: hash })
        .where('refresh_hash', '=', hash)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', new Date())
        .returning(['id', 'user_id'])
        .executeTakeFirst();
      if (session) return this.tokens(session.user_id, session.id, next);
      // A token that was already rotated is being replayed: end that session.
      await tx
        .updateTable('session')
        .set({ revoked_at: new Date() })
        .where('previous_refresh_hash', '=', hash)
        .execute();
      return null;
    });
    if (!tokens) throw new UnauthorizedException('Session has expired. Sign in again.');
    return tokens;
  }

  /** Checked on every request, so sign-out and revocation apply at once. */
  async authenticate(accessToken: string): Promise<Principal> {
    let claims: { sub: string; sid: string };
    try {
      claims = await this.jwt.verifyAsync(accessToken);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    const row = await this.db.run({}, (tx) =>
      tx
        .selectFrom('session')
        .innerJoin('app_user', 'app_user.id', 'session.user_id')
        .select(['app_user.email', 'app_user.name', 'app_user.is_platform_owner', 'session.mfa'])
        .where('session.id', '=', claims.sid)
        .where('session.user_id', '=', claims.sub)
        .where('session.revoked_at', 'is', null)
        .where('session.expires_at', '>', new Date())
        .executeTakeFirst(),
    );
    if (!row) throw new UnauthorizedException('Session has ended');
    return {
      userId: claims.sub,
      sessionId: claims.sid,
      email: row.email,
      name: row.name,
      platform: row.is_platform_owner && row.mfa,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.db.run({}, (tx) =>
      tx.updateTable('session').set({ revoked_at: new Date() }).where('id', '=', sessionId).execute(),
    );
  }

  /** Always succeeds from the caller's view, whether or not the account exists. */
  async forgotPassword(email: string, ip: string): Promise<void> {
    await this.limiter.hit(`forgot:ip:${ip}`, 20, 3600);
    await this.limiter.hit(`forgot:email:${email}`, 3, 3600);
    const token = randomToken();
    const found = await this.db.run({}, async (tx) => {
      const user = await this.users.findByEmail(tx, email);
      if (!user) return false;
      await tx
        .insertInto('password_reset')
        .values({
          token_hash: sha256(token),
          user_id: user.id,
          expires_at: new Date(Date.now() + RESET_MINUTES * 60_000),
        })
        .execute();
      return true;
    });
    if (!found) return;
    void this.mailer
      .send({
        to: email,
        subject: 'Reset your SocietyHub password',
        text: `This link works once, for ${RESET_MINUTES} minutes:\n${this.config.appUrl}/reset-password?token=${token}`,
      })
      .catch((error) => this.logger.error(`Could not send reset email: ${error.message}`));
  }

  async resetPassword(token: string, password: string, ip: string): Promise<void> {
    await this.limiter.hit(`reset:ip:${ip}`, 20, 3600);
    const passwordHash = await hashPassword(password);
    await this.db.run({}, async (tx) => {
      const reset = await tx
        .updateTable('password_reset')
        .set({ used_at: new Date() })
        .where('token_hash', '=', sha256(token))
        .where('used_at', 'is', null)
        .where('expires_at', '>', new Date())
        .returning('user_id')
        .executeTakeFirst();
      if (!reset) throw new BadRequestException('This reset link is invalid or has expired');
      const userId = reset.user_id;
      await tx.updateTable('app_user').set({ password_hash: passwordHash }).where('id', '=', userId).execute();
      await tx.updateTable('password_reset').set({ used_at: new Date() })
        .where('user_id', '=', userId).where('used_at', 'is', null).execute();
      await tx.updateTable('session').set({ revoked_at: new Date() })
        .where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
      await this.audit.record(tx, {
        societyId: null,
        actorUserId: userId,
        action: 'user.password_reset',
        entityType: 'user',
        entityId: userId,
      });
    });
  }

  private async startSession(tx: Tx, userId: string, mfa: boolean): Promise<Tokens> {
    const refresh = randomToken();
    const session = await tx
      .insertInto('session')
      .values({
        user_id: userId,
        refresh_hash: sha256(refresh),
        previous_refresh_hash: null,
        mfa,
        expires_at: new Date(Date.now() + SESSION_DAYS * 86_400_000),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.tokens(userId, session.id, refresh);
  }

  private async tokens(userId: string, sessionId: string, refreshToken: string): Promise<Tokens> {
    return { accessToken: await this.jwt.signAsync({ sub: userId, sid: sessionId }), refreshToken };
  }
}
