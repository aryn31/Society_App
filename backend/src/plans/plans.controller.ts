import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, PlatformGuard, type Principal } from '../auth/index.js';
import { CreatePlanDto, RenewDto, SubscriptionPaymentDto, UpdatePlanDto } from './plans.dto.js';
import { PlansService } from './plans.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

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

@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(PlatformGuard)
@Controller('platform')
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get('dashboard')
  dashboard() {
    return this.subscriptions.dashboard();
  }

  @Post('societies/:societyId/renew') @HttpCode(204)
  async renew(@Param('societyId', ParseUUIDPipe) societyId: string, @Body() body: RenewDto, @CurrentUser() user: Principal) {
    await this.subscriptions.renew(societyId, body, user.userId);
  }

  @Post('societies/:societyId/subscription-payments')
  pay(@Param('societyId', ParseUUIDPipe) societyId: string, @Body() body: SubscriptionPaymentDto, @CurrentUser() user: Principal) {
    return this.subscriptions.recordPayment(societyId, body, user.userId);
  }
}
