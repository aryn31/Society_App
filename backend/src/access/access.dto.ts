import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { PASSWORD_MAX, PASSWORD_MIN } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { Email, Trim } from '../common/transforms.js';
import type { Role } from '../database/index.js';
import { ROLES } from './permissions.js';

export class InviteDto {
  @ApiProperty() @Email() @IsEmail() @MaxLength(254)
  email: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty({ enum: ROLES }) @IsIn(ROLES)
  role: Role;
}

export class AcceptInviteDto {
  @ApiProperty() @IsString() @MaxLength(100)
  token: string;

  @ApiProperty({ minLength: PASSWORD_MIN }) @IsString() @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 120)
  name?: string;
}

export class MemberQuery extends PageQuery {
  @ApiPropertyOptional() @IsOptional() @IsIn(ROLES)
  role?: Role;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;
}
