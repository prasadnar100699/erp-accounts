// src/modules/accounting/payables/dto/filters/cash-allocation-filter.dto.ts
import { IsIn, IsOptional } from 'class-validator';
import { ExpenseAttributeFilterDto } from './expense-attribute-filter.dto';

export class CashAllocationFilterDto extends ExpenseAttributeFilterDto {
  @IsOptional()
  @IsIn(['NOT_PAID', 'CASH_PAID', 'PAID'])
  status?: 'NOT_PAID' | 'CASH_PAID' | 'PAID';
}
