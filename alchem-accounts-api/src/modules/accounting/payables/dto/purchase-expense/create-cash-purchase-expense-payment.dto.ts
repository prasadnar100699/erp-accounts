import { IsInt, IsOptional, IsPositive, IsString, MaxLength, IsDateString } from 'class-validator';

export class CreateCashPurchaseExpensePaymentDto {
  @IsInt()
  @IsPositive()
  expense_id: number;

  @IsOptional()
  @IsInt()
  @IsPositive()
  ledger_account_id?: number; // optional if backend resolves Cash COA

  @IsOptional()
  @IsDateString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}