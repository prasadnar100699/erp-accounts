import {
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class AllocateCashPaymentLineDto {
  @IsInt()
  @IsNotEmpty()
  account_id: number;

  @IsNumber()
  debit: number;

  @IsNumber()
  credit: number;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

export class AllocateCashPaymentDto {
  @IsDateString()
  date: string;

  @IsInt()
  @IsNotEmpty()
  fiscal_period_id: number;

  @IsString()
  @IsNotEmpty()
  narration: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocateCashPaymentLineDto)
  lines: AllocateCashPaymentLineDto[];
}