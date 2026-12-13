import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { InvitationAcceptController, MembersController } from './access.controller.js';
import { InvitationsService } from './invitations.service.js';
import { MembershipsService } from './memberships.service.js';
import { SocietyGuard } from './society.guard.js';

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [InvitationAcceptController, MembersController],
  providers: [InvitationsService, MembershipsService, SocietyGuard],
  exports: [InvitationsService, MembershipsService, SocietyGuard],
})
export class AccessModule {}
