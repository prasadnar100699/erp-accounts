// src/modules/accounting/reports/dto/cash-flow.dto.ts

import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { ReportFilterDto } from './report-filter.dto';

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CashFlowQueryDto extends ReportFilterDto {
  /**
   * Show one section only.
   * Omit for all sections.
   */
  @IsOptional()
  @Transform(lower)
  @IsIn(['operating', 'investing', 'financing'])
  activityType?: 'operating' | 'investing' | 'financing';

  /**
   * Search counter account code/name.
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  /**
   * detailed = section + account rows
   * condensed = section totals only
   */
  @IsOptional()
  @Transform(lower)
  @IsIn(['detailed', 'condensed'])
  view?: 'detailed' | 'condensed';

  /**
   * Restrict the statement to one cash/bank ledger.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cashAccountId?: number;
}