import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, PlatformGuard, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { CreateSocietyDto } from './societies.dto.js';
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

  @Get('audit-log')
  auditLog(@Query() page: PageQuery) {
    return this.societies.auditForPlatform(page);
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

  @Get('audit-log') @RequirePermission('audit.read')
  auditLog(@Param('societyId') societyId: string, @Query() page: PageQuery) {
    return this.societies.auditForSociety(societyId, page);
  }
}
