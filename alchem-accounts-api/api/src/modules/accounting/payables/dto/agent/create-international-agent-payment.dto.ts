// src/modules/accounting/expenses/dto/agent/create-international-agent-payment.dto.ts

import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';

export class CreateInternationalAgentPaymentDto {
  @IsOptional()
  @IsNumber()
  @IsPositive()
  amount?: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  payment_mode: string;

  @IsInt()
  @IsPositive()
  ledger_account_id: number;

  @IsInt()
  @IsPositive()
  bank_id: number;
}