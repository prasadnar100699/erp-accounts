// src/modules/accounting/expenses/dto/book-expense.dto.ts
//
// Thin wrapper DTO for POST /accounting/expenses/:expenseId/book.
// Deliberately mirrors CreateJournalVoucherDto's line shape 1:1
// (account_id / debit / credit / line_narration) so it can be passed
// straight into VoucherService without any field remapping beyond
// voucher_date -> date. No new validation concepts are introduced here
// that don't already exist in the voucher DTOs.
import {
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ArrayMinSize,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class BookExpenseLineDto {
  @IsNotEmpty()
  @IsNumber()
  account_id: number;

  @IsNotEmpty()
  @IsNumber()
  debit: number;

  @IsNotEmpty()
  @IsNumber()
  credit: number;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

export class BookExpenseDto {
  @IsNotEmpty()
  @IsDateString()
  voucher_date: string;

  @IsNotEmpty()
  @IsNumber()
  fiscal_period_id: number;

  @IsNotEmpty()
  @IsString()
  narration: string;

  @IsOptional()
  @IsString()
  received_by_name?: string; // who physically received the cash

  @IsArray()
  @ArrayMinSize(2, { message: 'Minimum 2 lines are required' })
  @ValidateNested({ each: true })
  @Type(() => BookExpenseLineDto)
  lines: BookExpenseLineDto[];
}