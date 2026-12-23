// src/modules/accounting/ap/dto/complete-payment.dto.ts
import { IsNumber, IsOptional, IsPositive, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class CompletePaymentDto {
  @IsOptional()
  @IsString()
  reference_no?: string;

  @IsOptional()
  @IsString()
  referenceNo?: string;

  @IsOptional()
  @IsString()
  proof_file_path?: string;

  @IsOptional()
  @IsString()
  remarks?: string;

  /** Actual date the supplier transfer was executed. */
  @IsOptional()
  @IsString()
  payment_date?: string;

  /** Optional FX override on complete (foreign → local). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  payment_rate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  paymentRate?: number;
}