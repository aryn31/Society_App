import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Length, Matches, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';
import type { ChargeBasis, PaymentMethod } from '../database/index.js';

export const BASES: ChargeBasis[] = ['flat', 'sqft', 'car', 'two_wheeler'];
const MONEY_MAX = 100_000_000; // one crore rupees, in paise
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const Money = (description: string) => ApiProperty({ description });

export class PeriodQuery {
  @ApiProperty({ example: '2026-12' }) @Matches(PERIOD)
  period: string;
}

export class IssueDto extends PeriodQuery {}

export class BillQuery extends PageQuery {
  @ApiPropertyOptional({ example: '2026-12' }) @IsOptional() @Matches(PERIOD)
  period?: string;

  @ApiPropertyOptional({ enum: ['unpaid', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'] })
  @IsOptional() @IsIn(['unpaid', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled'])
  status?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60)
  search?: string;
}

export class RateDto {
  @ApiProperty({ example: '2bhk' }) @Trim() @IsString() @Length(1, 30)
  flatType: string;

  @Money('Paise') @IsInt() @Min(0) @Max(MONEY_MAX)
  amountPaise: number;
}

export class CreateChargeDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;

  @ApiProperty({ enum: BASES }) @IsIn(BASES)
  basis: ChargeBasis;

  @Money('Paise per flat, per square foot or per vehicle') @IsInt() @Min(0) @Max(MONEY_MAX)
  amountPaise: number;

  @ApiPropertyOptional({ description: 'Tax in basis points: 1800 is 18%' })
  @IsOptional() @IsInt() @Min(0) @Max(10_000)
  taxBp?: number;
}

export class UpdateChargeDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 80)
  name: string;

  @Money('Paise') @IsInt() @Min(0) @Max(MONEY_MAX)
  amountPaise: number;

  @ApiProperty() @IsInt() @Min(0) @Max(10_000)
  taxBp: number;

  @ApiProperty() @IsBoolean()
  active: boolean;

  @ApiPropertyOptional({ type: [RateDto], description: 'Amounts for particular flat types (flat basis only)' })
  @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => RateDto)
  rates?: RateDto[];
}

export class SettingsDto {
  @ApiProperty() @IsInt() @Min(1) @Max(28)
  dueDay: number;

  @Money('Paise, charged once on a late bill') @IsInt() @Min(0) @Max(MONEY_MAX)
  lateFeePaise: number;

  @ApiProperty() @IsInt() @Min(0) @Max(60)
  graceDays: number;
}

export class PaymentAccountDto {
  @ApiProperty() @Trim() @IsString() @Length(4, 60)
  keyId: string;

  @ApiProperty() @IsString() @Length(8, 100)
  keySecret: string;

  @ApiProperty() @IsString() @Length(8, 100)
  webhookSecret: string;
}

export class CancelBillDto {
  @ApiProperty() @Trim() @IsString() @Length(3, 300)
  reason: string;
}

export class AdjustmentDto {
  @ApiProperty() @Trim() @IsString() @Length(3, 200)
  description: string;

  @Money('Paise; negative to reduce the bill') @IsInt() @Min(-MONEY_MAX) @Max(MONEY_MAX)
  amountPaise: number;
}

export class RecordPaymentDto {
  @ApiProperty() @IsString() @Length(36, 36)
  flatId: string;

  @Money('Paise') @IsInt() @Min(100) @Max(MONEY_MAX)
  amountPaise: number;

  @ApiProperty({ enum: ['cash', 'cheque', 'bank_transfer'] }) @IsIn(['cash', 'cheque', 'bank_transfer'])
  method: Exclude<PaymentMethod, 'online'>;

  @ApiPropertyOptional({ description: 'Defaults to today; cannot be in the future' })
  @IsOptional() @Matches(DATE) @IsISO8601({ strict: true })
  receivedOn?: string;

  @ApiPropertyOptional({ description: 'Cheque number or transaction reference' })
  @IsOptional() @Trim() @IsString() @MaxLength(80)
  reference?: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300)
  note?: string;
}

export class RemindDto {
  @ApiPropertyOptional({ example: '2026-12' }) @IsOptional() @Matches(PERIOD)
  period?: string;
}

export class PayDto {
  @ApiPropertyOptional({ description: 'Paise; defaults to everything outstanding' })
  @IsOptional() @IsInt() @Min(100) @Max(MONEY_MAX)
  amountPaise?: number;
}

export class VerifyPaymentDto {
  @ApiProperty() @IsString() @MaxLength(100)
  razorpay_order_id: string;

  @ApiProperty() @IsString() @MaxLength(100)
  razorpay_payment_id: string;

  @ApiProperty() @IsString() @MaxLength(200)
  razorpay_signature: string;
}

export class ReportQuery extends PeriodQuery {
  @ApiPropertyOptional({ enum: ['json', 'csv', 'pdf'] }) @IsOptional() @IsIn(['json', 'csv', 'pdf'])
  format?: 'json' | 'csv' | 'pdf';
}
