// src/modules/accounting/payables/dto/filters/dmc-filter.dto.ts
import { IsIn, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';
import { BaseListFilterDto } from './base-list-filter.dto';

export class DmcFilterDto extends BaseListFilterDto {
  /** Which date the range applies to. Defaults to dmc_date. */
  @IsOptional()
  @IsIn(['dmc_date', 'entry_date', 'cheque_date'])
  date_field?: 'dmc_date' | 'entry_date' | 'cheque_date';

  @IsOptional()
  @IsString()
  @MaxLength(255)
  payment_purpose?: string;

  @IsOptional()
  @IsNumberString()
  bank_key?: string;

  @IsOptional()
  @IsIn(['Reimbursable', 'Partially Reimbursable', 'No Reimbursable'])
  reimbursement_status?: string;

  /** Applies to bank / cheque DMCs only; CASH DMCs use cash_status. */
  @IsOptional()
  @IsIn(['NOT_BOOKED', 'EXPENSE_BOOKED', 'PAYMENT_ALLOCATED', 'REIMBURSED'])
  accounting_status?: string;

  /** Applies to CASH DMCs only; bank / cheque DMCs are not affected. */
  @IsOptional()
  @IsIn(['NOT_PAID', 'CASH_PAID', 'PAID'])
  cash_status?: 'NOT_PAID' | 'CASH_PAID' | 'PAID';
}
