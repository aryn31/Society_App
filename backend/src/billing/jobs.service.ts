import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { sql } from 'kysely';
import { DatabaseService } from '../database/index.js';
import { BillsService } from './bills.service.js';
import { PaymentsService } from './payments.service.js';

/** Background work. Started by main.ts only, so tests and one-off commands do not run it. */
@Injectable()
export class JobsService implements OnApplicationShutdown {
  private readonly logger = new Logger('Jobs');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly db: DatabaseService,
    private readonly bills: BillsService,
    private readonly payments: PaymentsService,
  ) {}

  start(): void {
    this.every(15 * 60_000, 'check pending payments', (id) => this.payments.reconcile(id));
    this.every(60 * 60_000, 'apply late fees', (id) => this.bills.applyLateFees(id));
  }

  private every(ms: number, name: string, work: (societyId: string) => Promise<unknown>) {
    const run = () => void this.run(name, work);
    setTimeout(run, 30_000).unref();
    this.timers.push(setInterval(run, ms).unref());
  }

  /** The lock makes several running copies of the app take turns instead of repeating work. */
  async run(name: string, work: (societyId: string) => Promise<unknown>): Promise<void> {
    try {
      await this.db.run({ platform: true }, async (tx) => {
        const lock = await sql<{ ok: boolean }>`SELECT pg_try_advisory_xact_lock(hashtext(${`job:${name}`})) AS ok`.execute(tx);
        if (!lock.rows[0]?.ok) return;
        const societies = await tx.selectFrom('society').select('id').where('status', '<>', 'suspended').execute();
        for (const society of societies) {
          try {
            await work(society.id);
          } catch (error) {
            this.logger.error(`Job "${name}" failed for one society: ${(error as Error).message}`);
          }
        }
      });
    } catch (error) {
      this.logger.error(`Job "${name}" failed: ${(error as Error).message}`);
    }
  }

  onApplicationShutdown(): void {
    this.timers.forEach(clearInterval);
  }
}
