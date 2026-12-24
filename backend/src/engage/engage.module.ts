import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { EngageController } from './engage.controller.js';
import { EventsService } from './events.service.js';
import { PollsService } from './polls.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [EngageController],
  providers: [EventsService, PollsService],
})
export class EngageModule {}
