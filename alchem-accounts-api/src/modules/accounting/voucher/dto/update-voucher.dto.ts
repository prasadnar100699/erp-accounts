// src/modules/accounting/voucher/dto/update-voucher.dto.ts
import { Type } from 'class-transformer';
import { 
  IsString, IsNotEmpty, IsArray, ArrayMinSize, ValidateNested, 
  IsNumber, IsOptional, Min 
} from 'class-validator';

export class VoucherLineUpdateDto {
  @IsNotEmpty()
  @IsNumber()
  account_id: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  debit?: number = 0;

  @IsOptional()
  @IsNumber()
  @Min(0)
  credit?: number = 0;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

export class UpdateVoucherDto {
  @IsNotEmpty()
  @IsString()
  date: string; // expects YYYY-MM-DD

  @IsNotEmpty()
  @IsString()
  narration: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsNotEmpty()
  @IsNumber()
  fiscal_period_id: number;

  @IsNotEmpty()
  @IsString() // matching your python code payload expectation
  company_key: string;

  @IsArray()
  @ArrayMinSize(2, { message: 'At least two lines are required' })
  @ValidateNested({ each: true })
  @Type(() => VoucherLineUpdateDto)
  lines: VoucherLineUpdateDto[];
}