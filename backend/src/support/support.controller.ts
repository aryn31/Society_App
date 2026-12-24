import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowWhenRestricted, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, PlatformGuard, type Principal } from '../auth/index.js';
import { ReplyDto, TicketDto, TicketQuery } from './support.dto.js';
import { SupportService } from './support.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

/** A society admin talking to the platform. Works even when the subscription has lapsed, so they can ask for help renewing. */
@ApiTags('support')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId/support')
export class SocietySupportController {
  constructor(private readonly support: SupportService) {}

  @Get() @RequirePermission('support.raise')
  list(@Param('societyId') societyId: string, @Query() query: TicketQuery) { return this.support.list({ societyId }, query); }

  @Post() @RequirePermission('support.raise') @AllowWhenRestricted()
  raise(@Param('societyId') societyId: string, @Body() body: TicketDto, @CurrentUser() user: Principal) { return this.support.raise(societyId, body.subject, body.body, user.userId); }

  @Get(':ticketId') @RequirePermission('support.raise')
  get(@Param('societyId') societyId: string, @Id('ticketId') id: string) { return this.support.get({ societyId }, id); }

  @Post(':ticketId/reply') @HttpCode(204) @RequirePermission('support.raise') @AllowWhenRestricted()
  async reply(@Param('societyId') societyId: string, @Id('ticketId') id: string, @Body() body: ReplyDto, @CurrentUser() user: Principal) {
    await this.support.reply({ societyId }, id, body.body, user.userId);
  }

  @Post(':ticketId/close') @HttpCode(204) @RequirePermission('support.raise') @AllowWhenRestricted()
  async close(@Param('societyId') societyId: string, @Id('ticketId') id: string, @CurrentUser() user: Principal) { await this.support.close({ societyId }, id, user.userId); }
}

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(PlatformGuard)
@Controller('platform/support')
export class PlatformSupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  list(@Query() query: TicketQuery) { return this.support.list({ platform: true }, query); }

  @Get(':ticketId')
  get(@Id('ticketId') id: string) { return this.support.get({ platform: true }, id); }

  @Post(':ticketId/reply') @HttpCode(204)
  async reply(@Id('ticketId') id: string, @Body() body: ReplyDto, @CurrentUser() user: Principal) { await this.support.reply({ platform: true }, id, body.body, user.userId); }

  @Post(':ticketId/close') @HttpCode(204)
  async close(@Id('ticketId') id: string, @CurrentUser() user: Principal) { await this.support.close({ platform: true }, id, user.userId); }
}
