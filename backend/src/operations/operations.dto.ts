import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateIf,
} from 'class-validator';
import { ROLES } from '../access/index.js';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';
import type { ComplaintCategory, ComplaintPriority, ComplaintStatus, NoticeAudience, NoticeKind, Role } from '../database/index.js';

export const CATEGORIES: ComplaintCategory[] = ['plumbing', 'electrical', 'lift', 'cleaning', 'security', 'parking', 'noise', 'water', 'other'];
const PRIORITIES: ComplaintPriority[] = ['low', 'medium', 'high'];
const STATUSES: ComplaintStatus[] = ['open', 'in_progress', 'resolved', 'closed'];

export class ComplaintDto {
  @ApiProperty({ enum: CATEGORIES }) @IsIn(CATEGORIES)
  category: ComplaintCategory;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  title: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 2000)
  description: string;

  @ApiPropertyOptional({ description: 'The flat it is about' }) @IsOptional() @IsUUID()
  flatId?: string;
}

export class ComplaintQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsIn(STATUSES)
  status?: ComplaintStatus;

  @ApiPropertyOptional() @IsOptional() @IsIn(PRIORITIES)
  priority?: ComplaintPriority;
}

export class CommentDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 2000)
  text: string;

  @ApiPropertyOptional({ description: 'Only managers and the assignee see internal notes' }) @IsOptional() @IsBoolean()
  internal?: boolean;
}

export class TriageDto {
  @ApiPropertyOptional() @IsOptional() @IsIn(PRIORITIES)
  priority?: ComplaintPriority;

  @ApiPropertyOptional({ nullable: true, description: 'A staff member; null removes the assignment' })
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  assigneeUserId?: string | null;
}

export class StatusDto {
  @ApiProperty() @IsIn(['in_progress', 'resolved'])
  status: 'in_progress' | 'resolved';

  @ApiPropertyOptional({ description: 'Required when resolving: what was done' }) @IsOptional() @Trim() @IsString() @MaxLength(2000)
  note?: string;
}

export class CloseDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5)
  rating?: number;
}

const KINDS: NoticeKind[] = ['notice', 'circular', 'water', 'power'];
const AUDIENCES: NoticeAudience[] = ['all', 'tower', 'role', 'flat'];

export class NoticeDto {
  @ApiProperty({ enum: KINDS }) @IsIn(KINDS)
  kind: NoticeKind;

  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  title: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 5000)
  body: string;

  @ApiProperty({ enum: AUDIENCES }) @IsIn(AUDIENCES)
  audience: NoticeAudience;

  @ApiPropertyOptional({ description: 'Tower ids, role names or flat ids, matching the audience' })
  @ValidateIf((o: NoticeDto) => o.audience !== 'all') @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsString({ each: true })
  targets?: string[];

  @ApiPropertyOptional({ description: 'The notice is deleted automatically after this time (ISO 8601). Leave out to keep it.' })
  @IsOptional() @IsISO8601()
  expiresAt?: string;
}

export const ROLE_VALUES: Role[] = ROLES;
