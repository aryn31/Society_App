import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Tx } from '../database/index.js';

export interface AuditEntry {
  societyId: string | null;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  detail?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  /** Written in the caller's transaction, so the action and its record succeed together. */
  async record(tx: Tx, entry: AuditEntry): Promise<void> {
    await tx
      .insertInto('audit_log')
      .values({
        society_id: entry.societyId,
        actor_user_id: entry.actorUserId,
        action: entry.action,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        detail: JSON.stringify(entry.detail ?? {}),
      })
      .execute();
  }

  /** Row-level security limits the rows to the transaction's scope. */
  list(tx: Tx, page: { limit: number; offset: number }, societyId?: string, kind?: 'admin' | 'other') {
    let query = tx.selectFrom('audit_log').selectAll().orderBy('id', 'desc');
    if (societyId) query = query.where('society_id', '=', societyId);
    if (kind) {
      // "Admin" means the actor is a society admin there, or the platform owner.
      const byAdmin = sql<boolean>`(
        EXISTS (SELECT 1 FROM membership m WHERE m.society_id = audit_log.society_id
                  AND m.user_id = audit_log.actor_user_id AND m.role = 'society_admin' AND m.ended_at IS NULL)
        OR EXISTS (SELECT 1 FROM app_user u WHERE u.id = audit_log.actor_user_id AND u.is_platform_owner))`;
      query = query.where(kind === 'admin' ? byAdmin : sql<boolean>`NOT ${byAdmin}`);
    }
    return query.limit(page.limit).offset(page.offset).execute();
  }
}
