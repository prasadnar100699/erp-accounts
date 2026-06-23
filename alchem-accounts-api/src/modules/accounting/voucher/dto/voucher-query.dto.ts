// src/modules/accounting/voucher/dto/voucher-query.dto.ts
import {
IsOptional,
IsString,
IsBoolean,
IsInt,
Min,
Max,
} from 'class-validator';

import { Type } from 'class-transformer';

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
@Type(() => Boolean)
@IsBoolean()
is_posted?: boolean;

@IsOptional()
@Type(() => Number)
@IsInt()
fiscal_period_id?: number;
}
