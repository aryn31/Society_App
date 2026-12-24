import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';
import type { AssetCategory, AttendanceStatus, ExpenseCategory, JobStatus } from '../database/index.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const dateMsg = { message: 'must be YYYY-MM-DD' };
const monthMsg = { message: 'must be YYYY-MM' };

export const ASSET_CATEGORIES: AssetCategory[] = ['lift', 'generator', 'water_pump', 'electrical', 'plumbing', 'cctv', 'fire_safety', 'cleaning', 'garden', 'clubhouse', 'hostel', 'common_area', 'other'];
export const EXPENSE_CATEGORIES: ExpenseCategory[] = ['salaries', 'repairs', 'utilities', 'security', 'cleaning', 'garden', 'insurance', 'events', 'admin', 'other'];
export const JOB_STATUSES: JobStatus[] = ['pending', 'in_progress', 'completed'];

// --- assets and jobs -------------------------------------------------------------

export class AssetDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty({ enum: ASSET_CATEGORIES }) @IsIn(ASSET_CATEGORIES)
  category: AssetCategory;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120)
  location?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ description: 'Repeat the service this many days after each completed job' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650)
  repeatDays?: number;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  staffId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  vendorId?: string;
}

export class AssetUpdateDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean()
  active?: boolean;
}

export class JobDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  title: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000)
  description?: string;

  @ApiProperty({ example: '2027-01-15' }) @Matches(DATE, dateMsg)
  dueDate: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  assetId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  staffId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  vendorId?: string;
}

export class JobStatusDto {
  @ApiProperty({ enum: JOB_STATUSES }) @IsIn(JOB_STATUSES)
  status: JobStatus;

  @ApiPropertyOptional({ description: 'Cost in paise, recorded when the job is completed' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000_000)
  costPaise?: number;
}

export class JobQuery extends PageQuery {
  @ApiPropertyOptional({ enum: JOB_STATUSES }) @IsOptional() @IsIn(JOB_STATUSES)
  status?: JobStatus;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  assetId?: string;
}

// --- staff, attendance, vendors, contracts ----------------------------------------

export class StaffDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  jobTitle: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: '08:00' }) @IsOptional() @Matches(TIME, { message: 'must be HH:MM' })
  dutyStart?: string;

  @ApiPropertyOptional({ example: '17:00' }) @IsOptional() @Matches(TIME, { message: 'must be HH:MM' })
  dutyEnd?: string;

  @ApiPropertyOptional({ example: 'Mon-Sat' }) @IsOptional() @Trim() @IsString() @MaxLength(60)
  dutyDays?: string;
}

export class ActiveDto {
  @ApiProperty() @IsBoolean()
  active: boolean;
}

export class AttendanceDto {
  @ApiProperty({ example: '2027-01-15' }) @Matches(DATE, dateMsg)
  date: string;

  @ApiProperty() @IsUUID()
  staffId: string;

  @ApiProperty({ enum: ['present', 'absent', 'leave'] }) @IsIn(['present', 'absent', 'leave'])
  status: AttendanceStatus;
}

export class AttendanceQuery {
  @ApiProperty({ example: '2027-01-15' }) @Matches(DATE, dateMsg)
  date: string;
}

export class VendorDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 120)
  name: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  service: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(20)
  phone?: string;
}

export class ContractDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  title: string;

  @ApiProperty() @Matches(DATE, dateMsg)
  startsOn: string;

  @ApiProperty() @Matches(DATE, dateMsg)
  endsOn: string;

  @ApiPropertyOptional({ description: 'Contract value in paise' }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000_000)
  amountPaise?: number;
}

// --- expenses, budgets, reports --------------------------------------------------

export class ExpenseDto {
  @ApiProperty({ enum: EXPENSE_CATEGORIES }) @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  @ApiProperty() @Trim() @IsString() @Length(1, 200)
  description: string;

  @ApiProperty({ description: 'Amount in paise' }) @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000_000)
  amountPaise: number;

  @ApiProperty() @Matches(DATE, dateMsg)
  date: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  jobId?: string;

  @ApiPropertyOptional({ description: 'False records an amount still owed to the vendor (needs a vendor)' })
  @IsOptional() @IsBoolean()
  paid?: boolean;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80)
  reference?: string;
}

export class PayExpenseDto {
  @ApiPropertyOptional() @IsOptional() @Matches(DATE, dateMsg)
  paidOn?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80)
  reference?: string;
}

export class ExpenseQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['due', 'paid'] }) @IsOptional() @IsIn(['due', 'paid'])
  status?: 'due' | 'paid';

  @ApiPropertyOptional() @IsOptional() @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  vendorId?: string;
}

export class BudgetDto {
  @ApiProperty({ enum: EXPENSE_CATEGORIES }) @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  @ApiProperty({ example: '2027-01' }) @Matches(MONTH, monthMsg)
  month: string;

  @ApiProperty({ description: 'Budget in paise' }) @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000_000)
  amountPaise: number;
}

export class MonthQuery {
  @ApiProperty({ example: '2027-01' }) @Matches(MONTH, monthMsg)
  month: string;
}

export class RangeQuery {
  @ApiProperty({ example: '2026-04' }) @Matches(MONTH, monthMsg)
  from: string;

  @ApiProperty({ example: '2027-03' }) @Matches(MONTH, monthMsg)
  to: string;

  @ApiPropertyOptional({ enum: ['json', 'csv'] }) @IsOptional() @IsIn(['json', 'csv'])
  format?: 'json' | 'csv';
}
