// src/modules/accounting/payables/dto/filters/purchase-expense-filter.dto.ts
import { IsIn, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';
import { ExpenseAttributeFilterDto } from './expense-attribute-filter.dto';

export class PurchaseExpenseFilterDto extends ExpenseAttributeFilterDto {
  @IsOptional()
  @IsIn(['Purchase Expense', 'Exoneration'])
  type?: 'Purchase Expense' | 'Exoneration';

  @IsOptional()
  @IsIn(['NOT_BOOKED', 'EXPENSE_BOOKED', 'POSTED', 'PAID'])
  status?: 'NOT_BOOKED' | 'EXPENSE_BOOKED' | 'POSTED' | 'PAID';

  @IsOptional()
  @IsIn(['UNPAID', 'PAYMENT_CREATED', 'BANK_SLIP_GENERATED', 'PAID'])
  payment_status?: 'UNPAID' | 'PAYMENT_CREATED' | 'BANK_SLIP_GENERATED' | 'PAID';

  @IsOptional()
  @IsString()
  @MaxLength(50)
  payment_method?: string;

  @IsOptional()
  @IsNumberString()
  bank_key?: string;
}
