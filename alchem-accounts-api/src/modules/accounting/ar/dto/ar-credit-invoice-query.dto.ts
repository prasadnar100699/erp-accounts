import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';

export type CreditInvoiceStatus = 'all' | 'unpaid' | 'partial' | 'paid';

export class ARCreditInvoiceQueryDto {
  @IsOptional() @IsString()
  search?: string; // invoice no or client name

  @IsOptional() @Type(() => Number) @IsInt()
  clientId?: number;

  @IsOptional() @IsIn(['all', 'unpaid', 'partial', 'paid'])
  status?: CreditInvoiceStatus = 'all';

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional() @Type(() => Number) @IsInt()
  companyKey?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number = 20;
}