import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MembershipsService, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { ComplaintsService, type Actor } from './complaints.service.js';
import { DashboardService } from './dashboard.service.js';
import { NoticesService } from './notices.service.js';
import { CloseDto, CommentDto, ComplaintDto, ComplaintQuery, NoticeDto, StatusDto, TriageDto } from './operations.dto.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('operations')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class OperationsController {
  constructor(
    private readonly complaints: ComplaintsService,
    private readonly notices: NoticesService,
    private readonly dashboard: DashboardService,
    private readonly memberships: MembershipsService,
  ) {}

  private async actor(societyId: string, user: Principal): Promise<Actor> {
    const roles = await this.memberships.rolesOf(societyId, user.userId);
    if (roles.length === 0 && await this.memberships.isGroupViewer(societyId, user.userId)) {
      return { userId: user.userId, manager: true, readOnly: true };
    }
    return { userId: user.userId, manager: roles.includes('society_admin') || roles.includes('committee') };
  }

  @Get('dashboard') @RequirePermission('dashboard.read')
  getDashboard(@Param('societyId') societyId: string) {
    return this.dashboard.get(societyId);
  }

  // --- complaints --------------------------------------------------------------

  @Get('complaints') @RequirePermission('complaints.manage')
  allComplaints(@Param('societyId') societyId: string, @Query() query: ComplaintQuery) {
    return this.complaints.listAll(societyId, query);
  }

  @Get('complaints-summary') @RequirePermission('complaints.manage')
  summary(@Param('societyId') societyId: string) {
    return this.complaints.summary(societyId);
  }

  @Get('complaint-assignees') @RequirePermission('complaints.manage')
  assignees(@Param('societyId') societyId: string) {
    return this.complaints.assignees(societyId);
  }

  @Get('my-complaints') @RequirePermission('society.read')
  mine(@Param('societyId') societyId: string, @Query() page: PageQuery, @CurrentUser() user: Principal) {
    return this.complaints.listMine(societyId, user.userId, page);
  }

  @Post('complaints') @RequirePermission('society.read')
  raise(@Param('societyId') societyId: string, @Body() body: ComplaintDto, @CurrentUser() user: Principal) {
    return this.complaints.create(societyId, user.userId, body);
  }

  @Get('complaints/:complaintId') @RequirePermission('society.read')
  async one(@Param('societyId') societyId: string, @Id('complaintId') id: string, @CurrentUser() user: Principal) {
    return this.complaints.detail(societyId, id, await this.actor(societyId, user));
  }

  @Post('complaints/:complaintId/comments') @HttpCode(204) @RequirePermission('society.read')
  async comment(@Param('societyId') societyId: string, @Id('complaintId') id: string, @Body() body: CommentDto, @CurrentUser() user: Principal) {
    await this.complaints.comment(societyId, id, await this.actor(societyId, user), body.text, body.internal ?? false);
  }

  @Put('complaints/:complaintId/triage') @HttpCode(204) @RequirePermission('complaints.manage')
  async triage(@Param('societyId') societyId: string, @Id('complaintId') id: string, @Body() body: TriageDto, @CurrentUser() user: Principal) {
    await this.complaints.triage(societyId, id, await this.actor(societyId, user), body);
  }

  @Post('complaints/:complaintId/status') @HttpCode(204) @RequirePermission('society.read')
  async status(@Param('societyId') societyId: string, @Id('complaintId') id: string, @Body() body: StatusDto, @CurrentUser() user: Principal) {
    await this.complaints.setStatus(societyId, id, await this.actor(societyId, user), body);
  }

  @Post('complaints/:complaintId/close') @HttpCode(204) @RequirePermission('society.read')
  async close(@Param('societyId') societyId: string, @Id('complaintId') id: string, @Body() body: CloseDto, @CurrentUser() user: Principal) {
    await this.complaints.close(societyId, id, user.userId, body.rating);
  }

  @Post('complaints/:complaintId/reopen') @HttpCode(204) @RequirePermission('society.read')
  async reopen(@Param('societyId') societyId: string, @Id('complaintId') id: string, @CurrentUser() user: Principal) {
    await this.complaints.reopen(societyId, id, user.userId);
  }

  // --- notices ----------------------------------------------------------------------

  @Get('notices') @RequirePermission('society.read')
  async listNotices(@Param('societyId') societyId: string, @Query() page: PageQuery, @CurrentUser() user: Principal) {
    const roles = await this.memberships.rolesOf(societyId, user.userId);
    const manager = roles.includes('society_admin') || roles.includes('committee')
      || (roles.length === 0 && await this.memberships.isGroupViewer(societyId, user.userId));
    return this.notices.list(societyId, { userId: user.userId, email: user.email, roles, manager }, page);
  }

  @Post('notices') @RequirePermission('notices.manage')
  publish(@Param('societyId') societyId: string, @Body() body: NoticeDto, @CurrentUser() user: Principal) {
    return this.notices.create(societyId, user.userId, body);
  }

  @Delete('notices/:noticeId') @HttpCode(204) @RequirePermission('notices.manage')
  async removeNotice(@Param('societyId') societyId: string, @Id('noticeId') id: string, @CurrentUser() user: Principal) {
    await this.notices.remove(societyId, id, user.userId);
  }
}
