// src/modules/accounting/ar/dto/receipt-response.dto.ts
import { ARReceipt } from '../../entities/ar-receipt.entity';

export class ReceiptResponseDto {
  receipt_id: number;
  receipt_no: string;
  receipt_date: Date;
  client_id: number;
  receipt_amount: number;
  receipt_mode: string;
  receipt_status: string;
  bank_reference?: string;
  remarks?: string;
  created_by?: string;
  confirmed_by?: string;
  allocated_amount?: number;
  unallocated_amount?: number;

  static fromEntity(entity: ARReceipt): ReceiptResponseDto {
    return {
      receipt_id: entity.receipt_id,
      receipt_no: entity.receipt_no,
      receipt_date: entity.receipt_date,
      client_id: entity.client_id,
      receipt_amount: Number(entity.receipt_amount),
      receipt_mode: entity.receipt_mode,
      receipt_status: entity.receipt_status,
      bank_reference: entity.bank_reference,
      remarks: entity.remarks,
      created_by: entity.created_by,
      confirmed_by: entity.confirmed_by,
    };
  }
}