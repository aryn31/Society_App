import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';

export const DOC_CATEGORIES = ['rules', 'minutes', 'financial', 'forms', 'legal', 'other'] as const;

export class DocumentDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  title: string;

  @ApiProperty({ enum: DOC_CATEGORIES }) @IsIn(DOC_CATEGORIES)
  category: (typeof DOC_CATEGORIES)[number];

  @ApiProperty({ description: 'A link starting with https://' }) @Trim() @IsString() @MaxLength(2000) @Matches(/^https:\/\/[^\s]+$/, { message: 'must be a link starting with https://' })
  url: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ description: 'Only the admin and committee can see it' }) @IsOptional() @IsBoolean()
  committeeOnly?: boolean;
}

export class DocumentQuery extends PageQuery {
  @ApiPropertyOptional({ enum: DOC_CATEGORIES }) @IsOptional() @IsIn(DOC_CATEGORIES)
  category?: (typeof DOC_CATEGORIES)[number];
}

/** Why a report was taken down; the person who posted it is told. */
export class RemoveReasonDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 300)
  reason: string;
}

export class LostFoundDto {
  @ApiProperty({ enum: ['lost', 'found'] }) @IsIn(['lost', 'found'])
  kind: 'lost' | 'found';

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  title: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ description: 'Where it was lost or found' }) @IsOptional() @Trim() @IsString() @MaxLength(160)
  place?: string;

  @ApiProperty({ description: 'YYYY-MM-DD' }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'must be YYYY-MM-DD' })
  date: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(30)
  contactPhone?: string;
}

export class LostFoundQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['lost', 'found'] }) @IsOptional() @IsIn(['lost', 'found'])
  kind?: 'lost' | 'found';

  @ApiPropertyOptional({ enum: ['open', 'resolved'] }) @IsOptional() @IsIn(['open', 'resolved'])
  status?: 'open' | 'resolved';
}

export class ResolveDto {
  @ApiPropertyOptional({ description: 'For example who it was returned to' }) @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}
