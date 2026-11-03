// src/modules/accounting/employee-expense/dto/book-employee-expense.dto.ts
import {
  IsArray,
  IsDateString,
  IsIn,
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

export class BookEmployeeExpenseLineDto {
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

export class BookEmployeeExpenseDto {
  /** 'advance' = expense_advance_request, 'claim' = expense_claim (HRMS) */
  @IsIn(['advance', 'claim'])
  kind: 'advance' | 'claim';

  @IsInt()
  @IsPositive()
  record_id: number;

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
  @Type(() => BookEmployeeExpenseLineDto)
  lines: BookEmployeeExpenseLineDto[];
}
