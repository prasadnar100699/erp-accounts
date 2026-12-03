// reports/dto/daily-cash-report.dto.ts
import { IsOptional, Matches } from 'class-validator';
import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';

export class DailyCashReportQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  companyKey?: number;
}