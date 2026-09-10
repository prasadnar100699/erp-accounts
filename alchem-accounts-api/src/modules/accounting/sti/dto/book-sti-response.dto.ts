// src/modules/accounting/expense/dto/book-expense-response.dto.ts
export class BookExpenseDataDto {
  expense_id: number;
  journal_id: number;
  voucher_number: string;
  /** PENDING | PARTIAL | POSTED — reflects header after this booking. */
  status: string;
}

export class BookExpenseResponseDto {
  success: boolean;
  message: string;
  data: BookExpenseDataDto;

  constructor(data: BookExpenseDataDto, message: string) {
    this.success = true;
    this.message = message;
    this.data = data;
  }
}
