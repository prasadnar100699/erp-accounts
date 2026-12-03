// alchem-accounts-api/src/modules/accounting/ar/dto/ar-customer-query.dto.ts
import { IsOptional, IsString, IsInt, IsIn, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export type ARCustomerStatusFilter =
  | 'all'
  | 'outstanding'
  | 'open_invoices'
  | 'unallocated'
  | 'settled'
  | 'over_limit';

export type ARCustomerSortBy =
  | 'name'
  | 'outstanding'
  | 'debit'
  | 'credit'
  | 'credit_limit'
  | 'open_invoices';

export class ARCustomerQueryDto {
  @ApiPropertyOptional({ description: 'Number of rows to skip', default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @ApiPropertyOptional({ description: 'Number of rows to return', default: 25, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit: number = 25;

  @ApiPropertyOptional({ description: 'Fuzzy search string for customer name or id' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ['all', 'outstanding', 'open_invoices', 'unallocated', 'settled', 'over_limit'],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['all', 'outstanding', 'open_invoices', 'unallocated', 'settled', 'over_limit'])
  status?: ARCustomerStatusFilter = 'all';

  @ApiPropertyOptional({ description: 'Minimum total outstanding amount' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  min_outstanding?: number;

  @ApiPropertyOptional({
    enum: ['name', 'outstanding', 'debit', 'credit', 'credit_limit', 'open_invoices'],
    default: 'name',
  })
  @IsOptional()
  @IsIn(['name', 'outstanding', 'debit', 'credit', 'credit_limit', 'open_invoices'])
  sort_by?: ARCustomerSortBy = 'name';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sort_order?: 'asc' | 'desc' = 'asc';

  @ApiPropertyOptional({ description: 'Optional fiscal period filter ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fiscal_period_id?: number;
}