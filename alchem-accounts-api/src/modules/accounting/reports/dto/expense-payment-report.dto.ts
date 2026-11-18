// src/modules/accounting/reports/dto/expense-payment-report.dto.ts
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ExpensePaymentReportQueryDto {
  @IsOptional() @IsDateString() fromDate?: string;
  @IsOptional() @IsDateString() toDate?: string;

  /** Comma separated source codes, e.g. PURCHASE_EXPENSE,PAYROLL */
  @IsOptional() @IsString() @MaxLength(200) sources?: string;
  @IsOptional() @IsString() @MaxLength(50) payeeType?: string;

  @IsOptional() @IsIn(['CASH', 'BANK', 'OTHER']) paymentMode?: string;
  @IsOptional() @IsIn(['PAID', 'CASH_PAID', 'PENDING', 'PARTIAL', 'REJECTED']) paymentStatus?: string;
  @IsOptional() @IsIn(['APPROVED', 'PENDING', 'NOT_POSTED']) approvalStatus?: string;

  @IsOptional() @Type(() => Number) @IsInt() createdBy?: number;
  @IsOptional() @Type(() => Number) @IsNumber() minAmount?: number;
  @IsOptional() @IsString() @MaxLength(100) search?: string;

  @IsOptional() @IsIn(['DATE', 'AMOUNT', 'VOUCHER']) sortBy?: string;
  @IsOptional() @IsIn(['asc', 'desc']) sortOrder?: 'asc' | 'desc';

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) limit?: number;
}