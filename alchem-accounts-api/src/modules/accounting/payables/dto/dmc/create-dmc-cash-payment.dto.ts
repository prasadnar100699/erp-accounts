import { IsDateString, IsInt, IsOptional, IsPositive, IsString, MaxLength } from 'class-validator';

export class CreateDmcCashPaymentDto {
  @IsInt()
  @IsPositive()
  dmc_id: number;

  @IsOptional()
  @IsInt()
  @IsPositive()
  ledger_account_id?: number;

  @IsOptional()
  @IsDateString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}