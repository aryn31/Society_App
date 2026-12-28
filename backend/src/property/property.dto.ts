import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min,
} from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Email, Trim } from '../common/transforms.js';
import type { Relation, VehicleKind } from '../database/index.js';

export const RELATIONS: Relation[] = ['owner', 'tenant', 'family'];
const KINDS: VehicleKind[] = ['car', 'two_wheeler', 'other'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const PHONE = /^\+?[0-9 ()-]{6,20}$/;

export class TowerDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 60)
  name: string;
}

export class FlatDetailsDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 20)
  number: string;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(-5) @Max(200)
  floor?: number;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(30)
  type?: string;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000)
  areaSqft?: number;
}

export class CreateFlatDto extends FlatDetailsDto {
  @ApiProperty() @IsUUID()
  towerId: string;
}

export class FlatQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsUUID()
  towerId?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;

  /** Who lives there now: the owner, a tenant (rented), or nobody. */
  @ApiPropertyOptional() @IsOptional() @IsIn(['owner', 'rented', 'vacant'])
  living?: 'owner' | 'rented' | 'vacant';
}

export class LookupQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;
}

export class HelperDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty({ description: 'What they do: maid, cook, driver, nanny…' }) @Trim() @IsString() @Length(1, 60)
  jobTitle: string;

  @ApiPropertyOptional()
  @IsOptional() @Trim() @Matches(PHONE, { message: 'phone must be a phone number' })
  phone?: string;

  @ApiPropertyOptional({ description: 'For example "Mon-Sat"' }) @IsOptional() @Trim() @IsString() @MaxLength(60)
  workDays?: string;

  @ApiPropertyOptional({ description: 'HH:MM' }) @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'must be HH:MM' })
  workStart?: string;

  @ApiPropertyOptional({ description: 'HH:MM' }) @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'must be HH:MM' })
  workEnd?: string;
}

export class FamilyMemberDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional() @Email() @IsEmail() @MaxLength(254)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional() @Trim() @Matches(PHONE, { message: 'phone must be a phone number' })
  phone?: string;
}

export class ResidentDto extends FamilyMemberDto {
  @ApiProperty({ enum: RELATIONS }) @IsIn(RELATIONS)
  relation: Relation;

  @ApiPropertyOptional({ description: 'False for an owner who rents the flat out' })
  @IsOptional() @IsBoolean()
  livesHere?: boolean;

  @ApiPropertyOptional() @IsOptional() @Matches(DATE) @IsISO8601({ strict: true })
  movedIn?: string;
}

export class MoveOutDto {
  @ApiPropertyOptional({ description: 'Defaults to today; cannot be in the future' })
  @IsOptional() @Matches(DATE) @IsISO8601({ strict: true })
  date?: string;
}

export class ParkingSlotDto {
  @ApiProperty({ example: 'P-14' })
  @Trim() @Matches(/^[A-Za-z0-9][A-Za-z0-9 /-]{0,19}$/, { message: 'number must be a parking slot number such as P-14' })
  number: string;
}

export class VehicleDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value))
  @Matches(/^[A-Z0-9]{3,15}$/, { message: 'number must be a vehicle registration number' })
  number: string;

  @ApiProperty({ enum: KINDS }) @IsIn(KINDS)
  kind: VehicleKind;
}
