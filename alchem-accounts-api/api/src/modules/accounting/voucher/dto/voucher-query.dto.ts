// src/modules/accounting/voucher/dto/voucher-query.dto.ts
import {
  IsIn,
  IsOptional,
  IsString,
  IsBoolean,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import type { CashSourceType } from '../../cashier/dto/cash-voucher.dto';

export class VoucherQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  voucher_type?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  from_date?: string;

  @IsOptional()
  @IsString()
  to_date?: string;

  @IsOptional()
  @Transform(({ value, obj }) => {
    const raw = typeof value === 'string' ? value.toLowerCase() : value;

    if (raw === 'draft' || raw === 'posted') {
      obj.is_posted = raw === 'posted';
      return raw;
    }

    if (raw === 'all' || raw === undefined || raw === null) {
      return undefined;
    }

    return raw;
  })
  @IsString()
  status?: 'draft' | 'posted';

  private _is_posted?: boolean;

  @IsOptional()
  @IsBoolean()
  get is_posted(): boolean | undefined {
    if (this._is_posted !== undefined) {
      return this._is_posted;
    }

    if (this.status === 'draft') return false;
    if (this.status === 'posted') return true;

    return undefined;
  }

  set is_posted(value: boolean | string | undefined) {
    if (value === 'true' || value === true || value === '1') {
      this._is_posted = true;
      return;
    }

    if (value === 'false' || value === false || value === '0') {
      this._is_posted = false;
      return;
    }

    this._is_posted = undefined;
  }

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  fiscal_period_id?: number;

  @IsOptional()
  @IsIn(['EMPLOYEE_ADVANCE', 'EMPLOYEE_CLAIM', 'PURCHASE_EXPENSE', 'DMC'])
  sourceType?: CashSourceType;
}