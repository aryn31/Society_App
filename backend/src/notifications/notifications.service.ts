import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { Mailer } from '../mail/index.js';

export interface NotificationInput {
  kind: string;
  title: string;
  body?: string;
  /** A path inside the web app, such as /society/<id>/complaints/<id>. */
  link?: string;
}

const MAX_ATTEMPTS = 5;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  constructor(
    private readonly db: DatabaseService,
    private readonly mailer: Mailer,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Written in the caller's transaction, so it exists only if the action it reports succeeded. */
  async notify(tx: Tx, societyId: string, userIds: string[], input: NotificationInput): Promise<void> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return;
    await tx.insertInto('notification')
      .values(ids.map((user_id) => ({
        society_id: societyId, user_id, kind: input.kind, title: input.title, body: input.body ?? '', link: input.link ?? null,
      })))
      .execute();
  }

  async adminIds(tx: Tx, societyId: string): Promise<string[]> {
    const rows = await tx.selectFrom('membership').select('user_id')
      .where('society_id', '=', societyId).where('role', '=', 'society_admin').where('ended_at', 'is', null).execute();
    return rows.map((r) => r.user_id);
  }

  async idsWithRole(tx: Tx, societyId: string, roles: string[]): Promise<string[]> {
    const rows = await tx.selectFrom('membership').select('user_id')
      .where('society_id', '=', societyId).where('role', 'in', roles as never[]).where('ended_at', 'is', null).execute();
    return rows.map((r) => r.user_id);
  }

  // --- the inbox ---------------------------------------------------------------

  inbox(societyId: string, userId: string, page: { limit: number; offset: number }) {
    return this.db.run({ societyId, userId }, (tx) =>
      tx.selectFrom('notification').select(['id', 'kind', 'title', 'body', 'link', 'read_at', 'created_at'])
        .where('society_id', '=', societyId).where('user_id', '=', userId)
        .orderBy('created_at', 'desc').orderBy('id').limit(page.limit).offset(page.offset).execute(),
    );
  }

  async unreadCount(societyId: string, userId: string): Promise<{ unread: number }> {
    const row = await this.db.run({ societyId, userId }, (tx) =>
      tx.selectFrom('notification').select(sql<number>`count(*)::int`.as('n'))
        .where('society_id', '=', societyId).where('user_id', '=', userId).where('read_at', 'is', null).executeTakeFirstOrThrow(),
    );
    return { unread: row.n };
  }

  async markRead(societyId: string, userId: string, id: string): Promise<void> {
    await this.db.run({ societyId, userId }, (tx) =>
      tx.updateTable('notification').set({ read_at: new Date() })
        .where('id', '=', id).where('society_id', '=', societyId).where('user_id', '=', userId).where('read_at', 'is', null).execute(),
    );
  }

  async markAllRead(societyId: string, userId: string): Promise<void> {
    await this.db.run({ societyId, userId }, (tx) =>
      tx.updateTable('notification').set({ read_at: new Date() })
        .where('society_id', '=', societyId).where('user_id', '=', userId).where('read_at', 'is', null).execute(),
    );
  }

  // --- devices (push is not sent yet) ------------------------------------------

  async registerDevice(userId: string, token: string, platform: 'android' | 'ios' | 'web'): Promise<void> {
    await this.db.run({ userId, platform: true }, async (tx) => {
      // A device that changes hands moves to the new signed-in user.
      await tx.deleteFrom('device_token').where('token', '=', token).execute();
      await tx.insertInto('device_token').values({ user_id: userId, token, platform }).execute();
    });
  }

  async removeDevice(userId: string, token: string): Promise<void> {
    await this.db.run({ userId }, (tx) => tx.deleteFrom('device_token').where('token', '=', token).where('user_id', '=', userId).execute());
  }

  // --- delivery by email, in the background -------------------------------------

  /** Sends what is waiting, retrying failures, and records the outcome of each. */
  async deliverEmails(): Promise<number> {
    return this.db.run({ platform: true }, async (tx) => {
      const lock = await sql<{ ok: boolean }>`SELECT pg_try_advisory_xact_lock(hashtext('job:notification-email')) AS ok`.execute(tx);
      if (!lock.rows[0]?.ok) return 0;
      const batch = await tx.selectFrom('notification')
        .innerJoin('app_user', 'app_user.id', 'notification.user_id')
        .select(['notification.id', 'notification.title', 'notification.body', 'notification.link',
          'notification.email_attempts', 'app_user.email', 'app_user.name'])
        .where('notification.email_status', 'in', ['pending', 'failed'])
        .where('notification.email_attempts', '<', MAX_ATTEMPTS)
        .orderBy('notification.created_at').limit(50).forUpdate('notification').skipLocked().execute();
      for (const n of batch) {
        const link = n.link ? `\n\n${this.config.appUrl}${n.link}` : '';
        try {
          await this.mailer.send({ to: n.email, subject: n.title, text: `Hello ${n.name},\n\n${n.body || n.title}${link}` });
          await tx.updateTable('notification').set({ email_status: 'sent', email_attempts: n.email_attempts + 1 }).where('id', '=', n.id).execute();
        } catch (error) {
          this.logger.warn(`Email for notification ${n.id} failed: ${(error as Error).message}`);
          await tx.updateTable('notification').set({ email_status: 'failed', email_attempts: n.email_attempts + 1 }).where('id', '=', n.id).execute();
        }
      }
      return batch.length;
    });
  }
}
