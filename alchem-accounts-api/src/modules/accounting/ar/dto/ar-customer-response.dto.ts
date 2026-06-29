// src/modules/accounting/ar/dto/ar-customer-response.dto.ts

import { ApiProperty } from '@nestjs/swagger';

export class ARCustomerResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiProperty() code: string;
  @ApiProperty() creditLimit: number;
  @ApiProperty() totalOutstanding: number;
  @ApiProperty() openInvoices: number;
  @ApiProperty() hasOverdue: boolean;
  @ApiProperty() overdueStatus: string;
  @ApiProperty() currency: string;
  @ApiProperty() debitTotal: number;
  @ApiProperty() creditTotal: number;
  @ApiProperty() advance_amount: number;
  @ApiProperty() on_account_amount: number;
  @ApiProperty() unallocated_amount: number;
  @ApiProperty() type: string;
}

export class PaginatedARCustomersResponse {
  @ApiProperty() total: number;
  @ApiProperty({ type: [ARCustomerResponseDto] }) data: ARCustomerResponseDto[];
}