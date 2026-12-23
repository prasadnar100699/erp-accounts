import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class ConfirmPurchaseExpensePaymentDto {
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
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}