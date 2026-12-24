import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';

export class EventDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  title: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(160)
  location?: string;

  @ApiProperty({ description: 'ISO date and time' }) @IsISO8601()
  startsAt: string;

  @ApiPropertyOptional() @IsOptional() @IsISO8601()
  endsAt?: string;

  @ApiPropertyOptional({ description: 'Most people who can come, guests included' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  capacity?: number;
}

export class EventQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['upcoming', 'past'] }) @IsOptional() @IsIn(['upcoming', 'past'])
  when?: 'upcoming' | 'past';
}

export class RsvpDto {
  @ApiPropertyOptional({ description: 'Extra people coming with you' }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10)
  guests?: number;
}

export class PollDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 200)
  question: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000)
  description?: string;

  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(2) @ArrayMaxSize(10) @Trim() @IsString({ each: true }) @Length(1, 120, { each: true })
  options: string[];

  @ApiProperty() @IsISO8601()
  closesAt: string;
}

export class VoteDto {
  @ApiProperty() @IsUUID()
  optionId: string;

  @ApiPropertyOptional({ description: 'Needed only if you live in more than one flat' }) @IsOptional() @IsUUID()
  flatId?: string;
}
