// src/modules/accounting/fx/dto/fx-invoice-query.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, Min, Max } from 'class-validator';

export class FxInvoiceQueryDto {
  @ApiProperty({ enum: ['AP', 'AR'], description: 'Module: AP or AR' })
  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
