// src/modules/accounting/sales-reports/credit/dto/credit-sales-report.dto.ts
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export const AGING_FILTERS = [
  'ALL', 'OVERDUE', 'NOT_DUE', 'D1_30', 'D31_60', 'D61_90', 'D90_PLUS', 'SETTLED',
] as const;
export type AgingFilter = (typeof AGING_FILTERS)[number];

export const PAYMENT_STATUSES = ['ALL', 'PAID', 'PARTIAL', 'UNPAID', 'NOT_APPROVED'] as const;
export const LIMIT_STATUSES = ['ALL', 'WITHIN_LIMIT', 'NEAR_LIMIT', 'EXCEEDED', 'NO_LIMIT'] as const;
export const SORT_FIELDS = ['INVOICE_DATE', 'DUE_DATE', 'NET', 'OUTSTANDING', 'DAYS_OVERDUE', 'CUSTOMER'] as const;

export class CreditSalesReportQueryDto {
  /** Invoice date range, YYYY-MM-DD */
  @IsOptional() @Matches(YMD, { message: 'fromDate must be YYYY-MM-DD' }) fromDate?: string;
  @IsOptional() @Matches(YMD, { message: 'toDate must be YYYY-MM-DD' }) toDate?: string;

  /** Due date range, YYYY-MM-DD */
  @IsOptional() @Matches(YMD, { message: 'dueFromDate must be YYYY-MM-DD' }) dueFromDate?: string;
  @IsOptional() @Matches(YMD, { message: 'dueToDate must be YYYY-MM-DD' }) dueToDate?: string;

  /** Aging / days-overdue are computed as of this date (default: today) */
  @IsOptional() @Matches(YMD, { message: 'asOfDate must be YYYY-MM-DD' }) asOfDate?: string;

  @IsOptional() @Matches(/^\d+(,\d+)*$/, { message: 'departmentIds must be comma-separated numbers' })
  departmentIds?: string;

  @IsOptional() @Matches(/^\d+(,\d+)*$/, { message: 'clientIds must be comma-separated numbers' })
  clientIds?: string;

  /** client_master.client_type (Customer Category) */
  @IsOptional() @Transform(upper) @IsString() @MaxLength(60)
  customerCategory?: string;

  /** Defaults to APPROVED. Use ALL to include invoices that are not approved yet. */
  @IsOptional() @Transform(upper) @IsString() @MaxLength(30)
  approvalStatus?: string = 'APPROVED';

  @IsOptional() @Transform(upper) @IsIn(PAYMENT_STATUSES as unknown as string[])
  paymentStatus?: string;

  @IsOptional() @Transform(upper) @IsIn(AGING_FILTERS as unknown as string[])
  agingBucket?: AgingFilter;

  @IsOptional() @Transform(upper) @IsIn(LIMIT_STATUSES as unknown as string[])
  creditLimitStatus?: string;

  @IsOptional() @Transform(upper) @IsString() @MaxLength(30)
  obrStatus?: string;

  /** users.user_key of the invoice creator */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  createdBy?: number;

  /** users.user_key of the approver (sales_head.pending_by) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  approvedBy?: number;

  /** Only invoices with outstanding >= this */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  minOutstanding?: number;

  /** Invoice no / OBR invoice no / customer name / customer code */
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  companyKey?: number;

  @IsOptional() @Transform(upper) @IsIn(SORT_FIELDS as unknown as string[])
  sortBy?: (typeof SORT_FIELDS)[number] = 'INVOICE_DATE';

  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number = 50;
}
