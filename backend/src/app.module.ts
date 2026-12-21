import { Module } from '@nestjs/common';
import { AccessModule } from './access/index.js';
import { AuditModule } from './audit/index.js';
import { AuthModule } from './auth/index.js';
import { BillingModule } from './billing/index.js';
import { CommunityModule } from './community/index.js';
import { DatabaseModule } from './database/index.js';
import { HealthController } from './health.controller.js';
import { JoiningModule } from './joining/index.js';
import { MailModule } from './mail/index.js';
import { NotificationsModule } from './notifications/index.js';
import { OperationsModule } from './operations/index.js';
import { PlansModule } from './plans/index.js';
import { PropertyModule } from './property/index.js';
import { SocietiesModule } from './societies/index.js';

@Module({
  imports: [DatabaseModule, MailModule, AuditModule, AuthModule, AccessModule, PlansModule, PropertyModule, SocietiesModule, JoiningModule, BillingModule, CommunityModule, NotificationsModule, OperationsModule],
  controllers: [HealthController],
})
export class AppModule {}
