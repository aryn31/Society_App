import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { ImportService } from './import.service.js';
import { PropertyController } from './property.controller.js';
import { PropertyService } from './property.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule],
  controllers: [PropertyController],
  providers: [PropertyService, ImportService],
  exports: [PropertyService, ImportService],
})
export class PropertyModule {}
