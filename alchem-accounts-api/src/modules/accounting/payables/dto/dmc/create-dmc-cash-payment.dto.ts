import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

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

  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  @MaxLength(255)
  receiver_name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  narration?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}