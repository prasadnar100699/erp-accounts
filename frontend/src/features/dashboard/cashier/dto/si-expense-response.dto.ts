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
  status: string;
  createdDate: string;
  invoiceDate: string;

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
    dto.status = raw.status ?? 'UNPAID';
    dto.createdDate = SiExpenseResponseDto.toDateString(raw.createdDate);
    dto.invoiceDate = SiExpenseResponseDto.toDateString(raw.invoiceDate);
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
