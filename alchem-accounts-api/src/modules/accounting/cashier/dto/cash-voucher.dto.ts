// src/modules/accounting/cashier/dto/cash-voucher.dto.ts
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

/** Matches frontend CashSourceType */
export type CashSourceType =
  | 'SI_EXPENSE'
  | 'STI_EXPENSE'
  | 'PURCHASE_EXPENSE'
  | 'DMC'
  | 'PAYROLL'
  | 'CASH_SALES_INVOICE'
  | 'EMPLOYEE_ADVANCE'
  | 'EMPLOYEE_CLAIM';

/** PAYMENT tab statuses vs RECEIVE tab statuses */
export type CashStatus = 'PAID' | 'UNPAID' | 'RECEIVED' | 'NOT_RECEIVED';

export type CashDirection = 'PAYMENT' | 'RECEIVE';

export const DEPARTMENT_BY_SOURCE: Record<CashSourceType, string> = {
  SI_EXPENSE: 'Sales',
  STI_EXPENSE: 'Sales',
  PURCHASE_EXPENSE: 'Purchase',
  DMC: 'Importation',
  PAYROLL: 'HR',
  CASH_SALES_INVOICE: 'Sales',
  EMPLOYEE_ADVANCE: 'HR',
  EMPLOYEE_CLAIM: 'HR',
};

export const SOURCE_LABEL: Record<CashSourceType, string> = {
  SI_EXPENSE: 'SI Expense',
  STI_EXPENSE: 'STI Expense',
  PURCHASE_EXPENSE: 'Purchase Expense',
  DMC: 'DMC',
  PAYROLL: 'Payroll',
  CASH_SALES_INVOICE: 'Cash Sales Invoice',
  EMPLOYEE_ADVANCE: 'Employee Advance',
  EMPLOYEE_CLAIM: 'Employee Claim',
};

export const PURCHASE_EXPENSE_DOC_CATEGORY = 'PURCHASE_EXPENSE_DOCUMENT';

export class CashVoucherAttachmentDto {
  documentKey: number;
  fileName: string;
  downloadUrl: string;
}

/**
 * Query params shared by GET /cashier/cash-payments and GET /cashier/cash-sales-receives.
 * Department and client filters are multi-select on the FE; send comma-separated ids.
 */
export class CashVoucherQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  /** Comma-separated departments, e.g. Sales,Purchase */
  @IsOptional()
  @IsString()
  departments?: string;

  @IsOptional()
  @Matches(/^\d+(,\d+)*$/, {
    message: 'departmentIds must be comma-separated numbers',
  })
  departmentIds?: string;

  /** Comma-separated client_master.client_id values, e.g. "17,23" (Cash Sales Receive tab) */
  @IsOptional()
  @Matches(/^\d+(,\d+)*$/, { message: 'clientIds must be comma-separated numbers' })
  clientIds?: string;

  @IsOptional()
  @IsIn(['PAID', 'UNPAID', 'RECEIVED', 'NOT_RECEIVED'])
  status?: CashStatus;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  companyKey?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fiscal_period_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number = 200;

  @IsOptional()
  @IsIn(['EMPLOYEE_ADVANCE', 'EMPLOYEE_CLAIM', 'PURCHASE_EXPENSE', 'DMC'])
  sourceType?: CashSourceType;
}

/** One row in Cash Desk table — same shape the FE CashVoucherRow expects. */
export class CashVoucherItemDto {
  key: string;
  sourceType: CashSourceType;
  sourceId: number;
  direction: CashDirection;

  containerNo?: string | null;

  voucherNo: string;
  date: string;
  voucherType: string;
  department: string;
  amount: number;
  currency: string;

  /** Client / Supplier / Expense / Ledger */
  party: string;
  status: CashStatus;
  preparedBy: string | null;
  approvedBy: string | null;
  attachmentUrl?: string | null;
  departmentId?: number | null;
  attachments?: CashVoucherAttachmentDto[];

  /** Optional extras used by actions / receipt print */
  paymentId?: number | null;
  cashTransactionId?: number | null;
  receiptNo?: string | null;
  remarks?: string | null;
  salesInvoiceNo?: string | null;
  contactPerson?: string | null;

  /** Cash sales invoice breakdown (only set for CASH_SALES_INVOICE) */
  subtotalAmount?: number | null;
  discountAmount?: number | null;
  netAmount?: number | null;
  taxAmount?: number | null;

  expenseJournalEntryId?: number | null;
  expenseVoucherNumber?: string | null;
  expenseBookedAt?: string | null;
  paymentVoucherNumber?: string | null;
  paymentJournalEntryId?: number | null;
  purpose?: string | null;
  departmentName?: string | null;

}

export interface CashVoucherListSummary {
  totalCount: number;
  totalAmount: number;
  receivedCount: number;
  receivedAmount: number;
  pendingCount: number;
  pendingAmount: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export class CashVoucherListResponseDto {
  success: boolean;
  message: string;
  data: CashVoucherItemDto[];
  pagination: PaginationMeta;
  summary?: CashVoucherListSummary;

  constructor(
    data: CashVoucherItemDto[],
    page: number,
    limit: number,
    total: number,
    message: string,
    summary?: CashVoucherListSummary,
  ) {
    this.success = true;
    this.message = message;
    this.data = data;
    this.pagination = {
      page,
      limit,
      total,
      pages: limit > 0 ? Math.ceil(total / limit) : 0,
    };

    if (summary) {
      this.summary = summary;
    }
  }
}