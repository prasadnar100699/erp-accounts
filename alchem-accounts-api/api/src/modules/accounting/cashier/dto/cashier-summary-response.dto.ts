// src/modules/accounting/cashier/dto/cashier-summary-response.dto.ts
export class CashierSummaryDataDto {
  pendingExpenses: number;
  todaysPayments: number;
  todaysPaymentAmount: number;
}

export class CashierSummaryResponseDto {
  success: boolean;
  message: string;
  data: CashierSummaryDataDto;

  constructor(data: CashierSummaryDataDto, message: string) {
    this.success = true;
    this.message = message;
    this.data = data;
  }
}