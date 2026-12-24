import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { PlatformSupportController, SocietySupportController } from './support.controller.js';
import { SupportService } from './support.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [SocietySupportController, PlatformSupportController],
  providers: [SupportService],
})
export class SupportModule {}
