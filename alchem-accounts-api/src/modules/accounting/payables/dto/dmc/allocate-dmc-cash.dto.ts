// src/modules/accounting/payables/dto/dmc/allocate-dmc-cash.dto.ts
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';

class AllocateDmcCashLineDto {
  @IsInt()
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
  line_narration?: string;
}

export class AllocateDmcCashDto {
  @IsInt()
  dmc_id: number;

  @IsDateString()
  date: string;

  @IsInt()
  fiscal_period_id: number;

  @IsOptional()
  @IsString()
  narration?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  // Optional link to an existing AP/bank payment record, if one was
  // created separately (e.g. via the Payments module) before allocation.
  @IsOptional()
  @IsInt()
  payment_id?: number;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => AllocateDmcCashLineDto)
  lines: AllocateDmcCashLineDto[];
}