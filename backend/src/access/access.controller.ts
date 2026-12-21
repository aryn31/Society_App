import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { AcceptInviteDto, InviteDto, MemberQuery } from './access.dto.js';
import { InvitationsService } from './invitations.service.js';
import { MembershipsService } from './memberships.service.js';
import { RequirePermission, SocietyGuard } from './society.guard.js';

@ApiTags('auth')
@Controller('auth/invitations')
export class InvitationAcceptController {
  constructor(private readonly invitations: InvitationsService) {}

  @Public() @Post('accept') @HttpCode(204)
  async accept(@Body() body: AcceptInviteDto, @Ip() ip: string) {
    await this.invitations.accept(body.token, body.password, body.name, ip);
  }
}

@ApiTags('members')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class MembersController {
  constructor(
    private readonly memberships: MembershipsService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('members') @RequirePermission('members.read')
  list(@Param('societyId') societyId: string, @Query() page: MemberQuery) {
    return this.memberships.list(societyId, page, page);
  }

  @Delete('members/:membershipId') @HttpCode(204) @RequirePermission('members.manage')
  async remove(
    @Param('societyId') societyId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @CurrentUser() user: Principal,
  ) {
    await this.memberships.end(societyId, membershipId, user.userId);
  }

  @Get('invitations') @RequirePermission('members.manage')
  pending(@Param('societyId') societyId: string, @Query() page: PageQuery) {
    return this.invitations.listPending(societyId, page);
  }

  @Post('invitations') @RequirePermission('members.manage')
  invite(
    @Param('societyId') societyId: string,
    @Body() body: InviteDto,
    @CurrentUser() user: Principal,
  ) {
    return this.invitations.invite({ ...body, societyId, invitedBy: user.userId });
  }

  @Delete('invitations/:invitationId') @HttpCode(204) @RequirePermission('members.manage')
  async revoke(
    @Param('societyId') societyId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @CurrentUser() user: Principal,
  ) {
    await this.invitations.revoke(societyId, invitationId, user.userId);
  }
}
