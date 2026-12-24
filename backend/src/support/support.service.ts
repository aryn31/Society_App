import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { TicketQuery } from './support.dto.js';

type Scope = { societyId: string } | { platform: true };

@Injectable()
export class SupportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** A society sees its own tickets; the platform owner sees every society's. */
  list(scope: Scope, query: TicketQuery) {
    return this.db.run(scope, (tx) => {
      let q = tx.selectFrom('support_ticket as t').innerJoin('society as s', 's.id', 't.society_id')
        .select(['t.id', 't.number', 't.subject', 't.status', 't.created_at', 't.last_message_at', 't.society_id', 's.name as society_name'])
        .orderBy('t.last_message_at', 'desc').orderBy('t.id');
      if ('societyId' in scope) q = q.where('t.society_id', '=', scope.societyId);
      if (query.status) q = q.where('t.status', '=', query.status);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  get(scope: Scope, id: string) {
    return this.db.run(scope, async (tx) => {
      const ticket = await this.ticket(tx, scope, id);
      const messages = await tx.selectFrom('support_message as m').innerJoin('app_user as u', 'u.id', 'm.author_id')
        .select(['m.id', 'm.body', 'm.from_platform', 'm.created_at', 'u.name as author'])
        .where('m.ticket_id', '=', id).orderBy('m.created_at').orderBy('m.id').execute();
      return { ...ticket, messages };
    });
  }

  raise(societyId: string, subject: string, body: string, userId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const t = await tx.insertInto('support_ticket').values({ society_id: societyId, subject, created_by: userId }).returning(['id', 'number']).executeTakeFirstOrThrow();
      await tx.insertInto('support_message').values({ society_id: societyId, ticket_id: t.id, author_id: userId, from_platform: false, body }).execute();
      await this.audit.record(tx, { societyId, actorUserId: userId, action: 'support.raised', entityType: 'support_ticket', entityId: t.id, detail: { title: subject } });
      return t;
    });
  }

  reply(scope: Scope, id: string, body: string, userId: string) {
    return this.db.run(scope, async (tx) => {
      const t = await this.ticket(tx, scope, id, true);
      if (t.status === 'closed') throw new ConflictException('This request is closed. Raise a new one.');
      const fromPlatform = 'platform' in scope;
      await tx.insertInto('support_message').values({ society_id: t.society_id, ticket_id: id, author_id: userId, from_platform: fromPlatform, body }).execute();
      await tx.updateTable('support_ticket').set({ last_message_at: new Date() }).where('id', '=', id).execute();
      if (fromPlatform) {
        await this.notifications.notify(tx, t.society_id, await this.notifications.adminIds(tx, t.society_id), {
          kind: 'support_reply', title: `Support replied: ${t.subject}`, link: `/society/${t.society_id}/support`,
        });
        await this.audit.record(tx, { societyId: t.society_id, actorUserId: userId, action: 'support.replied', entityType: 'support_ticket', entityId: id, detail: { title: t.subject } });
      }
    });
  }

  close(scope: Scope, id: string, userId: string) {
    return this.db.run(scope, async (tx) => {
      const t = await this.ticket(tx, scope, id, true);
      if (t.status === 'closed') throw new ConflictException('This request is already closed');
      await tx.updateTable('support_ticket').set({ status: 'closed', closed_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record(tx, { societyId: t.society_id, actorUserId: userId, action: 'support.closed', entityType: 'support_ticket', entityId: id, detail: { title: t.subject } });
    });
  }

  private async ticket(tx: Tx, scope: Scope, id: string, lock = false) {
    let q = tx.selectFrom('support_ticket').select(['id', 'number', 'society_id', 'subject', 'status', 'created_at']).where('id', '=', id);
    if ('societyId' in scope) q = q.where('society_id', '=', scope.societyId);
    if (lock) q = q.forUpdate();
    const t = await q.executeTakeFirst();
    if (!t) throw new NotFoundException('Support request not found');
    return t;
  }
}
