import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { JobsService } from '../billing/index.js';
import { NotificationsService } from '../notifications/index.js';
import { SubscriptionsService } from '../plans/index.js';
import { UpkeepSweep } from '../upkeep/index.js';
import { ComplaintsService } from './complaints.service.js';
import { NoticesService } from './notices.service.js';

/** Background work for milestone 4. Started by main.ts only. */
@Injectable()
export class OperationsJobs implements OnApplicationShutdown {
  private readonly logger = new Logger('Jobs');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly jobs: JobsService,
    private readonly notifications: NotificationsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly complaints: ComplaintsService,
    private readonly upkeep: UpkeepSweep,
    private readonly notices: NoticesService,
  ) {}

  start(): void {
    this.every(60_000, 10_000, () => this.notifications.deliverEmails());
    this.every(60 * 60_000, 40_000, () => this.subscriptions.sweep());
    this.every(60 * 60_000, 50_000, () => this.jobs.run('close resolved complaints', (id) => this.complaints.autoClose(id)));
    this.every(10 * 60_000, 30_000, () => this.jobs.run('delete expired notices', (id) => this.notices.sweep(id)));
    this.every(60 * 60_000, 60_000, () => this.jobs.run('job and contract reminders', (id) => this.upkeep.remind(id)));
  }

  private every(ms: number, first: number, work: () => Promise<unknown>) {
    const run = () => void work().catch((error: Error) => this.logger.error(error.message));
    setTimeout(run, first).unref();
    this.timers.push(setInterval(run, ms).unref());
  }

  onApplicationShutdown(): void {
    this.timers.forEach(clearInterval);
  }
}
