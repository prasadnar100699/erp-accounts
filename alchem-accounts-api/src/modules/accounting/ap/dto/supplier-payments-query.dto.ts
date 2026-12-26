import { IsOptional, IsNumberString, Matches } from 'class-validator';

export class SupplierPaymentsQueryDto {
  @IsOptional()
  @IsNumberString()
  fiscal_period_id?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'fromDate must be YYYY-MM-DD',
  })
  fromDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'toDate must be YYYY-MM-DD',
  })
  toDate?: string;
}
