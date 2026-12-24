import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { EventDto, EventQuery, PollDto, RsvpDto, VoteDto } from './engage.dto.js';
import { EventsService } from './events.service.js';
import { PollsService } from './polls.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('events and polls')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class EngageController {
  constructor(
    private readonly events: EventsService,
    private readonly polls: PollsService,
  ) {}

  @Get('events') @RequirePermission('society.read')
  listEvents(@Param('societyId') societyId: string, @Query() query: EventQuery, @CurrentUser() user: Principal) { return this.events.list(societyId, query, user); }

  @Post('events') @RequirePermission('events.manage')
  addEvent(@Param('societyId') societyId: string, @Body() body: EventDto, @CurrentUser() user: Principal) { return this.events.create(societyId, body, user.userId); }

  @Post('events/:eventId/cancel') @HttpCode(204) @RequirePermission('events.manage')
  async cancelEvent(@Param('societyId') societyId: string, @Id('eventId') id: string, @CurrentUser() user: Principal) { await this.events.cancel(societyId, id, user.userId); }

  @Get('events/:eventId/attendees') @RequirePermission('events.manage')
  attendees(@Param('societyId') societyId: string, @Id('eventId') id: string) { return this.events.attendees(societyId, id); }

  @Put('events/:eventId/rsvp') @HttpCode(204) @RequirePermission('society.read')
  async rsvp(@Param('societyId') societyId: string, @Id('eventId') id: string, @Body() body: RsvpDto, @CurrentUser() user: Principal) { await this.events.rsvp(societyId, id, body, user); }

  @Delete('events/:eventId/rsvp') @HttpCode(204) @RequirePermission('society.read')
  async unrsvp(@Param('societyId') societyId: string, @Id('eventId') id: string, @CurrentUser() user: Principal) { await this.events.unrsvp(societyId, id, user); }

  @Get('polls') @RequirePermission('society.read')
  async listPolls(@Param('societyId') societyId: string, @Query() query: PageQuery, @CurrentUser() user: Principal) {
    return this.polls.list(societyId, query, user, await this.polls.canManage(societyId, user.userId));
  }

  @Post('polls') @RequirePermission('events.manage')
  addPoll(@Param('societyId') societyId: string, @Body() body: PollDto, @CurrentUser() user: Principal) { return this.polls.create(societyId, body, user.userId); }

  @Post('polls/:pollId/close') @HttpCode(204) @RequirePermission('events.manage')
  async closePoll(@Param('societyId') societyId: string, @Id('pollId') id: string, @CurrentUser() user: Principal) { await this.polls.close(societyId, id, user.userId); }

  @Post('polls/:pollId/vote') @HttpCode(204) @RequirePermission('society.read')
  async vote(@Param('societyId') societyId: string, @Id('pollId') id: string, @Body() body: VoteDto, @CurrentUser() user: Principal) { await this.polls.vote(societyId, id, body, user); }
}
