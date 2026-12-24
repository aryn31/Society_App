import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { BlacklistService } from './blacklist.service.js';
import { FacilitiesService } from './facilities.service.js';
import { BookingsService } from './bookings.service.js';
import { CommunityController } from './community.controller.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [CommunityController],
  providers: [BookingsService, FacilitiesService, BlacklistService],
})
export class CommunityModule {}
