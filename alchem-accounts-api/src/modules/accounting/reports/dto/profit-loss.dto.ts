// src/modules/accounting/reports/dto/profit-loss.dto.ts
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ReportFilterDto } from './report-filter.dto';

const toBool = (v: unknown) => v === true || v === 'true' || v === '1';

export const PL_SECTIONS = ['income', 'cogs', 'opex', 'otherIncome', 'otherExpense'] as const;

export class ProfitLossQueryDto extends ReportFilterDto {
  /** Show only one section of the statement. */
  @IsOptional()
  @IsIn(PL_SECTIONS as unknown as string[])
  section?: (typeof PL_SECTIONS)[number];

  /** Show only this group and everything under it. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  groupId?: number;

  /** Code / name search; a matching group shows its whole subtree. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  /** detailed = groups + ledgers, condensed = groups only. */
  @IsOptional()
  @IsIn(['detailed', 'condensed'])
  view?: 'detailed' | 'condensed';

  @IsOptional()
  @Transform(({ value, obj }) => toBool(value ?? obj.include_zero_balance))
  @IsBoolean()
  includeZeroBalance?: boolean = false;

  /** Also return the previous period of the same length (variance columns). */
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  compare?: boolean = false;
}