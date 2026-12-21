import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { AllowWhenRestricted, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { NotificationsService } from './notifications.service.js';

class DeviceDto {
  @ApiProperty() @IsString() @Length(8, 4096)
  token: string;

  @ApiProperty() @IsIn(['android', 'ios', 'web'])
  platform: 'android' | 'ios' | 'web';
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get() @RequirePermission('society.read')
  list(@Param('societyId') societyId: string, @Query() page: PageQuery, @CurrentUser() user: Principal) {
    return this.notifications.inbox(societyId, user.userId, page);
  }

  @Get('unread-count') @RequirePermission('society.read')
  unread(@Param('societyId') societyId: string, @CurrentUser() user: Principal) {
    return this.notifications.unreadCount(societyId, user.userId);
  }

  @Post('read-all') @HttpCode(204) @RequirePermission('society.read') @AllowWhenRestricted()
  async readAll(@Param('societyId') societyId: string, @CurrentUser() user: Principal) {
    await this.notifications.markAllRead(societyId, user.userId);
  }

  @Post(':id/read') @HttpCode(204) @RequirePermission('society.read') @AllowWhenRestricted()
  async read(@Param('societyId') societyId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Principal) {
    await this.notifications.markRead(societyId, user.userId, id);
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('me/devices')
export class DevicesController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post() @HttpCode(204)
  async register(@Body() body: DeviceDto, @CurrentUser() user: Principal) {
    await this.notifications.registerDevice(user.userId, body.token, body.platform);
  }

  @Delete() @HttpCode(204)
  async remove(@Body() body: DeviceDto, @CurrentUser() user: Principal) {
    await this.notifications.removeDevice(user.userId, body.token);
  }
}
