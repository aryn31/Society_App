import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DatabaseService } from '../database/index.js';
import { NotificationsService } from '../notifications/index.js';

/** Reminders for jobs falling due and contracts about to expire. Each is sent once. */
@Injectable()
export class UpkeepSweep {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  async remind(societyId: string): Promise<void> {
    await this.db.run({ societyId }, async (tx) => {
      const jobs = await tx.selectFrom('job').select(['id', 'title', 'due_date'])
        .where('status', '<>', 'completed').where('reminded_at', 'is', null)
        .where('due_date', '<=', sql<string>`CURRENT_DATE + 2`).forUpdate().execute();
      const contracts = await tx.selectFrom('contract').select(['id', 'title', 'ends_on'])
        .where('reminded_at', 'is', null).where('ends_on', '<=', sql<string>`CURRENT_DATE + 30`).where('ends_on', '>=', sql<string>`CURRENT_DATE`)
        .forUpdate().execute();
      if (!jobs.length && !contracts.length) return;
      const people = await this.notifications.idsWithRole(tx, societyId, ['society_admin', 'committee']);
      for (const job of jobs) {
        await this.notifications.notify(tx, societyId, people, {
          kind: 'job_due', title: `Job due ${job.due_date}: ${job.title}`, link: `/society/${societyId}/maintenance`,
        });
        await tx.updateTable('job').set({ reminded_at: new Date() }).where('id', '=', job.id).execute();
      }
      for (const contract of contracts) {
        await this.notifications.notify(tx, societyId, people, {
          kind: 'contract_expiry', title: `Contract ends ${contract.ends_on}: ${contract.title}`, link: `/society/${societyId}/vendors`,
        });
        await tx.updateTable('contract').set({ reminded_at: new Date() }).where('id', '=', contract.id).execute();
      }
    });
  }
}
