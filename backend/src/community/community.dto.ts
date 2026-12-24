import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';
import type { BlacklistKind, BookingStatus } from '../database/index.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class FacilityDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ example: '06:00' }) @IsOptional() @Matches(TIME, { message: 'openTime must be HH:MM' })
  openTime?: string;

  @ApiPropertyOptional({ example: '22:00' }) @IsOptional() @Matches(TIME, { message: 'closeTime must be HH:MM' })
  closeTime?: string;

  @ApiPropertyOptional({ description: 'Longest single booking, in hours' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(24)
  maxHours?: number;
}

export class FacilityUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean()
  active?: boolean;
}

export class FacilityQuery {
  @ApiPropertyOptional({ description: 'Leave out for the clubhouse' }) @IsOptional() @IsUUID()
  facilityId?: string;
}

export class BookingDto {
  @ApiPropertyOptional({ description: 'Leave out to book the clubhouse' }) @IsOptional() @IsUUID()
  facilityId?: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  title: string;

  @ApiProperty({ example: '2027-01-26' }) @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @ApiProperty({ example: '18:00' }) @Matches(TIME, { message: 'start must be HH:MM' })
  start: string;

  @ApiProperty({ example: '22:00' }) @Matches(TIME, { message: 'end must be HH:MM' })
  end: string;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(5000)
  guests?: number;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  note?: string;
}

export class BookingQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID()
  facilityId?: string;

  @ApiPropertyOptional() @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'cancelled'])
  status?: BookingStatus;
}

export class BookingDecisionDto {
  @ApiProperty() @IsIn(['approved', 'rejected'])
  decision: 'approved' | 'rejected';
}

export const BLACKLIST_KINDS: BlacklistKind[] = ['resident', 'visitor', 'vendor', 'other'];

export class BlacklistDto {
  @ApiProperty() @IsIn(BLACKLIST_KINDS)
  kind: BlacklistKind;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(40)
  flat?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20)
  vehicleNumber?: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 500)
  reason: string;
}

export class LiftDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  note?: string;
}

export class BlacklistQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsIn(['active', 'lifted', 'all'])
  show?: 'active' | 'lifted' | 'all';

  @ApiPropertyOptional() @IsOptional() @IsIn(BLACKLIST_KINDS)
  kind?: BlacklistKind;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;
}
