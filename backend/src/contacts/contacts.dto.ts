import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { Trim } from '../common/transforms.js';
import type { ContactCategory } from '../database/index.js';

export const CONTACT_CATEGORIES: ContactCategory[] = ['security', 'ambulance', 'fire', 'police', 'medical', 'maintenance', 'management', 'utilities', 'other'];
const PHONE = /^\+?[0-9][0-9 ()-]{1,18}$/;

export class ContactDto {
  @ApiProperty({ enum: CONTACT_CATEGORIES }) @IsIn(CONTACT_CATEGORIES)
  category: ContactCategory;

  @ApiProperty({ example: 'Main gate security' }) @Trim() @IsString() @Length(1, 80)
  name: string;

  @ApiProperty({ example: '+91 98765 43210' }) @Trim() @Matches(PHONE, { message: 'phone must be a phone number such as 108 or +91 98765 43210' })
  phone: string;

  @ApiPropertyOptional({ example: 'Open 24 hours' }) @IsOptional() @Trim() @IsString() @MaxLength(200)
  note?: string;
}

export class ContactUpdateDto {
  @ApiPropertyOptional({ enum: CONTACT_CATEGORIES }) @IsOptional() @IsIn(CONTACT_CATEGORIES)
  category?: ContactCategory;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @Length(1, 80)
  name?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(PHONE, { message: 'phone must be a phone number such as 108 or +91 98765 43210' })
  phone?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(200)
  note?: string;
}
