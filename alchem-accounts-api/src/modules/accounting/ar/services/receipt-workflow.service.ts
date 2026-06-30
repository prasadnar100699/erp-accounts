// src/modules/accounting/ar/services/receipt-workflow.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { ReceiptStatus as ARReceiptStatus } from '../../entities/ar-receipt.entity';

@Injectable()
export class ReceiptWorkflowService {
  private readonly transitions = new Map<ARReceiptStatus, ARReceiptStatus[]>([
    [ARReceiptStatus.RECEIPT_CREATED, [ARReceiptStatus.RECEIPT_CONFIRMED, ARReceiptStatus.RECEIPT_REVERSED]],
    [ARReceiptStatus.RECEIPT_CONFIRMED, [ARReceiptStatus.RECEIPT_REVERSED]],
    [ARReceiptStatus.RECEIPT_REVERSED, []],
  ]);

  validateTransition(current: ARReceiptStatus, target: ARReceiptStatus): void {
    const validTargets = this.transitions.get(current) || [];
    if (!validTargets.includes(target)) {
      throw new BadRequestException(`Invalid receipt status transition from ${current} to ${target}.`);
    }
  }

  determinePostCreationStatus(paymentModeCode: string): ARReceiptStatus {
    switch (paymentModeCode) {
      case 'CASH':
        return ARReceiptStatus.RECEIPT_CONFIRMED; 
        case 'CHEQUE':
        case 'DD':
          return ARReceiptStatus.RECEIPT_CREATED; // Awaiting clearance execution
      case 'BANK':
      case 'TRANSFER':
      case 'UPI':
          return ARReceiptStatus.RECEIPT_CREATED; // Awaiting confirmation approval
      default:
        return ARReceiptStatus.RECEIPT_CREATED;
    }
  }
}