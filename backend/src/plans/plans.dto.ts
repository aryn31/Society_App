import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../common/transforms.js';
import type { Period } from '../database/index.js';

const PERIODS: Period[] = ['monthly', 'quarterly', 'yearly'];

export class CreatePlanDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;

  @ApiProperty({ enum: PERIODS }) @IsIn(PERIODS)
  period: Period;

  @ApiProperty({ description: 'Price in paise' }) @IsInt() @Min(0) @Max(2_000_000_000)
  pricePaise: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true })
  features?: string[];
}

export class UpdatePlanDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 80)
  name?: string;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000)
  pricePaise?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true })
  features?: string[];

  @ApiPropertyOptional() @IsOptional() @IsBoolean()
  active?: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class RenewDto {
  @ApiPropertyOptional({ description: 'Defaults to the current plan' }) @IsOptional() @IsUUID()
  planId?: string;

  @ApiPropertyOptional({ description: 'Defaults to when the current period ends, or today' }) @IsOptional() @Matches(DATE)
  startsOn?: string;
}

export class SubscriptionPaymentDto {
  @ApiProperty({ description: 'Paise' }) @IsInt() @Min(1) @Max(2_000_000_000)
  amountPaise: number;

  @ApiPropertyOptional() @IsOptional() @Matches(DATE)
  receivedOn?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80)
  reference?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
