// src/modules/accounting/ar/dto/ar-aging-query.dto.ts
import { IsOptional, IsString, IsIn, IsNumber, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ARAgingQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['all', 'not_due', '0-30', '31-60', '61-90', '90+'] })
  @IsOptional() @IsIn(['all', 'not_due', '0-30', '31-60', '61-90', '90+'])
  bucket?: string = 'all';

  @ApiPropertyOptional({ enum: ['outstanding', 'name', 'oldest'] })
  @IsOptional() @IsIn(['outstanding', 'name', 'oldest'])
  sort_by?: 'outstanding' | 'name' | 'oldest' = 'outstanding';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional() @IsIn(['asc', 'desc'])
  sort_order?: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({ description: 'Only include debtors with total outstanding >= this' })
  @IsOptional() @Type(() => Number) @IsNumber()
  min_outstanding?: number;

  @ApiPropertyOptional({ description: 'Compute aging as of this date instead of today (YYYY-MM-DD)' })
  @IsOptional() @IsDateString()
  as_of_date?: string;
}