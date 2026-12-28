import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { ImportService } from './import.service.js';
import { CreateFlatDto, FamilyMemberDto, FlatDetailsDto, FlatQuery, HelperDto, LookupQuery, MoveOutDto, ParkingSlotDto, ResidentDto, TowerDto, VehicleDto } from './property.dto.js';
import { PropertyService } from './property.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('property')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class PropertyController {
  constructor(
    private readonly property: PropertyService,
    private readonly imports: ImportService,
  ) {}

  @Get('property-summary') @RequirePermission('property.read')
  summary(@Param('societyId') societyId: string) {
    return this.property.summary(societyId);
  }

  @Get('towers') @RequirePermission('property.read')
  towers(@Param('societyId') societyId: string) {
    return this.property.listTowers(societyId);
  }

  @Post('towers') @RequirePermission('property.manage')
  addTower(@Param('societyId') societyId: string, @Body() body: TowerDto, @CurrentUser() user: Principal) {
    return this.property.createTower(societyId, body.name, user.userId);
  }

  @Delete('towers/:towerId') @HttpCode(204) @RequirePermission('property.manage')
  async removeTower(@Param('societyId') societyId: string, @Id('towerId') towerId: string, @CurrentUser() user: Principal) {
    await this.property.deleteTower(societyId, towerId, user.userId);
  }

  @Get('lookup') @RequirePermission('lookup.read')
  lookup(@Param('societyId') societyId: string, @Query() query: LookupQuery) {
    return this.property.lookup(societyId, query);
  }

  @Get('vehicles') @RequirePermission('lookup.read')
  vehicles(@Param('societyId') societyId: string, @Query() query: LookupQuery) {
    return this.property.listVehicles(societyId, query);
  }

  @Get('flats') @RequirePermission('property.read')
  flats(@Param('societyId') societyId: string, @Query() query: FlatQuery) {
    return this.property.listFlats(societyId, query);
  }

  @Post('flats') @RequirePermission('property.manage')
  addFlat(@Param('societyId') societyId: string, @Body() body: CreateFlatDto, @CurrentUser() user: Principal) {
    return this.property.createFlat(societyId, body, user.userId);
  }

  @Get('flats/:flatId') @RequirePermission('property.read')
  flat(@Param('societyId') societyId: string, @Id('flatId') flatId: string) {
    return this.property.getFlat(societyId, flatId);
  }

  @Put('flats/:flatId') @HttpCode(204) @RequirePermission('property.manage')
  async editFlat(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: FlatDetailsDto, @CurrentUser() user: Principal) {
    await this.property.updateFlat(societyId, flatId, body, user.userId);
  }

  @Delete('flats/:flatId') @HttpCode(204) @RequirePermission('property.manage')
  async removeFlat(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @CurrentUser() user: Principal) {
    await this.property.deleteFlat(societyId, flatId, user.userId);
  }

  @Post('property-import') @RequirePermission('property.manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_000_000, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  import(@Param('societyId') societyId: string, @UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() user: Principal) {
    if (!file) throw new BadRequestException('Choose a file to upload');
    return this.imports.run(societyId, file.buffer, user.userId);
  }

  @Post('flats/:flatId/residents') @RequirePermission('property.manage')
  addResident(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: ResidentDto, @CurrentUser() user: Principal) {
    return this.property.addResident(societyId, flatId, body, user.userId);
  }

  @Post('residents/:occupancyId/move-out') @HttpCode(204) @RequirePermission('property.manage')
  async moveOut(@Param('societyId') societyId: string, @Id('occupancyId') id: string, @Body() body: MoveOutDto, @CurrentUser() user: Principal) {
    await this.property.moveOut(societyId, id, body.date, user.userId);
  }

  @Post('residents/:occupancyId/invite') @RequirePermission('property.manage')
  invite(@Param('societyId') societyId: string, @Id('occupancyId') id: string, @CurrentUser() user: Principal) {
    return this.property.invite(societyId, id, user.userId);
  }

  @Post('flats/:flatId/vehicles') @RequirePermission('property.manage')
  addVehicle(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: VehicleDto, @CurrentUser() user: Principal) {
    return this.property.addVehicle(societyId, flatId, body, user.userId);
  }

  @Delete('flats/:flatId/vehicles/:vehicleId') @HttpCode(204) @RequirePermission('property.manage')
  async removeVehicle(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('vehicleId') vehicleId: string, @CurrentUser() user: Principal) {
    await this.property.removeVehicle(societyId, flatId, vehicleId, user.userId);
  }

  @Post('flats/:flatId/parking-slots') @RequirePermission('property.manage')
  addParkingSlot(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: ParkingSlotDto, @CurrentUser() user: Principal) {
    return this.property.addParkingSlot(societyId, flatId, body, user.userId);
  }

  @Delete('flats/:flatId/parking-slots/:slotId') @HttpCode(204) @RequirePermission('property.manage')
  async removeParkingSlot(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('slotId') slotId: string, @CurrentUser() user: Principal) {
    await this.property.removeParkingSlot(societyId, flatId, slotId, user.userId);
  }

  // --- the signed-in resident's own flats ------------------------------------

  @Get('my-flats') @RequirePermission('society.read')
  mine(@Param('societyId') societyId: string, @CurrentUser() user: Principal) {
    return this.property.myFlats(societyId, user);
  }

  @Post('my-flats/:flatId/family') @RequirePermission('society.read')
  addFamily(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: FamilyMemberDto, @CurrentUser() user: Principal) {
    return this.property.addFamily(societyId, flatId, body, user);
  }

  @Delete('my-flats/:flatId/family/:occupancyId') @HttpCode(204) @RequirePermission('society.read')
  async removeFamily(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('occupancyId') id: string, @CurrentUser() user: Principal) {
    await this.property.removeFamily(societyId, flatId, id, user);
  }

  @Post('my-flats/:flatId/helpers') @RequirePermission('society.read')
  addHelper(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: HelperDto, @CurrentUser() user: Principal) {
    return this.property.addHelper(societyId, flatId, body, user);
  }

  @Delete('my-flats/:flatId/helpers/:helperId') @HttpCode(204) @RequirePermission('society.read')
  async removeHelper(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('helperId') helperId: string, @CurrentUser() user: Principal) {
    await this.property.removeHelper(societyId, flatId, helperId, user);
  }

  @Post('my-flats/:flatId/vehicles') @RequirePermission('society.read')
  addOwnVehicle(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: VehicleDto, @CurrentUser() user: Principal) {
    return this.property.addOwnVehicle(societyId, flatId, body, user);
  }

  @Delete('my-flats/:flatId/vehicles/:vehicleId') @HttpCode(204) @RequirePermission('society.read')
  async removeOwnVehicle(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('vehicleId') vehicleId: string, @CurrentUser() user: Principal) {
    await this.property.removeOwnVehicle(societyId, flatId, vehicleId, user);
  }
}
