import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsEmail, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested,
} from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Email, Trim } from '../common/transforms.js';

export class SubscribeDto {
  @ApiProperty() @IsUUID()
  planId: string;

  @ApiPropertyOptional({ description: 'Defaults to today' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true })
  startsOn?: string;
}

export class EmergencyContactDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;

  @ApiProperty() @Trim() @Matches(/^\+?[0-9 ()-]{3,20}$/, { message: 'phone must be a phone number' })
  phone: string;
}

export class UpdateSocietyDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 500)
  address: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  registrationDetails?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20_000)
  rules?: string;

  @ApiPropertyOptional({ type: [EmergencyContactDto], description: 'Old field. Use the emergency contacts section instead.' })
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => EmergencyContactDto)
  emergencyContacts?: EmergencyContactDto[];
}

export class CreateSocietyDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  name: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 500)
  address: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  registrationDetails?: string;

  @ApiProperty() @Email() @IsEmail() @MaxLength(254)
  adminEmail: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  adminName: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  planId?: string;
}

export class GroupDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;
}

export class SetGroupDto {
  @ApiProperty({ nullable: true, description: 'null takes the society out of its group' })
  @IsOptional() @IsUUID()
  groupId: string | null;
}

export class AuditQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'admin: actions by society admins. other: everyone else.' })
  @IsOptional() @IsIn(['admin', 'other'])
  kind?: 'admin' | 'other';

  @ApiPropertyOptional({ description: 'Only this action, such as flat.created' }) @IsOptional() @IsString() @MaxLength(80)
  action?: string;

  @ApiPropertyOptional({ description: 'Only this kind of record, such as flat or booking' }) @IsOptional() @IsString() @MaxLength(80)
  entityType?: string;

  @ApiPropertyOptional({ description: 'Only what this person did' }) @IsOptional() @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ description: 'Platform log only: one society' }) @IsOptional() @IsUUID()
  societyId?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD, inclusive' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD, inclusive' }) @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be YYYY-MM-DD' })
  to?: string;

  @ApiPropertyOptional({ description: 'Words to look for in the details' }) @IsOptional() @Trim() @IsString() @MaxLength(80)
  search?: string;
}

export class GroupManagerDto {
  @ApiProperty() @Email() @IsEmail()
  email: string;
}

/** A society made by the head of a group. It joins that group; plans and billing stay with the platform. */
export class GroupSocietyDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  name: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 500)
  address: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  registrationDetails?: string;

  @ApiProperty() @Email() @IsEmail()
  adminEmail: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  adminName: string;
}

export class GroupAdminDto {
  @ApiProperty() @Email() @IsEmail()
  email: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;
}
