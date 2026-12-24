import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { DatabaseService, type ContactCategory } from '../database/index.js';
import { CONTACT_CATEGORIES, type ContactDto, type ContactUpdateDto } from './contacts.dto.js';

/** The national emergency numbers in India. A society can add them in one go and then edit them. */
const STANDARD: { category: ContactCategory; name: string; phone: string }[] = [
  { category: 'police', name: 'Police', phone: '100' },
  { category: 'fire', name: 'Fire brigade', phone: '101' },
  { category: 'ambulance', name: 'Ambulance', phone: '108' },
  { category: 'other', name: 'National emergency number', phone: '112' },
];

@Injectable()
export class ContactsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  list(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const rows = await tx.selectFrom('emergency_contact').select(['id', 'category', 'name', 'phone', 'note', 'position']).orderBy('position').orderBy('name').execute();
      // Shown in the order of the categories, which puts the most urgent first.
      return rows.sort((a, b) => CONTACT_CATEGORIES.indexOf(a.category) - CONTACT_CATEGORIES.indexOf(b.category));
    });
  }

  create(societyId: string, input: ContactDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const last = await tx.selectFrom('emergency_contact').select((eb) => eb.fn.max('position').as('p')).executeTakeFirst();
      const row = await tx.insertInto('emergency_contact').values({
        society_id: societyId, category: input.category, name: input.name, phone: input.phone, note: input.note || null, position: (last?.p ?? -1) + 1,
      }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record(tx, { societyId, actorUserId, action: 'contact.added', entityType: 'emergency_contact', entityId: row.id, detail: { name: input.name } });
      return row;
    });
  }

  update(societyId: string, id: string, input: ContactUpdateDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const set = {
        ...(input.category && { category: input.category }), ...(input.name && { name: input.name }),
        ...(input.phone && { phone: input.phone }), ...(input.note !== undefined && { note: input.note || null }),
      };
      if (!Object.keys(set).length) return;
      const row = await tx.updateTable('emergency_contact').set(set).where('id', '=', id).returning('name').executeTakeFirst();
      if (!row) throw new NotFoundException('Contact not found');
      await this.audit.record(tx, { societyId, actorUserId, action: 'contact.updated', entityType: 'emergency_contact', entityId: id, detail: { name: row.name } });
    });
  }

  remove(societyId: string, id: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.deleteFrom('emergency_contact').where('id', '=', id).returning('name').executeTakeFirst();
      if (!row) throw new NotFoundException('Contact not found');
      await this.audit.record(tx, { societyId, actorUserId, action: 'contact.removed', entityType: 'emergency_contact', entityId: id, detail: { name: row.name } });
    });
  }

  /** Adds the standard national numbers that are not already there. */
  addStandard(societyId: string, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const have = new Set((await tx.selectFrom('emergency_contact').select('phone').execute()).map((r) => r.phone.replace(/\s/g, '')));
      const missing = STANDARD.filter((s) => !have.has(s.phone));
      const last = await tx.selectFrom('emergency_contact').select((eb) => eb.fn.max('position').as('p')).executeTakeFirst();
      let position = (last?.p ?? -1) + 1;
      if (missing.length) {
        await tx.insertInto('emergency_contact').values(missing.map((m) => ({ society_id: societyId, ...m, position: position++ }))).execute();
        await this.audit.record(tx, { societyId, actorUserId, action: 'contact.standard_added', entityType: 'emergency_contact', entityId: societyId, detail: { count: missing.length } });
      }
      return { added: missing.length };
    });
  }
}
