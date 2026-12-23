// src/modules/accounting/fx/dto/save-daily-rates-bulk.dto.ts
import { IsDateString, IsArray, ValidateNested, ArrayMinSize, IsOptional, IsInt } from 'class-validator';
import { Type } from 'class-transformer';
import { DailyRateItemDto } from './daily-rate-item.dto';

export class SaveDailyRatesBulkDto {
  @IsDateString()
  rate_date: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DailyRateItemDto)
  rates: DailyRateItemDto[];

  @IsOptional()
  @IsInt()
  company_key?: number;
}
