// src/modules/accounting/reports/dto/trial-balance.dto.ts
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ReportFilterDto } from './report-filter.dto';

const toBool = (v: unknown) => v === true || v === 'true' || v === '1';

export class TrialBalanceQueryDto extends ReportFilterDto {
  @IsOptional()
  @Transform(({ value, obj }) => toBool(value ?? obj.include_zero_balance))
  @IsBoolean()
  includeZeroBalance?: boolean = false;

  /** Only ledgers that have debit/credit activity inside the period. */
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  onlyWithTransactions?: boolean = false;

  @IsOptional()
  @IsString()
  search?: string;

  /** Nature of account: ASSET | LIABILITY | EQUITY | INCOME | EXPENSE */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'])
  accountType?: string;

  /** Show only this group and everything under it. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  groupId?: number;

  /** detailed = groups + ledgers, condensed = groups only (like Tally "Condensed"). */
  @IsOptional()
  @IsIn(['detailed', 'condensed'])
  view?: 'detailed' | 'condensed';

  /** Filter by closing balance side. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(['ALL', 'DR', 'CR'])
  balanceType?: 'ALL' | 'DR' | 'CR';

  // NOTE: no defaults here on purpose. The UI fetches the whole flat list and
  // paginates client-side; a default `limit` would silently truncate it.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5000)
  limit?: number;
}