// src/modules/accounting/cashier/dto/confirm-payment-response.dto.ts
export class ConfirmPaymentDataDto {
  expenseId: number;
  expenseNo: string;
  paymentStatus: string;
  cashTransactionId: number;
}

export class ConfirmPaymentResponseDto {
  success: boolean;
  message: string;
  data: ConfirmPaymentDataDto;

  constructor(data: ConfirmPaymentDataDto, message: string) {
    this.success = true;
    this.message = message;
    this.data = data;
  }
}