import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';
import type { VisitorKind, VisitorStatus } from '../database/index.js';

export const VISITOR_KINDS: VisitorKind[] = ['guest', 'delivery', 'cab', 'service', 'other'];
export const VISITOR_STATUSES: VisitorStatus[] = ['expected', 'waiting', 'approved', 'denied', 'inside', 'left', 'cancelled'];

class VisitorBase {
  @ApiProperty() @IsUUID()
  flatId: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(30)
  phone?: string;

  @ApiProperty({ enum: VISITOR_KINDS }) @IsIn(VISITOR_KINDS)
  kind: VisitorKind;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20)
  vehicleNumber?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(200)
  purpose?: string;

  @ApiPropertyOptional({ description: 'Tentative time the visitor leaves (ISO 8601)' }) @IsOptional() @IsISO8601()
  expectedOutAt?: string;
}

/** A resident announces a visitor in advance. */
export class ExpectedVisitorDto extends VisitorBase {
  @ApiProperty({ description: 'YYYY-MM-DD' }) @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'must be YYYY-MM-DD' })
  expectedOn: string;
}

/** A guard logs someone standing at the gate. */
export class WalkInDto extends VisitorBase {}

export class DecisionDto {
  @ApiProperty() @IsBoolean()
  approve: boolean;
}

export class CodeDto {
  @ApiProperty() @Trim() @IsString() @Matches(/^\d{6}$/, { message: 'must be the 6 digit code' })
  code: string;
}

export class VisitorQuery extends PageQuery {
  @ApiPropertyOptional({ enum: VISITOR_STATUSES }) @IsOptional() @IsIn(VISITOR_STATUSES)
  status?: VisitorStatus;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;
}
