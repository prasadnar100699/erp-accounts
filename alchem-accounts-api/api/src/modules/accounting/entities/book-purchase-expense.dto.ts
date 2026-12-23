// src/modules/accounting/payables/dto/purchase-expense/book-purchase-expense.dto.ts
import {
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BookPurchaseExpenseLineDto {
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

export class BookPurchaseExpenseDto {
  @IsInt()
  @IsPositive()
  expense_id: number;

  @IsDateString()
  date: string;

  @IsInt()
  @IsPositive()
  fiscal_period_id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  narration: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookPurchaseExpenseLineDto)
  lines: BookPurchaseExpenseLineDto[];
}