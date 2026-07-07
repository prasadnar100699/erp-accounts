// src/modules/accounting/reports/dto/report-filter.dto.ts
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsOptional } from 'class-validator';

export class ReportFilterDto {
  // fromDate/toDate are now OPTIONAL at the DTO level.
  // If the caller omits them, the service layer resolves them from the
  // active fiscal period (server-side), instead of the frontend guessing
  // "current month" / "today" on the client.
  @Transform(({ value, obj }) => value ?? obj.from_date)
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @Transform(({ value, obj }) => value ?? obj.to_date)
  @IsOptional()
  @IsDateString()
  toDate?: string;

  @Transform(({ value, obj }) => value ?? obj.fiscal_period_id)
  @IsOptional()
  @Type(() => Number)
  fiscalPeriodId?: number;
}