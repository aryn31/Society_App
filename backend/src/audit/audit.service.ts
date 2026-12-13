import { Injectable } from '@nestjs/common';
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
  list(tx: Tx, page: { limit: number; offset: number }, societyId?: string) {
    let query = tx.selectFrom('audit_log').selectAll().orderBy('id', 'desc');
    if (societyId) query = query.where('society_id', '=', societyId);
    return query.limit(page.limit).offset(page.offset).execute();
  }
}
