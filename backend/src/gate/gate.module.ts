import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { GateController } from './gate.controller.js';
import { ParkingService } from './parking.service.js';
import { GateService } from './gate.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [GateController],
  providers: [GateService, ParkingService],
})
export class GateModule {}
