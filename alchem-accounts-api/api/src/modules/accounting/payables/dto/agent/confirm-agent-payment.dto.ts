// src/modules/accounting/expenses/dto/agent/confirm-agent-payment.dto.ts

import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsNumber,
  IsPositive,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ConfirmAgentPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  utr_no: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  transaction_no: string;

  @IsDateString()
  transaction_date: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  payment_rate?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}