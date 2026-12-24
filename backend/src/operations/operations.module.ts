import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { BillingModule } from '../billing/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { PlansModule } from '../plans/index.js';
import { PropertyModule } from '../property/index.js';
import { UpkeepModule } from '../upkeep/index.js';
import { ComplaintsService } from './complaints.service.js';
import { DashboardService } from './dashboard.service.js';
import { NoticesService } from './notices.service.js';
import { OperationsController } from './operations.controller.js';
import { OperationsJobs } from './operations.jobs.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, BillingModule, NotificationsModule, PlansModule, PropertyModule, UpkeepModule],
  controllers: [OperationsController],
  providers: [ComplaintsService, NoticesService, DashboardService, OperationsJobs],
  exports: [OperationsJobs],
})
export class OperationsModule {}
