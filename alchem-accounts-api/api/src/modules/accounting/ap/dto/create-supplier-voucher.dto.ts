// src/modules/accounting/ap/dto/create-supplier-voucher.dto.ts

import { Expose, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';

export class CreateSupplierVoucherDto {
  @Expose({ name: 'waiting_id' })
  @IsNumber()
  waitingId!: number;

  @Expose({ name: 'supplier_key' })
  @IsNumber()
  supplierKey!: number;

  @Expose({ name: 'supplier_id' })
  @IsOptional()
  @IsNumber()
  supplierId?: number;

  @Expose({ name: 'invoice_number' })
  @IsString()
  invoiceNumber!: string;

  @Expose({ name: 'payment_mode' })
  @IsOptional()
  @IsString()
  paymentMode?: string;

  /** Foreign (invoice) amount — operational amount */
  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsString()
  narration?: string;

  @Expose({ name: 'company_key' })
  @IsOptional()
  @IsNumber()
  companyKey?: number;

  @Expose({ name: 'company_id' })
  @IsOptional()
  @IsNumber()
  companyId?: number;

  @Expose({ name: 'branch_id' })
  @IsOptional()
  @IsNumber()
  branchId?: number;

  @Expose({ name: 'invoice_date' })
  @IsOptional()
  @IsDateString()
  invoiceDate?: string;

  @Expose({ name: 'date' })
  @IsOptional()
  @IsDateString()
  date?: string;

  @Expose({ name: 'is_international' })
  @IsOptional()
  @IsBoolean()
  isInternational?: boolean;

  /** Invoice / payment currency code (e.g. USD). Omit → local currency. */
  @Expose({ name: 'currency' })
  @IsOptional()
  @IsString()
  currency?: string;

  /**
   * Optional FX override (foreign → local).
   * If omitted, server resolves from fx_daily_rates for `date`.
   */
  @Expose({ name: 'exchange_rate' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  exchangeRate?: number;

  @Expose({ name: 'payment_rate' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  paymentRate?: number;

  @Expose({ name: 'account_id' })
  @IsOptional()
  @IsNumber()
  accountId?: number;

  @Expose({ name: 'bank_id' })
  @IsOptional()
  @IsNumber()
  bankId?: number;

  @Expose({ name: 'bank_name' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @Expose({ name: 'cheque_number' })
  @IsOptional()
  @IsString()
  chequeNumber?: string;

  @Expose({ name: 'cheque_date' })
  @IsOptional()
  @IsDateString()
  chequeDate?: string;

  @Expose({ name: 'dd_number' })
  @IsOptional()
  @IsString()
  ddNumber?: string;

  @Expose({ name: 'dd_issue_date' })
  @IsOptional()
  @IsDateString()
  ddIssueDate?: string;

  @Expose({ name: 'upi_id' })
  @IsOptional()
  @IsString()
  upiId?: string;

  @Expose({ name: 'upi_transaction_id' })
  @IsOptional()
  @IsString()
  upiTransactionId?: string;

  @Expose({ name: 'bank_reference' })
  @IsOptional()
  @IsString()
  bankReference?: string;

  @Expose({ name: 'fiscal_period_id' })
  @IsOptional()
  @IsNumber()
  fiscalPeriodId?: number;
}