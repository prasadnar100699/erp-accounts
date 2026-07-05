// src/modules/accounting/fx/dto/fx-invoice-query.dto.ts
import { Type } from 'class-transformer';
import { IsIn, IsInt, Min, Max } from 'class-validator';

export class FxInvoiceQueryDto {
  @IsIn(['AP', 'AR'])
  module: 'AP' | 'AR';

  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip: number = 0;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}