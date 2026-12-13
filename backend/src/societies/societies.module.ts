import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { PlansModule } from '../plans/index.js';
import { PropertyModule } from '../property/index.js';
import { MeController, PlatformController, SocietyController } from './societies.controller.js';
import { SocietiesService } from './societies.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, PlansModule, PropertyModule],
  controllers: [MeController, PlatformController, SocietyController],
  providers: [SocietiesService],
})
export class SocietiesModule {}
