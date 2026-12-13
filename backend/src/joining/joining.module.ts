import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { PropertyModule } from '../property/index.js';
import { JoinReviewController, MyRequestsController, RegisterController } from './joining.controller.js';
import { JoiningService } from './joining.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, PropertyModule],
  controllers: [RegisterController, MyRequestsController, JoinReviewController],
  providers: [JoiningService],
})
export class JoiningModule {}
