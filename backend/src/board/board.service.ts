import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { DocumentDto, DocumentQuery } from './board.dto.js';

@Injectable()
export class BoardService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // --- documents ---------------------------------------------------------------

  listDocuments(societyId: string, query: DocumentQuery, manager: boolean) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('society_document').select(['id', 'title', 'category', 'url', 'description', 'committee_only', 'created_at', 'archived_at'])
        .orderBy('created_at', 'desc').orderBy('id');
      // Members see live documents meant for everyone; the committee also sees its own and the archive.
      if (!manager) q = q.where('archived_at', 'is', null).where('committee_only', '=', false);
      if (query.category) q = q.where('category', '=', query.category);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  addDocument(societyId: string, input: DocumentDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.insertInto('society_document').values({
        society_id: societyId, title: input.title, category: input.category, url: input.url,
        description: input.description || null, committee_only: input.committeeOnly ?? false, created_by: actorUserId,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'document.added', entityType: 'document', entityId: row.id, detail: { title: input.title } });
      return row;
    });
  }

  archiveDocument(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const d = await tx.updateTable('society_document').set({ archived_at: new Date() })
        .where('id', '=', id).where('archived_at', 'is', null).returning('title').executeTakeFirst();
      if (!d) throw new NotFoundException('Document not found or already archived');
      await this.audit.record(tx, { societyId, actorUserId, action: 'document.archived', entityType: 'document', entityId: id, detail: { title: d.title } });
    });
  }
}
