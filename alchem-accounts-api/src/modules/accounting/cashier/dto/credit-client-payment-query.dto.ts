// src/modules/accounting/cashier/dto/credit-client-payment-query.dto.ts
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export class CreditClientPaymentQueryDto {
  @IsOptional() @IsString()
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  clientId?: number;

  @IsOptional() @IsIn(['RECEIPT_CREATED', 'RECEIPT_CONFIRMED', 'RECEIPT_REVERSED'])
  status?: string;

  /** payment_mode.code, e.g. CASH, OV, CHEQUE */
  @IsOptional() @IsString()
  mode?: string;

  /** Receipt classification: invoice allocation, on-account, or advance. */
  @IsOptional() @IsIn(['AGAINST_INVOICE', 'ON_ACCOUNT', 'ADVANCE'])
  paymentType?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number = 20;
}