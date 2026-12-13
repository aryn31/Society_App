import { BadRequestException, Inject, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { MembershipsService } from '../access/index.js';
import { AuditService } from '../audit/index.js';
import { hashPassword, RateLimiter, UsersService, verifyPassword } from '../auth/index.js';
import { sha256 } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { Mailer } from '../mail/index.js';
import { PropertyService } from '../property/index.js';
import type { RegisterDto } from './joining.dto.js';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

@Injectable()
export class JoiningService {
  private readonly logger = new Logger('Joining');

  constructor(
    private readonly db: DatabaseService,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly mailer: Mailer,
    private readonly memberships: MembershipsService,
    private readonly property: PropertyService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private hashCode(email: string, code: string) {
    return sha256(`${this.config.jwtSecret}:${email}:${code}`);
  }

  async sendCode(email: string, ip: string): Promise<void> {
    await this.limiter.hit(`code:ip:${ip}`, 20, 3600);
    await this.limiter.hit(`code:email:${email}`, 3, 900);
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const values = { code_hash: this.hashCode(email, code), attempts: 0, expires_at: new Date(Date.now() + CODE_MINUTES * 60_000) };
    await this.db.run({}, (tx) =>
      tx.insertInto('email_code').values({ email, ...values })
        .onConflict((oc) => oc.column('email').doUpdateSet(values))
        .execute(),
    );
    void this.mailer
      .send({
        to: email,
        subject: 'Your SocietyHub code',
        text: `Your code is ${code}. It works for ${CODE_MINUTES} minutes.`,
      })
      .catch((error) => this.logger.error(`Could not send code: ${error.message}`));
  }

  /** Wrong guesses are counted and committed; a right one is left for the caller to use up. */
  private async checkCode(email: string, code: string): Promise<void> {
    const ok = await this.db.run({}, async (tx) => {
      const row = await tx.selectFrom('email_code').selectAll().where('email', '=', email).forUpdate().executeTakeFirst();
      if (!row || row.expires_at < new Date() || row.attempts >= MAX_ATTEMPTS) return false;
      if (row.code_hash === this.hashCode(email, code)) return true;
      await tx.updateTable('email_code').set({ attempts: sql`attempts + 1` }).where('email', '=', email).execute();
      return false;
    });
    if (!ok) throw new BadRequestException('That code is wrong or has expired. Ask for a new one.');
  }

  async register(input: RegisterDto, ip: string): Promise<void> {
    await this.limiter.hit(`register:ip:${ip}`, 30, 900);
    await this.checkCode(input.email, input.code);

    const unknown = new BadRequestException('Check the society code, tower and flat number with your committee');
    const joinCode = input.joinCode.toUpperCase();
    const society = await this.db.run({ joinCode }, (tx) =>
      tx.selectFrom('society').select('id').where('join_code', '=', joinCode).executeTakeFirst(),
    );
    if (!society) throw unknown;

    const user = await this.db.run({}, (tx) => this.users.findByEmail(tx, input.email));
    if (user) {
      await this.limiter.hit(`login:email:${user.email}`, 10, 900);
      if (!(await verifyPassword(user.password_hash, input.password))) {
        throw new UnauthorizedException('Enter the current password of your SocietyHub account');
      }
    }
    const passwordHash = user ? undefined : await hashPassword(input.password);

    await this.db.run({ societyId: society.id }, async (tx) => {
      const flat = await tx.selectFrom('flat')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select('flat.id')
        .where(sql`lower(tower.name)`, '=', input.tower.toLowerCase())
        .where(sql`lower(flat.number)`, '=', input.flat.toLowerCase())
        .executeTakeFirst();
      if (!flat) throw unknown;
      const used = await tx.deleteFrom('email_code').where('email', '=', input.email).returning('email').executeTakeFirst();
      if (!used) throw new BadRequestException('That code has already been used');
      const userId = user?.id ?? (await this.users.create(tx, { email: input.email, name: input.name, passwordHash: passwordHash! }));
      await tx.insertInto('join_request')
        .values({ society_id: society.id, flat_id: flat.id, user_id: userId, relation: input.relation })
        .onConflict((oc) => oc.columns(['flat_id', 'user_id']).where('status', '=', 'pending').doNothing())
        .execute();
    });
  }

  pending(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const rows = await tx.selectFrom('join_request')
        .innerJoin('flat', 'flat.id', 'join_request.flat_id')
        .innerJoin('tower', 'tower.id', 'flat.tower_id')
        .select(['join_request.id', 'join_request.user_id', 'join_request.relation', 'join_request.created_at', 'flat.number', 'tower.name as tower'])
        .where('join_request.status', '=', 'pending')
        .orderBy('join_request.created_at')
        .limit(200)
        .execute();
      const users = new Map((await this.users.findPublicByIds(tx, rows.map((r) => r.user_id))).map((u) => [u.id, u]));
      return rows.map(({ user_id, number, tower, ...row }) => ({
        ...row,
        flat: `${tower}-${number}`,
        name: users.get(user_id)?.name,
        email: users.get(user_id)?.email,
      }));
    });
  }

  mine(userId: string) {
    return this.db.run({ userId }, (tx) =>
      tx.selectFrom('join_request').select(['id', 'status', 'created_at']).where('user_id', '=', userId)
        .orderBy('created_at', 'desc').limit(20).execute(),
    );
  }

  private async claim(tx: Tx, requestId: string, status: 'approved' | 'rejected', actorUserId: string) {
    const row = await tx.updateTable('join_request')
      .set({ status, decided_by: actorUserId, decided_at: new Date() })
      .where('id', '=', requestId)
      .where('status', '=', 'pending')
      .returning(['flat_id', 'user_id', 'relation'])
      .executeTakeFirst();
    if (!row) throw new NotFoundException('Request not found');
    return row;
  }

  decide(societyId: string, requestId: string, approve: boolean, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const request = await this.claim(tx, requestId, approve ? 'approved' : 'rejected', actorUserId);
      const [person] = await this.users.findPublicByIds(tx, [request.user_id]);
      if (approve) {
        const already = await tx.selectFrom('occupancy').select('id')
          .where('flat_id', '=', request.flat_id).where('email', '=', person!.email).where('moved_out', 'is', null)
          .executeTakeFirst();
        if (!already) {
          await this.property.addOccupancy(tx, societyId, request.flat_id, {
            name: person!.name, email: person!.email, relation: request.relation,
          });
        }
        await this.memberships.grant(tx, societyId, request.user_id, 'resident');
      }
      await this.audit.record(tx, {
        societyId, actorUserId, action: approve ? 'join.approved' : 'join.rejected',
        entityType: 'join_request', entityId: requestId, detail: { name: person!.name, role: request.relation },
      });
    });
  }
}
