import { Type } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { ReportFilterDto } from './report-filter.dto';

export class TrialBalanceQueryDto extends ReportFilterDto {
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeZeroBalance?: boolean = false;
}