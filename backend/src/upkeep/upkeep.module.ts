import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { AccountsService } from './accounts.service.js';
import { PeopleService } from './people.service.js';
import { UpkeepController } from './upkeep.controller.js';
import { UpkeepService } from './upkeep.service.js';
import { UpkeepSweep } from './upkeep.sweep.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [UpkeepController],
  providers: [UpkeepService, PeopleService, AccountsService, UpkeepSweep],
  exports: [UpkeepSweep],
})
export class UpkeepModule {}
