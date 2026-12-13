import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsString, Length, Matches, MaxLength } from 'class-validator';
import { PASSWORD_MAX, PASSWORD_MIN } from '../auth/index.js';
import { Email, Trim } from '../common/transforms.js';
import type { Relation } from '../database/index.js';

const RELATIONS: Relation[] = ['owner', 'tenant', 'family'];

export class CodeRequestDto {
  @ApiProperty() @Email() @IsEmail() @MaxLength(254)
  email: string;
}

export class RegisterDto extends CodeRequestDto {
  @ApiProperty({ description: 'Six-digit code sent to the email' }) @Matches(/^\d{6}$/)
  code: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty({ minLength: PASSWORD_MIN }) @IsString() @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;

  @ApiProperty({ description: 'Given out by the society committee' }) @Trim() @IsString() @Length(4, 20)
  joinCode: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 60)
  tower: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 20)
  flat: string;

  @ApiProperty({ enum: RELATIONS }) @IsIn(RELATIONS)
  relation: Relation;
}
