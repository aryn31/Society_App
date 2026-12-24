import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import type { Principal } from '../auth/index.js';
import { DatabaseService, type Tx } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { DocumentDto, DocumentQuery, ListingDto, ListingQuery } from './board.dto.js';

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

  // --- listings ----------------------------------------------------------------

  listListings(societyId: string, query: ListingQuery, user: Principal) {
    return this.db.run({ societyId }, (tx) => {
      let q = tx.selectFrom('listing as l')
        .innerJoin('flat as f', 'f.id', 'l.flat_id').innerJoin('tower as t', 't.id', 'f.tower_id')
        .innerJoin('app_user as u', 'u.id', 'l.posted_by')
        .select(['l.id', 'l.kind', 'l.title', 'l.description', 'l.price_paise', 'l.contact_phone', 'l.status', 'l.created_at', 'l.expires_at',
          'u.name as posted_by_name', 'f.number as flat_number', 't.name as tower'])
        .select(sql<boolean>`(l.posted_by = ${user.userId})`.as('is_mine'))
        .orderBy('l.created_at', 'desc').orderBy('l.id');
      q = query.mine ? q.where('l.posted_by', '=', user.userId) : q.where('l.status', '=', 'active').where('l.expires_at', '>', sql<Date>`now()`);
      if (query.kind) q = q.where('l.kind', '=', query.kind);
      return q.limit(query.limit).offset(query.offset).execute();
    });
  }

  postListing(societyId: string, input: ListingDto, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const flats = await tx.selectFrom('occupancy').select('flat_id').where('email', '=', user.email).where('moved_out', 'is', null).execute();
      if (!flats.length) throw new ForbiddenException('Only people who live in a flat can post');
      const flat = input.flatId ? flats.find((f) => f.flat_id === input.flatId) : flats.length === 1 ? flats[0] : undefined;
      if (!flat) throw new BadRequestException(input.flatId ? 'That is not your flat' : 'Say which flat you are posting from');
      if (input.kind === 'free' && input.pricePaise) throw new BadRequestException('A free item has no price');
      const row = await tx.insertInto('listing').values({
        society_id: societyId, kind: input.kind, title: input.title, description: input.description || null,
        price_paise: input.pricePaise ?? null, contact_phone: input.contactPhone || null, flat_id: flat.flat_id, posted_by: user.userId,
      }).returning('id').executeTakeFirstOrThrow();
      return row;
    });
  }

  /** The poster closes their own listing. */
  closeListing(societyId: string, id: string, user: Principal) {
    return this.db.run({ societyId }, async (tx) => {
      const l = await this.listing(tx, id);
      if (l.posted_by !== user.userId) throw new ForbiddenException('Only the person who posted this can close it');
      if (l.status !== 'active') throw new ConflictException('This listing is already closed');
      await tx.updateTable('listing').set({ status: 'closed' }).where('id', '=', id).execute();
    });
  }

  /** The admin or committee takes a listing down and tells the poster why. */
  removeListing(societyId: string, id: string, reason: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const l = await this.listing(tx, id);
      if (l.status === 'removed') throw new ConflictException('This listing was already removed');
      await tx.updateTable('listing').set({ status: 'removed', removed_reason: reason }).where('id', '=', id).execute();
      await this.notifications.notify(tx, societyId, [l.posted_by], { kind: 'listing_removed', title: `Your listing "${l.title}" was removed`, body: reason, link: `/society/${societyId}/listings` });
      await this.audit.record(tx, { societyId, actorUserId, action: 'listing.removed', entityType: 'listing', entityId: id, detail: { title: l.title } });
    });
  }

  private async listing(tx: Tx, id: string) {
    const l = await tx.selectFrom('listing').select(['posted_by', 'status', 'title']).where('id', '=', id).forUpdate().executeTakeFirst();
    if (!l) throw new NotFoundException('Listing not found');
    return l;
  }
}
