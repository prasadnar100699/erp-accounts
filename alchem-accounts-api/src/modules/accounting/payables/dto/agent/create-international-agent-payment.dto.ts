// src/modules/accounting/expenses/dto/agent/create-international-agent-payment.dto.ts

import { IsInt, IsNotEmpty, IsPositive, IsString, MaxLength } from 'class-validator';

export class CreateInternationalAgentPaymentDto {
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