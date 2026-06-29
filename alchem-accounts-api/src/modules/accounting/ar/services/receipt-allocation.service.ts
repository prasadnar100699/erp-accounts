// src/modules/accounting/ar/services/receipt-allocation.service.ts
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { ARReceiptAllocationRepository } from '../repositories/ar-receipt-allocation.repository';
import { ARUnallocatedBalanceRepository } from '../repositories/ar-unallocated-balance.repository';
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../repositories/ar-debtor-account.repository';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ReceiptAllocateDto } from '../dto/receipt-allocation.dto';
import { BalanceType } from '../../entities/ar-unallocated-balance.entity';

@Injectable()
export class ReceiptAllocationService {
  private readonly logger = new Logger(ReceiptAllocationService.name);

  constructor(
    private readonly allocationRepo: ARReceiptAllocationRepository,
    private readonly unallocatedRepo: ARUnallocatedBalanceRepository,
    private readonly invoiceRepo: ARInvoiceStateRepository,
    private readonly debtorRepo: ARDebtorAccountRepository,
  ) {}

  async performAllocation(
    receipt: any,
    dto: CreateReceiptDto,
    qr: QueryRunner,
  ): Promise<{ allocated: number; unallocated: number }> {
    let remaining = Number(receipt.receipt_amount);
    let totalAllocated = 0;

    // Allocate to specific invoices
    if (dto.invoice_ids?.length) {
      for (const invoiceId of dto.invoice_ids) {
        if (remaining <= 0) break;

        const invoice = await this.invoiceRepo.findByIdOrSourceId(invoiceId, qr);
        if (!invoice) continue;

        const allocAmount = Math.min(remaining, Number(invoice.outstanding_amount));

        await this.allocationRepo.createAllocation({
          receipt_id: receipt.receipt_id,
          invoice_state_id: invoice.invoice_state_id,
          allocated_amount: allocAmount,
          fiscal_period_id: receipt.fiscal_period_id,
        }, qr);

        await this.invoiceRepo.applyPayment(invoice.invoice_state_id, allocAmount, qr);

        remaining -= allocAmount;
        totalAllocated += allocAmount;
      }
    }

    // Remaining amount goes to unallocated / on-account / advance
    if (remaining > 0 || !dto.invoice_ids?.length) {
      const balanceType: BalanceType = dto.payment_type === BalanceType.ADVANCE
        ? BalanceType.ADVANCE
        : BalanceType.ON_ACCOUNT;

      await this.unallocatedRepo.create({
        client_id: receipt.client_id,
        company_key: receipt.company_key,
        source_receipt_id: receipt.receipt_id,
        amount: remaining,
        balance_type: balanceType,
      }, qr);
    }

    await this.debtorRepo.recomputeSummary(receipt.client_id, receipt.company_key, qr);

    return { allocated: totalAllocated, unallocated: remaining };
  }

  async allocate(receiptId: number, dto: ReceiptAllocateDto, allocatedBy: string) {
    // For manual allocation after confirmation
    // ...
  }
}