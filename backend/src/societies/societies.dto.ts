import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { Email, Trim } from '../common/transforms.js';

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
}
