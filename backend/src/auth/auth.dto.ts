import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { Email } from '../common/transforms.js';
import { PASSWORD_MAX, PASSWORD_MIN } from './users.service.js';

export class LoginDto {
  @ApiProperty() @Email() @IsEmail() @MaxLength(254)
  email: string;

  @ApiProperty() @IsString() @MaxLength(PASSWORD_MAX)
  password: string;

  @ApiPropertyOptional({ description: 'Six-digit code, required for the platform owner' })
  @IsOptional() @Matches(/^\d{6}$/)
  code?: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() @MaxLength(100)
  refreshToken: string;
}

export class ForgotPasswordDto {
  @ApiProperty() @Email() @IsEmail() @MaxLength(254)
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty() @IsString() @MaxLength(100)
  token: string;

  @ApiProperty({ minLength: PASSWORD_MIN }) @IsString() @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;
}
