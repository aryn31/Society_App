import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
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
