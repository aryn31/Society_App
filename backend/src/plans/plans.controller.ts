import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, PlatformGuard, type Principal } from '../auth/index.js';
import { CreatePlanDto, UpdatePlanDto } from './plans.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(PlatformGuard)
@Controller('platform/plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  list() {
    return this.plans.list();
  }

  @Post()
  create(@Body() body: CreatePlanDto, @CurrentUser() user: Principal) {
    return this.plans.create(body, user.userId);
  }

  @Patch(':planId')
  update(@Param('planId', ParseUUIDPipe) planId: string, @Body() body: UpdatePlanDto, @CurrentUser() user: Principal) {
    return this.plans.update(planId, body, user.userId);
  }
}
