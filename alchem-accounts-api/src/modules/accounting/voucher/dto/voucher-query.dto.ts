// src/modules/accounting/voucher/dto/voucher-query.dto.ts
import {
  IsOptional,
  IsString,
  IsBoolean,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';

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
  @Transform(({ value }) => {
    const raw = typeof value === 'string' ? value.toLowerCase() : value;
    if (raw === 'draft' || raw === 'posted') return raw;
    if (raw === 'all' || raw === undefined || raw === null) return undefined;
    return raw;
  })
  @IsString()
  status?: 'draft' | 'posted';

  // ✅ Fixed boolean transform
  @IsOptional()
  @Transform(({ value, obj }) => {
    if (value === 'true' || value === true || value === '1') return true;
    if (value === 'false' || value === false || value === '0') return false;

    const status = typeof obj?.status === 'string' ? obj.status.toLowerCase() : obj?.status;
    if (status === 'posted') return true;
    if (status === 'draft') return false;

    return undefined;
  })
  @IsBoolean()
  is_posted?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  fiscal_period_id?: number;
}