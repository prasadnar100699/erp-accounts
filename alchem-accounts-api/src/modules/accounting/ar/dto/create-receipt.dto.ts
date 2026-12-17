// src/modules/accounting/ar/dto/create-receipt.dto.ts

import {
  IsNotEmpty,
  IsNumber,
  IsString,
  IsOptional,
  IsEnum,
  IsDateString,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { ReceiptMode } from '../../entities/ar-receipt.entity';

export class ReceiptAllocationDto {
  @IsNotEmpty()
  @IsNumber()
  invoice_id: number;

  @IsNotEmpty()
  @IsNumber()
  allocated_amount: number;

  // compatibility alias used by older service code
  get amount(): number {
    return this.allocated_amount;
  }
  set amount(v: number) {
    this.allocated_amount = v;
  }
}

export class CreateReceiptDto {
  /** Internal flag used by cashier receipts routed through Accounts approval. */
  @IsOptional()
  approval_required?: boolean;

  @IsNotEmpty()
  @IsNumber()
  client_id: number;

  @IsOptional()
  @IsString()
  company_key?: string = 'ABC';

  @IsNotEmpty()
  @IsDateString()
  receipt_date: string;

  @IsNotEmpty()
  @IsNumber()
  receipt_amount: number;

  // compatibility alias for older service code
  get amount(): number {
    return this.receipt_amount;
  }
  set amount(v: number) {
    this.receipt_amount = v;
  }

  @IsNotEmpty()
  @IsEnum(ReceiptMode)
  receipt_mode: ReceiptMode;

  /**
   * AGAINST_INVOICE
   * ON_ACCOUNT
   * ADVANCE
   */
  @IsOptional()
  @IsString()
  payment_type?: string = 'ON_ACCOUNT';

  // -----------------------------
  // Bank / Cash Details
  // -----------------------------

  @IsOptional()
  @IsNumber()
  bank_id?: number;

  // compatibility alias
  get bank_account_id(): number | undefined {
    return this.bank_id;
  }
  set bank_account_id(v: number | undefined) {
    this.bank_id = v;
  }

  @IsOptional()
  @IsString()
  bank_name?: string;

  @IsOptional()
  @IsString()
  bank_reference?: string;

  // -----------------------------
  // Payment Instrument Details
  // -----------------------------

  @IsOptional()
  @IsString()
  transaction_id?: string;

  @IsOptional()
  @IsString()
  upi_id?: string;

  @IsOptional()
  @IsString()
  cheque_number?: string;

  @IsOptional()
  @IsDateString()
  cheque_date?: string;

  @IsOptional()
  @IsString()
  dd_number?: string;

  @IsOptional()
  @IsDateString()
  dd_issue_date?: string;

  // -----------------------------
  // Invoice Allocation
  // -----------------------------

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptAllocationDto)
  allocations?: ReceiptAllocationDto[];

  /**
   * Temporary support for current UI.
   * Can be removed once frontend sends allocations[].
   */
  @IsOptional()
  @IsArray()
  @IsNumber({}, { each: true })
  invoice_ids?: number[];

  // -----------------------------
  // Additional Information
  // -----------------------------

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsString()
  created_by?: string;

  @IsOptional()
  @IsNumber()
  created_by_id?: number;

  // Backwards-compatible aliases for legacy service code
  get customer_id(): number {
    return this.client_id;
  }
  set customer_id(v: number) {
    this.client_id = v;
  }

  get payment_mode_id(): any {
    return this.receipt_mode;
  }
  set payment_mode_id(v: any) {
    this.receipt_mode = v;
  }

  get payment_details(): any {
    return {
      cheque_number: this.cheque_number,
      cheque_date: this.cheque_date,
      transaction_number: this.transaction_id,
      upi_id: this.upi_id,
      dd_number: this.dd_number,
      reference_number: this.bank_reference,
    };
  }

  // legacy naming
  get receipt_type(): string | undefined {
    return this.payment_type;
  }
  set receipt_type(v: string | undefined) {
    this.payment_type = v;
  }

  // optional compatibility fields sometimes expected by services
  @IsOptional()
  @IsString()
  currency_code?: string;

  @IsOptional()
  @IsNumber()
  ledger_account_id?: number;

  @IsOptional()
  @IsString()
  auth_token?: string;
}
