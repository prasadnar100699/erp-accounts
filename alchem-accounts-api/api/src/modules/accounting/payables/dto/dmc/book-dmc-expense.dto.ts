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

export class BookDmcExpenseLineDto {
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

export class BookDmcExpenseDto {
  @IsInt()
  @IsPositive()
  dmc_id: number;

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
  @Type(() => BookDmcExpenseLineDto)
  lines: BookDmcExpenseLineDto[];

  @IsOptional()
  @IsIn(['expense', 'reimbursement'])
  mode?: 'expense' | 'reimbursement';
}