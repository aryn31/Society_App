import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength, IsOptional, IsUUID, Matches } from 'class-validator';
import { Trim } from '../common/transforms.js';

export class VisitorSlotDto {
  @Trim() @Matches(/^[A-Za-z0-9][A-Za-z0-9 /-]{0,19}$/, { message: 'number must be a slot number such as V-1' })
  number: string;
}

export class SlotVehicleDto {
  @ApiPropertyOptional({ description: 'Leave out to empty the slot' }) @IsOptional() @IsUUID()
  vehicleId?: string;
}

export class VisitorSlotAssignDto {
  @ApiPropertyOptional({ description: 'Leave out to free the visitor' }) @IsOptional() @IsUUID()
  slotId?: string;
}

export class VehicleCheckQuery {
  @Trim() @IsString() @MaxLength(20)
  number: string;
}
