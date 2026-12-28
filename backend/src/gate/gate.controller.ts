import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { CodeDto, DecisionDto, ExpectedVisitorDto, VisitorQuery, WalkInDto } from './gate.dto.js';
import { ParkingService } from './parking.service.js';
import { SlotVehicleDto, VehicleCheckQuery, VisitorSlotAssignDto, VisitorSlotDto } from './parking.dto.js';
import { GateService } from './gate.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('gate')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class GateController {
  constructor(private readonly gate: GateService, private readonly parking: ParkingService) {}

  @Get('visitors') @RequirePermission('gate.read')
  visitors(@Param('societyId') societyId: string, @Query() query: VisitorQuery) { return this.gate.list(societyId, query); }

  @Get('gate/desk') @RequirePermission('gate.work')
  desk(@Param('societyId') societyId: string) { return this.gate.desk(societyId); }

  @Get('gate/flats') @RequirePermission('gate.work')
  flats(@Param('societyId') societyId: string) { return this.gate.flats(societyId); }

  @Get('gate/helpers') @RequirePermission('gate.work')
  helpers(@Param('societyId') societyId: string) { return this.gate.helpers(societyId); }

  @Post('visitors') @RequirePermission('gate.work')
  walkIn(@Param('societyId') societyId: string, @Body() body: WalkInDto, @CurrentUser() user: Principal) {
    return this.gate.walkIn(societyId, body, user.userId);
  }

  @Post('visitors/check-in') @RequirePermission('gate.work')
  checkIn(@Param('societyId') societyId: string, @Body() body: CodeDto, @CurrentUser() user: Principal) {
    return this.gate.checkIn(societyId, body.code, user.userId);
  }

  @Post('visitors/:visitorId/enter') @HttpCode(204) @RequirePermission('gate.work')
  async enter(@Param('societyId') societyId: string, @Id('visitorId') id: string, @CurrentUser() user: Principal) {
    await this.gate.enter(societyId, id, user.userId);
  }

  @Post('visitors/:visitorId/exit') @HttpCode(204) @RequirePermission('gate.work')
  async exit(@Param('societyId') societyId: string, @Id('visitorId') id: string, @CurrentUser() user: Principal) {
    await this.gate.exit(societyId, id, user.userId);
  }

  // Residents: only the visitors of their own flats.
  @Get('my-visitors') @RequirePermission('society.read')
  mine(@Param('societyId') societyId: string, @Query() query: VisitorQuery, @CurrentUser() user: Principal) {
    return this.gate.mine(societyId, user, query);
  }

  @Post('my-visitors') @RequirePermission('society.read')
  expect(@Param('societyId') societyId: string, @Body() body: ExpectedVisitorDto, @CurrentUser() user: Principal) {
    return this.gate.expect(societyId, body, user);
  }

  @Post('my-visitors/:visitorId/decision') @HttpCode(204) @RequirePermission('society.read')
  async decide(@Param('societyId') societyId: string, @Id('visitorId') id: string, @Body() body: DecisionDto, @CurrentUser() user: Principal) {
    await this.gate.decide(societyId, id, body.approve, user);
  }

  @Post('my-visitors/:visitorId/cancel') @HttpCode(204) @RequirePermission('society.read')
  async cancel(@Param('societyId') societyId: string, @Id('visitorId') id: string, @CurrentUser() user: Principal) {
    await this.gate.cancel(societyId, id, user);
  }

  // --- parking -------------------------------------------------------------------

  @Get('parking') @RequirePermission('parking.read')
  parkingOverview(@Param('societyId') societyId: string) { return this.parking.overview(societyId); }

  @Post('parking/:slotId/vehicle') @HttpCode(204) @RequirePermission('parking.manage')
  async slotVehicle(@Param('societyId') societyId: string, @Id('slotId') id: string, @Body() body: SlotVehicleDto, @CurrentUser() user: Principal) {
    await this.parking.assignVehicle(societyId, id, body.vehicleId, user.userId);
  }

  @Get('gate/vehicle') @RequirePermission('gate.work')
  checkVehicle(@Param('societyId') societyId: string, @Query() query: VehicleCheckQuery) { return this.parking.checkVehicle(societyId, query.number); }

  @Post('my-parking/:slotId/vehicle') @HttpCode(204) @RequirePermission('society.read')
  async mySlotVehicle(@Param('societyId') societyId: string, @Id('slotId') id: string, @Body() body: SlotVehicleDto, @CurrentUser() user: Principal) {
    await this.parking.assignVehicle(societyId, id, body.vehicleId, user.userId, user);
  }

  @Post('visitor-slots') @RequirePermission('parking.manage')
  addVisitorSlot(@Param('societyId') societyId: string, @Body() body: VisitorSlotDto, @CurrentUser() user: Principal) {
    return this.parking.addVisitorSlot(societyId, body.number, user.userId);
  }

  @Delete('visitor-slots/:slotId') @HttpCode(204) @RequirePermission('parking.manage')
  async removeVisitorSlot(@Param('societyId') societyId: string, @Id('slotId') id: string, @CurrentUser() user: Principal) {
    await this.parking.removeVisitorSlot(societyId, id, user.userId);
  }

  @Post('visitors/:visitorId/slot') @HttpCode(204) @RequirePermission('gate.work')
  async visitorSlot(@Param('societyId') societyId: string, @Id('visitorId') id: string, @Body() body: VisitorSlotAssignDto, @CurrentUser() user: Principal) {
    await this.parking.assignVisitor(societyId, id, body.slotId, user.userId);
  }
}
