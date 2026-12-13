import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, Public, type Principal } from '../auth/index.js';
import { CodeRequestDto, RegisterDto } from './joining.dto.js';
import { JoiningService } from './joining.service.js';

@ApiTags('auth')
@Controller('auth/register')
export class RegisterController {
  constructor(private readonly joining: JoiningService) {}

  @Public() @Post('code') @HttpCode(202)
  async code(@Body() body: CodeRequestDto, @Ip() ip: string) {
    await this.joining.sendCode(body.email, ip);
  }

  @Public() @Post() @HttpCode(201)
  async register(@Body() body: RegisterDto, @Ip() ip: string) {
    await this.joining.register(body, ip);
  }
}

@ApiTags('me')
@ApiBearerAuth()
@Controller('me/join-requests')
export class MyRequestsController {
  constructor(private readonly joining: JoiningService) {}

  @Get()
  mine(@CurrentUser() user: Principal) {
    return this.joining.mine(user.userId);
  }
}

@ApiTags('members')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId/join-requests')
export class JoinReviewController {
  constructor(private readonly joining: JoiningService) {}

  @Get() @RequirePermission('join.review')
  list(@Param('societyId') societyId: string) {
    return this.joining.pending(societyId);
  }

  @Post(':requestId/approve') @HttpCode(204) @RequirePermission('join.review')
  async approve(@Param('societyId') societyId: string, @Param('requestId', ParseUUIDPipe) id: string, @CurrentUser() user: Principal) {
    await this.joining.decide(societyId, id, true, user.userId);
  }

  @Post(':requestId/reject') @HttpCode(204) @RequirePermission('join.review')
  async reject(@Param('societyId') societyId: string, @Param('requestId', ParseUUIDPipe) id: string, @CurrentUser() user: Principal) {
    await this.joining.decide(societyId, id, false, user.userId);
  }
}
