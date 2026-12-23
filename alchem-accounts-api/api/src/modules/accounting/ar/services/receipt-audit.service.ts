// src/modules/accounting/ar/services/receipt-audit.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { ARAuditRepository } from '../repositories/ar-audit.repository';

@Injectable()
export class ReceiptAuditService {
  private readonly logger = new Logger(ReceiptAuditService.name);

  constructor(private readonly auditRepo: ARAuditRepository) {}

    async logReceiptCreated(receiptId: number, performedBy: string, qr?: QueryRunner) {
        await this.auditRepo.log({
            receipt_id: receiptId,
            action: 'RECEIPT_CREATED',
            entity_type: 'RECEIPT',
            entity_id: receiptId,
            performed_by: performedBy,
            change_description: 'Receipt created',
        }, qr);
    }

  async logReceiptConfirmed(receiptId: number, performedBy: string, qr?: QueryRunner) {
    await this.auditRepo.log({
      receipt_id: receiptId,
      action: 'RECEIPT_CONFIRMED',
      entity_type: 'RECEIPT',
      entity_id: receiptId,
      performed_by: performedBy,
      change_description: 'Receipt confirmed and locked',
    }, qr);
  }

  async logAllocation(receiptId: number, performedBy: string, description: string, qr?: QueryRunner) {
    await this.auditRepo.log({
      receipt_id: receiptId,
      action: 'RECEIPT_ALLOCATED',
      entity_type: 'RECEIPT',
      entity_id: receiptId,
      performed_by: performedBy,
      change_description: description,
    }, qr);
  }

  async getAuditTrail(receiptId: number, limit = 50) {
    return this.auditRepo.findHistory(receiptId, limit);
  }
}