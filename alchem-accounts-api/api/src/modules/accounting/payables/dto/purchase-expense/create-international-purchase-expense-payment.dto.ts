import { IsInt, IsNotEmpty, IsPositive, IsString, MaxLength } from 'class-validator';

export class CreateInternationalPurchaseExpensePaymentDto {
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