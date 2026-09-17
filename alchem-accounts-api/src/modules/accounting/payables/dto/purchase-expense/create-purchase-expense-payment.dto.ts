import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreatePurchaseExpensePaymentDto {
  @IsInt()
  @IsPositive()
  expense_id: number;               // ← instead of payment_waiting_id

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  payment_mode: string;

  @IsInt()
  @IsPositive()
  ledger_account_id: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  narration?: string;

  @IsOptional()
  @IsInt()
  @IsPositive()
  fiscal_period_id?: number;

  @IsOptional()
  @IsInt()
  created_by?: number;
}   