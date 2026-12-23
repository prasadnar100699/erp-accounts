// src/modules/accounting/expenses/dto/agent/create-agent-payment.dto.ts

import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsNumber,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAgentPaymentDto {
  @IsInt()
  @IsPositive()
  payment_waiting_id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  payment_mode: string;

  @IsInt()
  @IsPositive()
  ledger_account_id: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  narration?: string;

  /**
   * Resolved on the backend when omitted (AgentPaymentService falls back to
   * FiscalPeriodService.getCurrentFiscalPeriod()). The frontend no longer
   * sends this — fiscal period selection is a backend concern, matching the
   * AP/AR modules' behaviour.
   */
  @IsOptional()
  @IsInt()
  @IsPositive()
  fiscal_period_id?: number;

  /**
   * Normally populated from the authenticated user.
   * Keep optional for compatibility with the Python API.
   */
  @IsOptional()
  @IsInt()
  created_by?: number;
}