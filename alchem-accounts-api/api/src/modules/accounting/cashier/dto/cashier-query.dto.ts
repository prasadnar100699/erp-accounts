// src/modules/accounting/cashier/dto/cashier-query.dto.ts
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

/**
 * Query params for GET /cashier/si-expenses.
 *
 * `status` is accepted for forward-compatibility with the frontend filter
 * row, but note the business rule enforced in CashierRepository always
 * restricts results to approved invoices with invoice_status = 'UNPAID' or
 * NULL -- a cashier can only ever be shown pending expenses. If `status`
 * is supplied it is only meaningful as 'UNPAID' (a no-op against the
 * existing hard filter); any other value is accepted by validation but has
 * no effect on the result set.
 */
export class CashierQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['UNPAID'])
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  clientId?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 20;
}
