// src/modules/accounting/ar/services/receipt-validation.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ARCustomerRepository } from '../repositories/ar-customer.repository';
import { ARBankRepository } from '../repositories/ar-bank.repository';
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class ReceiptValidationService {
  constructor(
    private readonly customerRepo: ARCustomerRepository,
    private readonly bankRepo: ARBankRepository,
    private readonly invoiceStateRepo: ARInvoiceStateRepository,
    private readonly fiscalPeriodService: FiscalPeriodService,

    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
  ) {}

  async validateCreate(dto: CreateReceiptDto, queryRunner?: QueryRunner): Promise<void> {
    await this.validateReceipt(dto, queryRunner);
  }

  async validateReceipt(dto: CreateReceiptDto, queryRunner?: QueryRunner): Promise<void> {
    // company_key validation intentionally removed. It is optional,
    // never required, never used as an authorization/rejection gate.
    // Matches current Python implementation.

    // 1. Validate Amount
    this.validateReceiptAmount(dto.amount);

    // 2. Validate Customer
    await this.validateCustomer(dto.customer_id, queryRunner);

    // 3. Resolve the posting ledger from the selected ledger account.
    // Payment mode is descriptive only; it must never resolve a GL account.
    const isCash = String(dto.receipt_mode ?? '').trim().toUpperCase() === 'CASH';
    if (isCash) {
      dto.ledger_account_id = await this.bankRepo.resolveCashLedgerId(
        dto.ledger_account_id ? Number(dto.ledger_account_id) : undefined,
      );
      dto.bank_id = undefined;
      dto.bank_name = undefined;
    } else {
      const ledgerAccountId = Number(dto.ledger_account_id);
      if (!Number.isInteger(ledgerAccountId) || ledgerAccountId <= 0) {
        throw new BadRequestException('Select a mapped bank ledger for non-cash receipts.');
      }

      const mappedLedgers = await this.bankRepo.getMappedBanks();
      const selectedLedger = mappedLedgers.find(
        (bank: any) => Number(bank.ledger_account_id) === ledgerAccountId,
      );
      if (!selectedLedger) {
        throw new NotFoundException(
          `Selected ledger ${ledgerAccountId} is not an active mapped bank ledger.`,
        );
      }

      // Derive bank metadata from the trusted mapping, not from the client payload.
      dto.bank_id = Number(selectedLedger.bank_id);
      dto.bank_name = selectedLedger.bank_name;
    }

    // 4. Validate Fiscal Period
    await this.validateFiscalPeriod(dto.receipt_date, dto.company_key);

    // 6. Validate Invoice Allocations (if AGAINST_INVOICE)
    if (dto.receipt_type === 'AGAINST_INVOICE' && dto.allocations?.length) {
      await this.validateInvoicesAndAllocations(dto, queryRunner);
    }
  }

  private validateReceiptAmount(amount: number): void {
    if (amount <= 0 || Number.isNaN(amount) || !Number.isFinite(amount)) {
      throw new BadRequestException('Receipt amount must be a finite number greater than zero.');
    }
  }

  private async validateCustomer(customerId: string | number, queryRunner?: QueryRunner): Promise<void> {
    try {
      await this.customerRepo.getCustomerDetail(Number(customerId));
    } catch (e: any) {
      throw new NotFoundException(`Customer with ID ${customerId} not found.`);
    }
  }

  // companyKey no longer used for lookup/authorization — retained as a
  // pass-through parameter only in case fiscal period logic later wants
  // it, but it must never gate this validation.
  private async validateFiscalPeriod(receiptDate: string | Date, companyKey?: string): Promise<void> {
    const date = typeof receiptDate === 'string' ? new Date(receiptDate) : receiptDate;
    const period = await this.fiscalPeriodService.getFiscalPeriodForDate(date);
    if (!period) {
      throw new BadRequestException(`Receipt date ${receiptDate} does not belong to an active fiscal period.`);
    }
    if ((period as any).locked) {
      throw new BadRequestException(`Fiscal period for date ${receiptDate} is locked.`);
    }
  }

  
  private async validateInvoicesAndAllocations(
    dto: CreateReceiptDto,
    queryRunner?: QueryRunner,
  ): Promise<void> {
    let totalAllocated = 0;

    for (const alloc of dto.allocations || []) {
      const invoiceId = Number(alloc.invoice_id);

      // First check the Accounts DB.
      const invoiceState =
        await this.invoiceStateRepo.findByIdOrSourceId(
          invoiceId,
          queryRunner,
        );

      let clientId: number;
      let outstandingAmount: number;
      let currencyCode: string;
      let isCancelled = false;

      if (invoiceState) {
        clientId = Number(invoiceState.client_id);
        outstandingAmount = Number(invoiceState.outstanding_amount);
        currencyCode = invoiceState.currency_code;
        isCancelled = Boolean((invoiceState as any).is_cancelled);
      } else {
        // Fallback: invoice may exist in Sales DB but not yet
        // have an AR invoice state record.
        const salesRows = await this.salesDataSource.query(
          `
          SELECT
            sales_inv_id,
            client_id,
            (COALESCE(final_total, 0) + COALESCE(tax_amount, 0)) AS invoice_amount,
            COALESCE(received_amount, 0) AS received_amount,
            COALESCE(payment_status, 'UNPAID') AS payment_status,
            approval_status
          FROM sales_head
          WHERE sales_inv_id = ?
            AND approval_status IN ('Approved', 'APPROVED')
          LIMIT 1
          `,
          [invoiceId],
        );

        const salesInvoice = salesRows?.[0];

        if (!salesInvoice) {
          throw new NotFoundException(
            `Invoice with ID ${invoiceId} does not exist in AR Records or Sales Records.`,
          );
        }

        clientId = Number(salesInvoice.client_id);

        outstandingAmount = Math.max(
          0,
          Number(salesInvoice.invoice_amount) -
            Number(salesInvoice.received_amount),
        );

        // Customer invoice response currently uses BIF.
        currencyCode = 'BIF';

        if (
          ['CANCELLED', 'CANCELED'].includes(
            String(salesInvoice.payment_status).toUpperCase(),
          )
        ) {
          isCancelled = true;
        }
      }

      // Customer ownership validation.
      const customerId = Number(dto.customer_id ?? dto.client_id);

      if (clientId !== customerId) {
        throw new BadRequestException(
          `Invoice ${invoiceId} does not belong to Customer ${customerId}.`,
        );
      }

      if (isCancelled) {
        throw new BadRequestException(
          `Invoice ${invoiceId} is marked as cancelled.`,
        );
      }

      if (outstandingAmount <= 0) {
        throw new BadRequestException(
          `Invoice ${invoiceId} is already completely settled.`,
        );
      }

      if (Number(alloc.amount) <= 0) {
        throw new BadRequestException(
          `Allocation amount for invoice ${invoiceId} must be greater than zero.`,
        );
      }

      if (Number(alloc.amount) > outstandingAmount) {
        throw new BadRequestException(
          `Allocation amount ${alloc.amount} exceeds outstanding balance ${outstandingAmount} for invoice ${invoiceId}.`,
        );
      }

      if (
        dto.currency_code &&
        currencyCode !== dto.currency_code
      ) {
        throw new BadRequestException(
          `Currency mismatch. Receipt: ${dto.currency_code}, Invoice: ${currencyCode}`,
        );
      }

      totalAllocated += Number(alloc.amount);
    }

    if (totalAllocated > Number(dto.amount)) {
      throw new BadRequestException(
        `Total allocated allocation lines (${totalAllocated}) cannot exceed total receipt payment amount (${dto.amount}).`,
      );
    }
  }
}