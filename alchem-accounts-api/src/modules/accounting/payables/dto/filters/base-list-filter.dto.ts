// src/modules/accounting/payables/dto/filters/base-list-filter.dto.ts
import {
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * All filters are optional on the API so existing callers keep working.
 * The Importation Expenses / DMC screens always send the date range.
 */
export class BaseListFilterDto {
  @IsOptional()
  @IsNumberString()
  company_key?: string;

  @IsOptional()
  @Matches(YMD, { message: 'date_from must be YYYY-MM-DD' })
  date_from?: string;

  @IsOptional()
  @Matches(YMD, { message: 'date_to must be YYYY-MM-DD' })
  date_to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
