import { Module } from '@nestjs/common';
import { AccessModule } from './access/index.js';
import { AuditModule } from './audit/index.js';
import { AuthModule } from './auth/index.js';
import { DatabaseModule } from './database/index.js';
import { HealthController } from './health.controller.js';
import { MailModule } from './mail/index.js';
import { SocietiesModule } from './societies/index.js';

@Module({
  imports: [DatabaseModule, MailModule, AuditModule, AuthModule, AccessModule, SocietiesModule],
  controllers: [HealthController],
})
export class AppModule {}
