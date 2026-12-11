import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDateString, IsInt, IsNumber, IsOptional,
  IsPositive, IsString, ValidateNested,
} from 'class-validator';

export class CashierStiVoucherLineDto {
  @Type(() => Number) @IsInt() @IsPositive()
  account_id: number;

  @Type(() => Number) @IsNumber()
  debit: number;

  @Type(() => Number) @IsNumber()
  credit: number;

  @IsOptional() @IsString()
  line_narration?: string;
}

export class CreateCashierStiVoucherDto {
  @IsDateString()
  voucher_date: string;

  @Type(() => Number) @IsInt() @IsPositive()
  fiscal_period_id: number;

  @IsString()
  narration: string;

  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => CashierStiVoucherLineDto)
  lines: CashierStiVoucherLineDto[];
}
