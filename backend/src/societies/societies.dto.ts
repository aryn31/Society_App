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

  @ApiProperty({ type: [EmergencyContactDto] })
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => EmergencyContactDto)
  emergencyContacts: EmergencyContactDto[];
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
}

export class GroupManagerDto {
  @ApiProperty() @Email() @IsEmail()
  email: string;
}
