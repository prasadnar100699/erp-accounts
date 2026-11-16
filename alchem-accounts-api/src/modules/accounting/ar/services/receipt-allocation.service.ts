// src/modules/accounting/ar/services/receipt-allocation.service.ts
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ARReceiptAllocationRepository } from '../repositories/ar-receipt-allocation.repository';
import { ARUnallocatedBalanceRepository } from '../repositories/ar-unallocated-balance.repository';
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../repositories/ar-debtor-account.repository';
import { ARLedgerRepository } from '../repositories/ar-ledger.repository';
import { SalesRepository } from '../../sync/repositories/sales.repository';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ReceiptAllocateDto } from '../dto/receipt-allocation.dto';
import { BalanceType } from '../../entities/ar-unallocated-balance.entity';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { notCashPaymentModeSql } from '../utils/payment-mode.util';


export interface AllocationLineResult {
  invoiceStateId: number;
  sourceInvoiceId: number | null;
  allocatedAmount: number;
}

export interface AllocationResult {
  allocated: number;
  unallocated: number;
  balanceType: BalanceType | null;
  lines: AllocationLineResult[];
}

@Injectable()
export class ReceiptAllocationService {
  private readonly logger = new Logger(ReceiptAllocationService.name);

  constructor(
    private readonly allocationRepo: ARReceiptAllocationRepository,
    private readonly unallocatedRepo: ARUnallocatedBalanceRepository,
    private readonly invoiceRepo: ARInvoiceStateRepository,
    private readonly debtorRepo: ARDebtorAccountRepository,
    private readonly ledgerRepo: ARLedgerRepository,
    private readonly salesRepository: SalesRepository,
    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource, // lazy invoice lookup
  ) {}

  async performAllocation(
    receipt: any,
    dto: CreateReceiptDto,
    qr: QueryRunner,
  ): Promise<AllocationResult> {
    let remaining = Number(receipt.receipt_amount);
    let totalAllocated = 0;
    const lines: AllocationLineResult[] = [];

    // Prefer explicit allocations[] (per-invoice amounts from the UI);
    // fall back to invoice_ids[] (sequential, legacy).
    const requested: { id: number; amount?: number }[] = dto.allocations?.length
      ? dto.allocations.map((a) => ({
          id: Number(a.invoice_id),
          amount: Number(a.allocated_amount),
        }))
      : (dto.invoice_ids ?? []).map((id) => ({ id: Number(id) }));

    for (const req of requested) {
      if (remaining <= 0) break;

      // Lazily create the invoice state if it hasn't been synced yet,
      // matching Python's _get_or_create_invoice_states().
      let invoice = await this.invoiceRepo.findByIdOrSourceId(req.id, qr);
      if (!invoice) {
        invoice = await this.lazyCreateInvoiceState(req.id, receipt.client_id, receipt.company_key, qr);
        if (!invoice) {
          this.logger.warn(
            `[ALLOCATION] Could not find or create invoice ${req.id} for receipt ${receipt.receipt_id}; skipping.`,
          );
          continue;
        }
      }

      const cap = Math.min(remaining, Number(invoice.outstanding_amount));
      const allocAmount = req.amount !== undefined ? Math.min(req.amount, cap) : cap;
      if (allocAmount <= 0) continue;

      await this.allocationRepo.createAllocation({
        receipt_id: receipt.receipt_id,
        invoice_state_id: invoice.invoice_state_id,
        allocated_amount: allocAmount,
        fiscal_period_id: receipt.fiscal_period_id,
      } as any, qr);

      await this.invoiceRepo.applyPayment(invoice.invoice_state_id, allocAmount, qr);

      lines.push({
        invoiceStateId: invoice.invoice_state_id,
        sourceInvoiceId: (invoice as any).source_invoice_id ?? null,
        allocatedAmount: allocAmount,
      });

      remaining -= allocAmount;
      totalAllocated += allocAmount;

      // Sync sales_head (external Sales DB) at creation time, best-effort.
      if ((invoice as any).source_invoice_id) {
        await this.syncSalesHeadBestEffort(
          Number((invoice as any).source_invoice_id),
          allocAmount,
          qr,
        );
      }
    }

    // Remaining amount goes to unallocated / on-account / advance.
    let balanceType: BalanceType | null = null;
    if (remaining > 0 || requested.length === 0) {
      balanceType = dto.payment_type === BalanceType.ADVANCE
        ? BalanceType.ADVANCE
        : BalanceType.ON_ACCOUNT;

      await this.unallocatedRepo.create({
        client_id: receipt.client_id,
        company_key: receipt.company_key, // pass through as-is; may be undefined
        source_receipt_id: receipt.receipt_id,
        amount: remaining,
        balance_type: balanceType,
      } as any, qr);
    }

    // AR Ledger — always write one row per receipt at creation time.
    await this.ledgerRepo.createEntry(
      {
        client_id: receipt.client_id,
        company_key: receipt.company_key,
        entry_date: receipt.receipt_date || new Date(),
        debit: 0,
        credit: Number(receipt.receipt_amount),
        source_type: 'RECEIPT' as any,
        source_id: receipt.receipt_id,
        particulars: `Receipt ${receipt.receipt_no}`,
        description: receipt.remarks || `Received via ${receipt.receipt_mode}`,
      } as any,
      qr,
    );

    // Full debtor summary recompute — always, regardless of mode.
    await this.debtorRepo.recomputeSummary(receipt.client_id, receipt.company_key, qr);

    return { allocated: totalAllocated, unallocated: remaining, balanceType, lines };
  }

