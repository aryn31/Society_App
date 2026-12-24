import { Injectable } from '@nestjs/common';
import { sql, type SelectQueryBuilder } from 'kysely';
import type { Database, Tx } from '../database/index.js';

export interface AuditFilter {
  action?: string;
  entityType?: string;
  actorId?: string;
  societyId?: string;
  /** Inclusive dates, YYYY-MM-DD. */
  from?: string;
  to?: string;
  search?: string;
}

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
  list(tx: Tx, page: { limit: number; offset: number }, societyId?: string, kind?: 'admin' | 'other', filter: AuditFilter = {}) {
    let query = tx.selectFrom('audit_log').selectAll().orderBy('id', 'desc');
    if (societyId) query = query.where('society_id', '=', societyId);
    query = this.filtered(query, kind, filter);
    return query.limit(page.limit).offset(page.offset).execute();
  }

  /** The log of several societies at once, for the head of a group. */
  listFor(tx: Tx, societyIds: string[], page: { limit: number; offset: number }, filter: AuditFilter = {}) {
    let query = tx.selectFrom('audit_log').selectAll().where('society_id', 'in', societyIds).orderBy('id', 'desc');
    query = this.filtered(query, undefined, filter);
    return query.limit(page.limit).offset(page.offset).execute();
  }

  async optionsFor(tx: Tx, societyIds: string[]) {
    const base = () => tx.selectFrom('audit_log').where('society_id', 'in', societyIds);
    const actions = await base().select('action').distinct().orderBy('action').execute();
    const entityTypes = await base().select('entity_type').distinct().orderBy('entity_type').execute();
    const actorRows = await base().select('actor_user_id').distinct().execute();
    return { actions: actions.map((r) => r.action), entityTypes: entityTypes.map((r) => r.entity_type), actorIds: actorRows.flatMap((r) => r.actor_user_id ?? []) };
  }

  /** What the filter drop-downs offer: only values that actually appear in this log. */
  async options(tx: Tx, societyId?: string, kind?: 'admin' | 'other') {
    const base = () => this.filtered(tx.selectFrom('audit_log').$if(!!societyId, (q) => q.where('society_id', '=', societyId!)), kind, {});
    const actions = await base().select('action').distinct().orderBy('action').execute();
    const entityTypes = await base().select('entity_type').distinct().orderBy('entity_type').execute();
    const actorRows = await base().select('actor_user_id').distinct().execute();
    return {
      actions: actions.map((r) => r.action),
      entityTypes: entityTypes.map((r) => r.entity_type),
      actorIds: actorRows.flatMap((r) => r.actor_user_id ?? []),
    };
  }

  private filtered<Q extends SelectQueryBuilder<Database, 'audit_log', object>>(query: Q, kind: 'admin' | 'other' | undefined, f: AuditFilter): Q {
    if (f.societyId) query = query.where('society_id', '=', f.societyId) as Q;
    if (f.action) query = query.where('action', '=', f.action) as Q;
    if (f.entityType) query = query.where('entity_type', '=', f.entityType) as Q;
    if (f.actorId) query = query.where('actor_user_id', '=', f.actorId) as Q;
    if (f.from) query = query.where('created_at', '>=', sql<Date>`${f.from}::date`) as Q;
    if (f.to) query = query.where('created_at', '<', sql<Date>`(${f.to}::date + 1)`) as Q;
    if (f.search) {
      const like = `%${f.search.replace(/[\\%_]/g, '\\$&')}%`;
      query = query.where(sql<boolean>`(audit_log.detail::text ILIKE ${like} OR audit_log.action ILIKE ${like})`) as Q;
    }
    if (kind) {
      // "Admin" means the actor is a society admin there, the head of its group, or the platform owner.
      const byAdmin = sql<boolean>`(
        EXISTS (SELECT 1 FROM membership m WHERE m.society_id = audit_log.society_id
                  AND m.user_id = audit_log.actor_user_id AND m.role = 'society_admin' AND m.ended_at IS NULL)
        OR EXISTS (SELECT 1 FROM society so JOIN group_manager gm ON gm.group_id = so.group_id
                    WHERE so.id = audit_log.society_id AND gm.user_id = audit_log.actor_user_id)
        OR EXISTS (SELECT 1 FROM app_user u WHERE u.id = audit_log.actor_user_id AND u.is_platform_owner))`;
      query = query.where(kind === 'admin' ? byAdmin : sql<boolean>`NOT ${byAdmin}`) as Q;
    }
    return query;
  }
}
