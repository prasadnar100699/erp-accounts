import { IsOptional, IsString, IsNumber, IsArray } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class GeneralLedgerQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  period?: string = 'current_fiscal';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  voucherTypes?: string[];

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  min_amount?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  max_amount?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fiscal_period_id?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  limit?: number = 100;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  offset?: number = 0;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  narration?: string;
}