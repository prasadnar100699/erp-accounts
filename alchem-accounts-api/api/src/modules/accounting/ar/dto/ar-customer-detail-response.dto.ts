// src/modules/accounting/ar/dto/ar-customer-detail-response.dto.ts

import { ApiProperty } from '@nestjs/swagger';

export class DebtorDetailDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() customer_code: string;
  @ApiProperty() address: string;
  @ApiProperty() phone: string;
  @ApiProperty() email: string;
  @ApiProperty() tax_number: string;
  @ApiProperty() credit_limit: number;
  @ApiProperty() credit_days: number;
  @ApiProperty() type: string;
  @ApiProperty() currency: string;
  @ApiProperty() outstanding: number;
  @ApiProperty() debitTotal: number;
  @ApiProperty() creditTotal: number;
  @ApiProperty() advance_amount: number;
  @ApiProperty() on_account_amount: number;
  @ApiProperty() unallocated_amount: number;
  @ApiProperty() total_adjusted_amount: number;
  @ApiProperty({ nullable: true }) lastPaymentDate: string | null;
}

export class CustomerInvoiceItemDto {
  @ApiProperty() id: string;
  @ApiProperty() invoice_state_id: number;
  @ApiProperty() sales_inv_no: string;
  @ApiProperty({ nullable: true }) invoice_date: string | null;
  @ApiProperty({ nullable: true }) due_date: string | null;
  @ApiProperty() final_amount: number;
  @ApiProperty() received_amount: number;
  @ApiProperty() outstanding_amount: number;
  @ApiProperty() payment_status: string;
  @ApiProperty() currency: string;

  // ── This is where they should be ──
  @ApiProperty({ description: 'Indicates if the record has hit the general ledger' })
  is_gl_posted: boolean;

  @ApiProperty({ nullable: true, description: 'The official voucher number assigned during posting' })
  voucher_number: string | null;
}

export class ARCustomerDetailResponseDto {
  @ApiProperty({ type: DebtorDetailDto })
  debtor: DebtorDetailDto;

  @ApiProperty({ type: [CustomerInvoiceItemDto] })
  invoices: CustomerInvoiceItemDto[];
}