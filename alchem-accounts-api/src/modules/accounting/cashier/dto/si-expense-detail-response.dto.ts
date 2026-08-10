// src/modules/accounting/cashier/dto/si-expense-detail-response.dto.ts

export class SiExpenseAuditEntryDto {
  id: number;
  journalEntryId: number;
  voucherNumber: string;
  voucherDate: string;
  fiscalPeriodId: number;
  bookedAmount: number;
  remainingAmount: number;
  totalDebit: number;
  totalCredit: number;
  narration: string | null;
  entryStatus: string;
  accountingStatus: string;
  postedBy: number | null;
  postedByName: string | null;
  receivedByName: string | null;
  ledgerName: string | null;
  remarks: string | null;
  createdAt: string;
}

export class SiExpenseDetailDataDto {
  // header
  id: number;
  expenseId: number;
  expenseNo: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPersonId: number | null;
  contactPersonName: string;
  expenseAmount: number;
  postedAmount: number;
  remainingAmount: number;
  expenseType: string;
  expenseStatus: string;
  paymentDate: string;
  remarks: string | null;
  r1: string | null;
  r2: string | null;
  journalEntryId: number | null;
  voucherNumber: string | null;
  accountingStatus: string;
  postedBy: number | null;
  postedByName: string | null;
  postedAt: string | null;
  accountingNarration: string | null;
  receiptNo: string | null;
  paidBy: number | null;
  paidByName: string;
  paymentStatus: string;
  sourceSystem: string;
  createdAt: string;
  updatedAt: string;

  // audit trail
  auditEntries: SiExpenseAuditEntryDto[];
}

export class SiExpenseDetailResponseDto {
  success: boolean;
  message: string;
  data: SiExpenseDetailDataDto;

  constructor(data: SiExpenseDetailDataDto, message = 'Expense details fetched successfully') {
    this.success = true;
    this.message = message;
    this.data = data;
  }
}