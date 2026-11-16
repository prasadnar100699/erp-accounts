// src/modules/accounting/cashier/dto/receive-cash-invoice.dto.ts
import { IsDateString, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReceiveCashInvoiceDto {
  @IsDateString({}, { message: 'receiptDate must be a valid date string' })
  receiptDate: string;

  /** Name of the person who handed over the cash */
  @IsString()
  @IsNotEmpty({ message: 'Received-from name is required' })
  @MaxLength(255)
  receivedFrom: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  narration?: string;
}