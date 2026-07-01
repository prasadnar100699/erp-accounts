// src/modules/accounting/ar/services/receipt-validation.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ARCustomerRepository } from '../repositories/ar-customer.repository';
import { PaymentModeRepository } from '../../payment-mode/repositories/payment-mode.repository';
import { ARBankRepository } from '../repositories/ar-bank.repository';
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { QueryRunner } from 'typeorm';

@Injectable()
export class ReceiptValidationService {
  constructor(
    private readonly customerRepo: ARCustomerRepository,
    private readonly paymentModeRepo: PaymentModeRepository,
    private readonly bankRepo: ARBankRepository,
    private readonly invoiceStateRepo: ARInvoiceStateRepository,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async validateReceipt(dto: CreateReceiptDto, queryRunner?: QueryRunner): Promise<void> {
    // company_key validation intentionally removed. It is optional,
    // never required, never used as an authorization/rejection gate.
    // Matches current Python implementation.

    // 1. Validate Amount
    this.validateReceiptAmount(dto.amount);

    // 2. Validate Customer
    await this.validateCustomer(dto.customer_id, queryRunner);

    // 3. Validate Payment Mode & Attributes
    const paymentMode = await this.validatePaymentMode(dto.payment_mode_id, queryRunner);
    this.validateReceiptMode(paymentMode.name, dto.payment_details);

    // 4. Validate Bank Mapping (if applicable)
    if (['BANK', 'CHEQUE', 'DD', 'TRANSFER', 'BANK_TRANSFER'].includes(paymentMode.name)) {
      await this.validateBank(dto.bank_account_id, queryRunner);
    }

    // 5. Validate Fiscal Period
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

  private async validatePaymentMode(paymentModeId: string | number, queryRunner?: QueryRunner) {
    const modes = await this.paymentModeRepo.findActive();
    const mode = modes.find((m: any) => m.id === paymentModeId || m.name === paymentModeId || String(m.name) === String(paymentModeId));
    if (!mode) throw new NotFoundException(`Payment Mode ${paymentModeId} not found.`);
    if (mode.isActive === false) throw new BadRequestException(`Payment Mode ${mode.name} is inactive.`);
    if (!mode.ledgerAccountId && !mode.ledgerAccount) {
      throw new BadRequestException(`Payment Mode ${mode.name} is missing a Ledger Account mapping.`);
    }
    return mode;
  }

  private validateReceiptMode(modeCode: string, details: any): void {
    if (!details) {
      if (modeCode !== 'CASH') {
        throw new BadRequestException(`Payment details are mandatory for payment mode: ${modeCode}`);
      }
      return;
    }

    switch (modeCode) {
      case 'CHEQUE':
        if (!details.cheque_number || !details.cheque_date) {
          throw new BadRequestException('Cheque number and cheque date are mandatory.');
        }
        break;
      case 'UPI':
        if (!details.upi_id && !details.transaction_number) {
          throw new BadRequestException('UPI Transaction details or ID are mandatory.');
        }
        break;
      case 'TRANSFER':
      case 'BANK':
        if (!details.transaction_number && !details.reference_number) {
          throw new BadRequestException('Bank transaction reference number is mandatory.');
        }
        break;
      case 'DD':
        if (!details.dd_number) {
          throw new BadRequestException('Demand Draft (DD) number is mandatory.');
        }
        break;
      case 'CASH':
        if (details.cheque_number || details.dd_number) {
          throw new BadRequestException('Cash transactions cannot contain banking instrument data.');
        }
        break;
    }
  }

  private async validateBank(bankAccountId?: string | number, queryRunner?: QueryRunner): Promise<void> {
    if (!bankAccountId) {
      throw new BadRequestException('Bank account selection is required for non-cash transaction channels.');
    }
    const mapped = await this.bankRepo.getMappedBanks();
    const bankMapped = mapped.find((b: any) => String(b.bank_id) === String(bankAccountId));
    if (!bankMapped) {
      throw new NotFoundException(`Bank Account Mapping not found for ID: ${bankAccountId}`);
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

  private async validateInvoicesAndAllocations(dto: CreateReceiptDto, queryRunner?: QueryRunner): Promise<void> {
    let totalAllocated = 0;

    for (const alloc of dto.allocations || []) {
      const invoiceState = await this.invoiceStateRepo.findByInvoice(Number(alloc.invoice_id), queryRunner);
      if (!invoiceState) {
        throw new NotFoundException(`Invoice with ID ${alloc.invoice_id} does not exist in AR Records.`);
      }
      if (Number(invoiceState.client_id) !== Number(dto.customer_id ?? dto.client_id)) {
        throw new BadRequestException(`Invoice ${alloc.invoice_id} does not belong to Customer ${dto.customer_id ?? dto.client_id}.`);
      }
      if ((invoiceState as any).is_cancelled) {
        throw new BadRequestException(`Invoice ${alloc.invoice_id} is marked as cancelled.`);
      }
      if (Number(invoiceState.outstanding_amount) <= 0) {
        throw new BadRequestException(`Invoice ${alloc.invoice_id} is already completely settled.`);
      }
      if (alloc.amount > Number(invoiceState.outstanding_amount)) {
        throw new BadRequestException(`Allocation amount ${alloc.amount} exceeds outstanding balance ${invoiceState.outstanding_amount} for invoice ${alloc.invoice_id}.`);
      }
      if (dto.currency_code && invoiceState.currency_code !== dto.currency_code) {
        throw new BadRequestException(`Currency mismatch. Receipt: ${dto.currency_code}, Invoice: ${invoiceState.currency_code}`);
      }

      totalAllocated += alloc.amount;
    }

    if (totalAllocated > dto.amount) {
      throw new BadRequestException(`Total allocated allocation lines (${totalAllocated}) cannot exceed total receipt payment amount (${dto.amount}).`);
    }
  }
}