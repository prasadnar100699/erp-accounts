// src/modules/accounting/ar/dto/ar-customer-query.dto.ts

import { IsOptional, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ARCustomerQueryDto {
  @ApiPropertyOptional({ description: 'Number of rows to skip', default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @ApiPropertyOptional({ description: 'Number of rows to return', default: 100, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit: number = 100;

  @ApiPropertyOptional({ description: 'Fuzzy search string for customer name or id' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Optional fiscal period filter ID' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fiscal_period_id?: number;
}