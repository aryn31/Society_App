import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, PlatformGuard, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { GroupHeadService } from './group-head.service.js';
import { AuditQuery, CreateSocietyDto, GroupAdminDto, GroupDto, GroupSocietyDto, GroupManagerDto, SetGroupDto, SubscribeDto, UpdateSocietyDto } from './societies.dto.js';
import { SocietiesService } from './societies.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly societies: SocietiesService) {}

  @Get()
  me(@CurrentUser() user: Principal) {
    return this.societies.me(user);
  }

  @Get('groups/:groupId')
  group(@Param('groupId', ParseUUIDPipe) groupId: string, @CurrentUser() user: Principal) {
    return this.societies.groupOverview(groupId, user);
  }
}

/** What the head of a group does for the group. Each call is checked against the group the caller manages. */
@ApiTags('me')
@ApiBearerAuth()
@Controller('me/groups/:groupId')
export class GroupHeadController {
  constructor(private readonly head: GroupHeadService) {}

  @Post('societies')
  addSociety(@Param('groupId', ParseUUIDPipe) groupId: string, @Body() body: GroupSocietyDto, @CurrentUser() user: Principal) {
    return this.head.createSociety(groupId, body, user);
  }

  @Get('admins')
  admins(@Param('groupId', ParseUUIDPipe) groupId: string, @CurrentUser() user: Principal) {
    return this.head.admins(groupId, user);
  }

  @Post('societies/:societyId/admins')
  inviteAdmin(@Param('groupId', ParseUUIDPipe) groupId: string, @Param('societyId', ParseUUIDPipe) societyId: string, @Body() body: GroupAdminDto, @CurrentUser() user: Principal) {
    return this.head.inviteAdmin(groupId, societyId, body, user);
  }

  @Delete('societies/:societyId/admins/:membershipId') @HttpCode(204)
  async removeAdmin(@Param('groupId', ParseUUIDPipe) groupId: string, @Param('societyId', ParseUUIDPipe) societyId: string, @Param('membershipId', ParseUUIDPipe) membershipId: string, @CurrentUser() user: Principal) {
    await this.head.removeAdmin(groupId, societyId, membershipId, user);
  }

  @Get('audit-log')
  activity(@Param('groupId', ParseUUIDPipe) groupId: string, @Query() query: AuditQuery, @CurrentUser() user: Principal) {
    return this.head.activity(groupId, query, query, user);
  }

  @Get('audit-log/filters')
  activityFilters(@Param('groupId', ParseUUIDPipe) groupId: string, @CurrentUser() user: Principal) {
    return this.head.activityFilters(groupId, user);
  }
}

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(PlatformGuard)
@Controller('platform')
export class PlatformController {
  constructor(private readonly societies: SocietiesService) {}

  @Post('societies')
  create(@Body() body: CreateSocietyDto, @CurrentUser() user: Principal) {
    return this.societies.create(body, user.userId);
  }

  @Get('societies')
  list(@Query() page: PageQuery) {
    return this.societies.listAll(page);
  }

  @Get('societies/:societyId')
  detail(@Param('societyId', ParseUUIDPipe) societyId: string) {
    return this.societies.platformDetail(societyId);
  }

  @Post('societies/:societyId/subscription') @HttpCode(204)
  async subscribe(@Param('societyId', ParseUUIDPipe) societyId: string, @Body() body: SubscribeDto, @CurrentUser() user: Principal) {
    await this.societies.subscribe(societyId, body, user.userId);
  }

  @Post('societies/:societyId/activate') @HttpCode(204)
  async activate(@Param('societyId', ParseUUIDPipe) societyId: string, @CurrentUser() user: Principal) {
    await this.societies.activate(societyId, user.userId);
  }

  @Get('audit-log')
  auditLog(@Query() query: AuditQuery) {
    return this.societies.auditForPlatform(query, query);
  }

  @Get('audit-log/filters')
  auditFilters() {
    return this.societies.auditFilters({ platform: true });
  }

  @Get('groups')
  groups() {
    return this.societies.listGroups();
  }

  @Post('groups')
  createGroup(@Body() body: GroupDto, @CurrentUser() user: Principal) {
    return this.societies.createGroup(body.name, user.userId);
  }

  @Delete('groups/:groupId') @HttpCode(204)
  async deleteGroup(@Param('groupId', ParseUUIDPipe) groupId: string, @CurrentUser() user: Principal) {
    await this.societies.deleteGroup(groupId, user.userId);
  }

  @Post('groups/:groupId/managers') @HttpCode(204)
  async addManager(@Param('groupId', ParseUUIDPipe) groupId: string, @Body() body: GroupManagerDto, @CurrentUser() user: Principal) {
    await this.societies.addGroupManager(groupId, body.email, user.userId);
  }

  @Delete('groups/:groupId/managers/:userId') @HttpCode(204)
  async removeManager(@Param('groupId', ParseUUIDPipe) groupId: string, @Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: Principal) {
    await this.societies.removeGroupManager(groupId, userId, user.userId);
  }

  @Put('societies/:societyId/group') @HttpCode(204)
  async setGroup(@Param('societyId', ParseUUIDPipe) societyId: string, @Body() body: SetGroupDto, @CurrentUser() user: Principal) {
    await this.societies.setGroup(societyId, body.groupId ?? null, user.userId);
  }
}

@ApiTags('societies')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class SocietyController {
  constructor(private readonly societies: SocietiesService) {}

  @Get() @RequirePermission('society.read')
  get(@Param('societyId') societyId: string) {
    return this.societies.get(societyId);
  }

  @Put() @HttpCode(204) @RequirePermission('society.manage')
  async update(@Param('societyId') societyId: string, @Body() body: UpdateSocietyDto, @CurrentUser() user: Principal) {
    await this.societies.update(societyId, body, user.userId);
  }

  @Get('join-code') @RequirePermission('join.review')
  joinCode(@Param('societyId') societyId: string) {
    return this.societies.joinCode(societyId);
  }

  @Post('join-code') @RequirePermission('society.manage')
  renewJoinCode(@Param('societyId') societyId: string, @CurrentUser() user: Principal) {
    return this.societies.renewJoinCode(societyId, user.userId);
  }

  @Get('audit-log') @RequirePermission('audit.read')
  auditLog(@Param('societyId') societyId: string, @Query() query: AuditQuery) {
    return this.societies.auditForSociety(societyId, query, query.kind, query);
  }

  @Get('audit-log/filters') @RequirePermission('audit.read')
  auditFilters(@Param('societyId') societyId: string, @Query() query: AuditQuery) {
    return this.societies.auditFilters({ societyId }, query.kind);
  }
}
