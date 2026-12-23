// src/modules/accounting/payables/dto/filters/expense-attribute-filter.dto.ts
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { BaseListFilterDto } from './base-list-filter.dto';

/** Filters shared by the Bank / Cheque and Cash Allocation lists. */
export class ExpenseAttributeFilterDto extends BaseListFilterDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  account_type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  supporting_account_key?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency_code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  transport_mode?: string;

  @IsOptional()
  @IsIn(['YES', 'NO'])
  reimbursement?: 'YES' | 'NO';

  @IsOptional()
  @IsIn(['YES', 'NO'])
  expense_booked?: 'YES' | 'NO';
}
