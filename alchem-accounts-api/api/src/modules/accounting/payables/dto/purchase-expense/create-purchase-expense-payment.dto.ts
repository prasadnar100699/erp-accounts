import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  IsArray,
  ValidateNested,
  IsNumber,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Same shape as cash allocation lines */
export class PurchaseExpensePaymentLineDto {
  @IsInt()
  @IsPositive()
  account_id: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  debit?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  credit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  line_narration?: string;
}

export class CreatePurchaseExpensePaymentDto {
  @IsInt()
  @IsPositive()
  expense_id: number;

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

  /** Full Dr/Cr lines from Book Payment modal (preferred) */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseExpensePaymentLineDto)
  lines?: PurchaseExpensePaymentLineDto[];
}