  /**
   * Best-effort sync of sales_head. Never throws — logged and swallowed,
   * exactly like ARService.syncSalesHeadForInvoiceState / Python's
   * _update_sales_invoice_payment_status.
   */
  private async syncSalesHeadBestEffort(
    sourceInvoiceId: number,
    allocatedAmount: number,
    qr: QueryRunner,
  ): Promise<void> {
    try {
      await this.salesRepository.updatePaymentStatus(sourceInvoiceId, allocatedAmount);
    } catch (error: any) {
      this.logger.warn(`[SALES SYNC FAILED] source_invoice_id=${sourceInvoiceId}: ${error.message}`);
    }
  }

  /**
   * Mirrors Python's _get_or_create_invoice_states(): if ar_invoice_state
   * doesn't have a row yet for this invoice, pull the approved invoice from
   * the Sales DB and create it on the fly so allocation can proceed instead
   * of being silently dropped.
   */
  private async lazyCreateInvoiceState(
    invoiceIdOrSourceId: number,
    clientId: number,
    companyKey: string | undefined,
    qr: QueryRunner,
  ): Promise<ARInvoiceState | null> {
    const rows = await this.salesDataSource.query(
      `SELECT sales_inv_id, sales_inv_no, invoice_date, final_amount, final_total, client_id
       FROM sales_head
       WHERE sales_inv_id = ? AND approval_status IN ('Approved', 'APPROVED')
         AND ${notCashPaymentModeSql('sales_head')}
       LIMIT 1`,
      [invoiceIdOrSourceId],
    );

    if (!rows || rows.length === 0) {
      return null;
    }

    const sale = rows[0];
    if (Number(sale.client_id) !== Number(clientId)) {
      this.logger.warn(
        `[LAZY INVOICE] Invoice ${invoiceIdOrSourceId} belongs to client ${sale.client_id}, not ${clientId}; refusing to allocate.`,
      );
      return null;
    }

    const invoiceDate = sale.invoice_date ? new Date(sale.invoice_date) : new Date();
    const finalAmount = Number(sale.final_total ?? sale.final_amount ?? 0);
    const dueDate = new Date(invoiceDate);
    dueDate.setDate(dueDate.getDate() + 30);

    const created = qr.manager.create(ARInvoiceState, {
      source_invoice_id: sale.sales_inv_id,
      invoice_no: sale.sales_inv_no || `INV-${sale.sales_inv_id}`,
      invoice_date: invoiceDate,
      due_date: dueDate,
      client_id: clientId,
      company_key: companyKey,
      invoice_amount: finalAmount,
      received_amount: 0,
      outstanding_amount: finalAmount,
      payment_status: 'UNPAID',
      currency_code: 'BIF',
      exchange_rate: 1,
      base_amount: finalAmount,
      base_outstanding: finalAmount,
      gl_posted: false,
    } as any);

    return qr.manager.save(ARInvoiceState, created);
  }

  async allocate(receiptId: number, dto: ReceiptAllocateDto, allocatedBy: string) {
    // For manual allocation after confirmation
    // ...
  }
}