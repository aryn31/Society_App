import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MembershipsService, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { BlacklistService } from './blacklist.service.js';
import { BookingsService } from './bookings.service.js';
import { BlacklistDto, BlacklistQuery, BookingDecisionDto, BookingDto, BookingQuery, LiftDto } from './community.dto.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('community')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class CommunityController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly blacklist: BlacklistService,
    private readonly memberships: MembershipsService,
  ) {}

  // --- clubhouse bookings ----------------------------------------------------

  @Get('clubhouse/calendar') @RequirePermission('society.read')
  calendar(@Param('societyId') societyId: string) {
    return this.bookings.calendar(societyId);
  }

  @Get('bookings') @RequirePermission('bookings.manage')
  allBookings(@Param('societyId') societyId: string, @Query() query: BookingQuery) {
    return this.bookings.listAll(societyId, query, query.status);
  }

  @Get('my-bookings') @RequirePermission('society.read')
  myBookings(@Param('societyId') societyId: string, @Query() page: PageQuery, @CurrentUser() user: Principal) {
    return this.bookings.listMine(societyId, user.userId, page);
  }

  @Post('bookings') @RequirePermission('society.read')
  book(@Param('societyId') societyId: string, @Body() body: BookingDto, @CurrentUser() user: Principal) {
    return this.bookings.create(societyId, user.userId, body);
  }

  @Post('bookings/:bookingId/decision') @HttpCode(204) @RequirePermission('bookings.manage')
  async decide(@Param('societyId') societyId: string, @Id('bookingId') id: string, @Body() body: BookingDecisionDto, @CurrentUser() user: Principal) {
    await this.bookings.decide(societyId, id, body.decision, user.userId);
  }

  @Delete('bookings/:bookingId') @HttpCode(204) @RequirePermission('society.read')
  async cancel(@Param('societyId') societyId: string, @Id('bookingId') id: string, @CurrentUser() user: Principal) {
    const roles = await this.memberships.rolesOf(societyId, user.userId);
    const isManager = roles.includes('society_admin') || roles.includes('committee');
    await this.bookings.cancel(societyId, id, user.userId, isManager);
  }

  // --- blacklist -------------------------------------------------------------

  @Get('blacklist') @RequirePermission('blacklist.read')
  blacklisted(@Param('societyId') societyId: string, @Query() query: BlacklistQuery) {
    return this.blacklist.list(societyId, query);
  }

  @Post('blacklist') @RequirePermission('blacklist.manage')
  blacklistAdd(@Param('societyId') societyId: string, @Body() body: BlacklistDto, @CurrentUser() user: Principal) {
    return this.blacklist.add(societyId, body, user.userId);
  }

  @Post('blacklist/:entryId/lift') @HttpCode(204) @RequirePermission('blacklist.manage')
  async lift(@Param('societyId') societyId: string, @Id('entryId') id: string, @Body() body: LiftDto, @CurrentUser() user: Principal) {
    await this.blacklist.lift(societyId, id, body.note, user.userId);
  }
}
