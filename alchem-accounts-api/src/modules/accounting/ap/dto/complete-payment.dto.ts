// src/modules/accounting/ap/dto/complete-payment.dto.ts
import {
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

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

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  payment_rate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  paymentRate?: number;
}