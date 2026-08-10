// src/modules/accounting/cashier/dto/si-expense-response.dto.ts
import { SiExpenseRaw } from '../interfaces/si-expense.interface';

/**
 * Business-facing SI Expense shape returned by the Cashier API.
 * NEVER add fields here that expose internal accounting terminology
 * (commission_amt, commission_type, commission_percentage, sti_inv_no,
 * invoice_status/invoice_type raw values beyond what's already renamed,
 * or any database ID that isn't the public `id`/`clientId`).
 */
export class SiExpenseResponseDto {
  id: number;
  expenseNo: string;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPerson: string;
  expenseAmount: number;
  expenseType: string;

  // keep for backward compatibility
  status: string;

  // fields the Expenses module actually uses
  paymentStatus: string;
  accountingStatus: string;
  paymentDate: string;
  paidByName: string;
  receiptNo: string | null;
  remarks: string | null;
  createdAt: string;
  postedAmount?: number;
  remainingAmount?: number;
  voucherNumber?: string | null;

  r1: string | null;
  r2: string | null;

  static fromRaw(raw: SiExpenseRaw): SiExpenseResponseDto {
    const dto = new SiExpenseResponseDto();
    dto.id = raw.id;
    dto.expenseNo = raw.expenseNo ?? '';
    dto.salesInvoiceNo = raw.salesInvoiceNo ?? '';
    dto.clientId = raw.clientId;
    dto.clientName = raw.clientName ?? '';
    dto.contactPerson = raw.contactPerson ?? '';
    dto.expenseAmount = raw.expenseAmount != null ? Number(raw.expenseAmount) : 0;
    dto.expenseType = raw.expenseType ?? '';

    dto.status = raw.status ?? raw.accountingStatus ?? 'PENDING';
    dto.accountingStatus = raw.accountingStatus ?? raw.status ?? 'PENDING';
    dto.paymentStatus = raw.paymentStatus ?? 'PAID';

    dto.paymentDate = SiExpenseResponseDto.toDateString(raw.invoiceDate);
    dto.createdAt = SiExpenseResponseDto.toDateString(raw.createdDate);

    dto.paidByName = (raw as any).paidByName ?? 'Unknown';
    dto.receiptNo = (raw as any).receiptNo ?? null;
    dto.remarks = (raw as any).remarks ?? null;

    dto.postedAmount = raw.postedAmount != null ? Number(raw.postedAmount) : 0;
    dto.remainingAmount = raw.remainingAmount != null ? Number(raw.remainingAmount) : 0;
    dto.voucherNumber = raw.voucherNumber ?? null;

    dto.r1 = raw.r1 ?? null;
    dto.r2 = raw.r2 ?? null;
    return dto;
  }

  private static toDateString(value: Date | string | null): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
  }
}

export class PaginationMetaDto {
  page: number;
  limit: number;
  total: number;
  pages: number;

  constructor(page: number, limit: number, total: number) {
    this.page = page;
    this.limit = limit;
    this.total = total;
    this.pages = limit > 0 ? Math.ceil(total / limit) : 0;
  }
}

export class SiExpenseListResponseDto {
  success: boolean;
  message: string;
  data: SiExpenseResponseDto[];
  pagination: PaginationMetaDto;

  constructor(data: SiExpenseResponseDto[], pagination: PaginationMetaDto, message: string) {
    this.success = true;
    this.message = message;
    this.data = data;
    this.pagination = pagination;
  }
}
