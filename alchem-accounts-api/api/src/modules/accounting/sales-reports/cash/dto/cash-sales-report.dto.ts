// src/modules/sales-reports/cash/dto/cash-sales-report.dto.ts
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CashSalesReportQueryDto {
  /** YYYY-MM-DD */
  @IsOptional() @IsString() fromDate?: string;
  @IsOptional() @IsString() toDate?: string;

  /** Which date the From/To range applies to. */
  @IsOptional() @Transform(upper) @IsIn(['INVOICE', 'RECEIPT'])
  dateBasis?: 'INVOICE' | 'RECEIPT' = 'INVOICE';

  /** Comma-separated sales_head.department_id values */
  @IsOptional() @Matches(/^\d+(,\d+)*$/, { message: 'departmentIds must be comma-separated numbers' })
  departmentIds?: string;

  /** Comma-separated client ids */
  @IsOptional() @Matches(/^\d+(,\d+)*$/, { message: 'clientIds must be comma-separated numbers' })
  clientIds?: string;

  @IsOptional() @Transform(upper) @IsString() @MaxLength(10)
  currency?: string;

  /** chart_of_accounts.id of the cash ledger that received the money */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  cashAccountId?: number;

  /** APPROVED | PENDING | REJECTED ... (values come from /filters) */
  @IsOptional() @Transform(upper) @IsString() @MaxLength(30)
  approvalStatus?: string;

  @IsOptional() @Transform(upper) @IsIn(['ALL', 'RECEIVED', 'PENDING_RECEIPT'])
  collectionStatus?: 'ALL' | 'RECEIVED' | 'PENDING_RECEIPT';

  @IsOptional() @Transform(upper) @IsString() @MaxLength(30)
  obrStatus?: string;

  /** users.user_key of the invoice creator */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  createdBy?: number;

  /** users.user_key of the approver (sales_head.pending_by) */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  approvedBy?: number;

  /** users.user_key of the cashier who took the cash */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  receivedBy?: number;

  /** Invoice no / receipt voucher no / OBR invoice no / customer name */
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  companyKey?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number = 50;
}
