// src/modules/accounting/voucher/dto/create-journal-voucher.dto.ts
import {
  IsNotEmpty,
  IsArray,
  IsOptional,
  IsString,
  IsNumber,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class ManualJournalLineDto {
  @IsNotEmpty()
  @IsNumber()
  account_id: number;

  @IsOptional()
  @IsNumber()
  debit?: number;

  @IsOptional()
  @IsNumber()
  credit?: number;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

export class CreateJournalVoucherDto {
  @IsNotEmpty()
  @IsString()
  date: string;

  @IsNotEmpty()
  @IsNumber()
  fiscal_period_id: number;

  @IsNotEmpty()
  @IsString()
  narration: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsNotEmpty()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ManualJournalLineDto)
  lines: ManualJournalLineDto[];

  @IsOptional()
  @IsString()
  voucher_type?: string;
}