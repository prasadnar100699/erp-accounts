// src/modules/accounting/cashier/dto/voucher-print-response.dto.ts
export class VoucherPrintDataDto {
  auditId: number;
  expenseId: number;
  journalEntryId: number;
  voucherNo: string;
  voucherDate: string;
  amount: number;
  ledgerName: string;
  receivedByName: string;
  narration: string;
  preparedByName: string;
  currency: string;
}

export class VoucherPrintResponseDto {
  success: boolean;
  message: string;
  data: VoucherPrintDataDto;

  constructor(data: VoucherPrintDataDto, message = 'Voucher print data fetched successfully') {
    this.success = true;
    this.message = message;
    this.data = data;
  }
}