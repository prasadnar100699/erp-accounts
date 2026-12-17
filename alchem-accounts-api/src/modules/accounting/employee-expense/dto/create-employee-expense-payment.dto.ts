import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber,
  IsOptional, IsPositive, IsString, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class EmployeeExpensePaymentLineDto {
  @IsInt() @IsPositive() account_id: number;
  @IsOptional() @IsNumber() @Min(0) debit?: number;
  @IsOptional() @IsNumber() @Min(0) credit?: number;
  @IsOptional() @IsString() @MaxLength(500) line_narration?: string;
}

export class CreateEmployeeExpensePaymentDto {
  @IsIn(['advance', 'claim']) kind: 'advance' | 'claim';
  @IsInt() @IsPositive() record_id: number;
  @IsIn(['CASH', 'IBB_MPLUS']) payment_mode: 'CASH' | 'IBB_MPLUS'; // Only supported employee payment modes
  @IsInt() @IsPositive() ledger_account_id: number;              // the Cr cash/bank ledger
  @IsOptional() @IsDateString() date?: string;
  @IsInt() @IsPositive() fiscal_period_id: number;
  @IsOptional() @IsString() @MaxLength(100) reference_no?: string;
  @IsString() @IsNotEmpty() @MaxLength(1000) narration: string;

  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true })
  @Type(() => EmployeeExpensePaymentLineDto)
  lines: EmployeeExpensePaymentLineDto[];
}