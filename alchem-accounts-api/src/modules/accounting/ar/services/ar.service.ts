// src/modules/accounting/ar/services/ar.service.ts
import { Injectable, Logger, NotFoundException, Inject, forwardRef, BadRequestException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
// Repositories
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../repositories/ar-debtor-account.repository';
import { ARCustomerRepository } from '../repositories/ar-customer.repository';
import { ARBankRepository } from '../repositories/ar-bank.repository';
import { ARReceiptRepository } from '../repositories/ar-receipt.repository';
import { ARReceiptAllocationRepository } from '../repositories/ar-receipt-allocation.repository';
import { ARReceiptPaymentDetailRepository } from '../repositories/ar-receipt-payment-detail.repository';
import { ARUnallocatedBalanceRepository } from '../repositories/ar-unallocated-balance.repository';
import { ARAuditRepository } from '../repositories/ar-audit.repository';
import { ARManualAdjustmentRepository } from '../repositories/ar-manual-adjustment.repository';
import { ARLedgerRepository } from '../repositories/ar-ledger.repository';
import { ManualAdjustmentDto, AdjustmentFromType } from '../dto/manual-adjustment.dto';
import { PostingResult } from '../../posting/interfaces/posting-result.interface';
import { PaymentModeRepository } from '../../payment-mode/repositories/payment-mode.repository';
// Add the  Entities
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { ARUnallocatedBalance } from '../../entities/ar-unallocated-balance.entity';


// Supporting Services
import { ReceiptAllocationService } from './receipt-allocation.service';
import { ReceiptPaymentService } from './receipt-payment.service';
import { ReceiptAuditService } from './receipt-audit.service';

// DTOs
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ConfirmReceiptDto } from '../dto/confirm-receipt.dto';
import { ReceiptAllocateDto } from '../dto/receipt-allocation.dto';
import { ReceiptResponseDto } from '../dto/receipt-response.dto';
import { ARCustomerQueryDto } from '../dto/ar-customer-query.dto';
import { PaginatedARCustomersResponse } from '../dto/ar-customer-response.dto';
import { ARCustomerDetailResponseDto } from '../dto/ar-customer-detail-response.dto';

import { ARReceipt, ReceiptStatus } from '../../entities/ar-receipt.entity';
import { VoucherNumberService } from '../../voucher/services/voucher-number.service';

@Injectable()
export class ARService {
  private readonly logger = new Logger(ARService.name);

  constructor(
    private readonly dataSource: DataSource,

    // Existing
    private readonly invoiceStateRepository: ARInvoiceStateRepository,
    private readonly debtorRepository: ARDebtorAccountRepository,
    private readonly customerRepository: ARCustomerRepository,
    private readonly bankRepository: ARBankRepository,

    // Receipt Repositories
    private readonly receiptRepo: ARReceiptRepository,
    private readonly allocationRepo: ARReceiptAllocationRepository,
    private readonly paymentDetailRepo: ARReceiptPaymentDetailRepository,
    private readonly unallocatedRepo: ARUnallocatedBalanceRepository,
    private readonly auditRepo: ARAuditRepository,

    // Additional Repositories (if you have them)
    private readonly manualAdjustmentRepo: ARManualAdjustmentRepository,
    private readonly ledgerRepo: ARLedgerRepository,

    // Supporting Services
    private readonly receiptAllocationService: ReceiptAllocationService,
    private readonly receiptPaymentService: ReceiptPaymentService,
    private readonly receiptAuditService: ReceiptAuditService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly voucherNumberService: VoucherNumberService,
    private readonly paymentModeRepository: PaymentModeRepository,

    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,

    // Posting - Use forwardRef to avoid circular dependency
    @Inject(forwardRef(() => EventPostingService))
    private readonly eventPostingService: EventPostingService,
  ) {}

  // ====================== EXISTING METHODS ======================

  async initializeInvoice(
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
    this.logger.log(`Initializing Accounts Receivable for Invoice ${context.reference_no}`);

    await this.invoiceStateRepository.createInvoiceState(context, journalEntryId, queryRunner);
    await this.debtorRepository.updateDebtorAccount(context, queryRunner);

    this.logger.log(`AR initialized successfully for Invoice ${context.reference_no}`);
  }

  async listCustomers(dto: ARCustomerQueryDto): Promise<PaginatedARCustomersResponse> {
    this.logger.log('Executing multi-database aggregate extraction query pipeline.');
    return this.customerRepository.listCustomers(dto);
  }

  async getCustomerDetail(
    clientId: number,
    fiscalPeriodId?: number,
  ): Promise<ARCustomerDetailResponseDto> {
    this.logger.log(`Extracting customer detail for client: ${clientId}`);
    const detailedView = await this.customerRepository.getCustomerDetail(clientId, fiscalPeriodId);

    if (!detailedView) {
      throw new NotFoundException(`Customer record with identity ${clientId} was not found.`);
    }
    return detailedView;
  }

  async getMappedBanks() {
    return this.bankRepository.getMappedBanks();
  }

  async createReceipt(dto: CreateReceiptDto): Promise<any> {
    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let receipt: ARReceipt;

    try {
      const receiptDate = new Date(dto.receipt_date);
      const voucherType =
          dto.receipt_mode === 'CASH'
              ? 'CASH_RECEIPT'
              : 'BANK_RECEIPT';

      const receiptNo =
          await this.voucherNumberService.generateVoucherNumber(
              voucherType,
              receiptDate,
          );
      const isImmediate = ARService.IMMEDIATE_POST_MODES.has(
        dto.receipt_mode.toUpperCase().trim()
      );

      const fiscalPeriodId = await this.resolveFiscalPeriodId(receiptDate);

      const receiptData: Partial<ARReceipt> = {
        client_id: dto.client_id,
        company_key: dto.company_key || 'ABC',
        receipt_date: receiptDate,
        receipt_no: receiptNo,
        receipt_amount: dto.receipt_amount,
        receipt_mode: dto.receipt_mode,
        bank_id: dto.bank_id,
        bank_name: dto.bank_name,
        bank_reference: dto.bank_reference,
        remarks: dto.remarks,
        created_by: dto.created_by || 'system',
        receipt_status: isImmediate ? ReceiptStatus.RECEIPT_CONFIRMED : ReceiptStatus.RECEIPT_CREATED,
        snapshot_locked: isImmediate,
        fiscal_period_id: fiscalPeriodId,
      };

      receipt = await this.receiptRepo.createReceipt(receiptData, queryRunner);

      // Payment Detail
      await this.receiptPaymentService.createPaymentDetail(receipt.receipt_id, dto, queryRunner);

      // Allocation Logic
      const allocationResult = await this.receiptAllocationService.performAllocation(
        receipt,
        dto,
        queryRunner,
      );

      // Audit Log
      await this.receiptAuditService.logReceiptCreated(
        receipt.receipt_id,
        dto.created_by || 'system',
        queryRunner,
      );

      // Immediate GL Posting for CASH
      if (isImmediate) {
        const postingResult = await this.postReceiptToGL(receipt, dto, queryRunner);  // ← PASS IT
        if (!postingResult?.journalEntryId) {
          throw new Error(
            `GL posting failed for receipt ${receipt.receipt_no}: ${postingResult?.errors?.join(', ') ?? 'no journal entry returned'}`,
          );
        }
      }

      await queryRunner.commitTransaction();

      return {
        success: true,
        receipt_id: receipt.receipt_id,
        receipt_no: receiptNo,
        status: receipt.receipt_status,
        allocated: allocationResult.allocated,
        unallocated: allocationResult.unallocated,
        message: `Receipt ${receiptNo} created successfully`,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Receipt creation failed: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async postReceiptToGL(receipt: ARReceipt, dto: CreateReceiptDto, qr: QueryRunner) {
    const debitAccountId = await this.resolveDebitAccountId(dto.receipt_mode, dto.bank_id);

    const context: PostingContext = {
      reference_id: receipt.receipt_id,
      reference_no: receipt.receipt_no,
      receipt_date: receipt.receipt_date,
      receipt_amount: receipt.receipt_amount,
      payment_mode: dto.receipt_mode,
      debit_account_id: debitAccountId,
      bank_id: dto.bank_id,
      client_id: receipt.client_id,
      company_id: Number(receipt.company_key) || 1,     // ← Ensure company_id
      company_key: receipt.company_key,
      currency: receipt.currency_code || 'USD',         // ← Fix currency
      exchange_rate: receipt.exchange_rate || 1,
      fiscal_period_id: receipt.fiscal_period_id,
      description: dto.remarks,
      narration: dto.remarks,
    };

    return this.eventPostingService.postEvent('CUSTOMER_PAYMENT', context, qr);
  }

  private async resolveDefaultCashAccountId(): Promise<number> {
    // TODO: Make configurable via Payment Mode / System Settings
    // For now returning a placeholder — update with real default cash COA ID
    return 1; // Replace with actual default cash account ID from COA
  }

  async markReceiptPosted(
    receiptId: number,
    journalEntryId: number,
    qr: QueryRunner,
  ): Promise<void> {
    await this.receiptRepo.updateJournalEntry(receiptId, journalEntryId, qr);
  }

  async confirmReceipt(
    receiptId: number,
    dto: ConfirmReceiptDto,
    confirmedBy: string,
  ): Promise<any> {
    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const receipt = await queryRunner.manager
        .createQueryBuilder(ARReceipt, 'r')
        .setLock('pessimistic_write')
        .where('r.receipt_id = :id', { id: receiptId })
        .getOne();

      if (!receipt) {
        throw new NotFoundException(`Receipt ${receiptId} not found`);
      }

      if (receipt.receipt_status !== ReceiptStatus.RECEIPT_CREATED) {
        throw new BadRequestException(
          `Only RECEIPT_CREATED can be confirmed, current status: ${receipt.receipt_status}`,
        );
      }

      // Allocation already happened at creation time — confirm only
      // transitions status and posts GL. Do NOT re-run performAllocation here.

      const context: PostingContext = {
        client_id: receipt.client_id,
        company_key: receipt.company_key || 'ABC',
        receipt_amount: receipt.receipt_amount,
        reference_id: receipt.receipt_id,
        reference_no: receipt.receipt_no,
        date: receipt.receipt_date,
        narration: `Receipt ${receipt.receipt_no} - ${receipt.receipt_mode} (Confirmed)`,
        payment_mode: receipt.receipt_mode,
        fiscal_period_id: receipt.fiscal_period_id,
      };

      // Post to GL and capture posting result
      const postingResult = await this.eventPostingService.postEvent(
        'CUSTOMER_PAYMENT', 
        context
      );

      if (!postingResult?.journalEntryId) {
        throw new Error(
          `Posting engine failed to return a journal entry ID for receipt ${receipt.receipt_no}`,
        );
      }

      receipt.gl_journal_entry_id = postingResult.journalEntryId;
      receipt.receipt_status = ReceiptStatus.RECEIPT_CONFIRMED;
      receipt.snapshot_locked = true;
      receipt.confirmed_by = confirmedBy;
      receipt.confirmed_at = new Date();

      await queryRunner.manager.save(ARReceipt, receipt);

      await this.receiptAuditService.logReceiptConfirmed(receiptId, confirmedBy, queryRunner);

      await queryRunner.commitTransaction();

      return {
        success: true,
        receipt_id: receipt.receipt_id,
        receipt_no: receipt.receipt_no,
        status: receipt.receipt_status,
        journal_entry_id: postingResult.journalEntryId,
        message: `Receipt ${receipt.receipt_no} confirmed and posted to GL`,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Confirm receipt failed: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async allocateReceipt(receiptId: number, dto: ReceiptAllocateDto, allocatedBy: string) {
    return this.receiptAllocationService.allocate(receiptId, dto, allocatedBy);
  }

  async getReceipt(receiptId: number): Promise<ReceiptResponseDto> {
    const receipt = await this.receiptRepo.findById(receiptId);
    if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
    return ReceiptResponseDto.fromEntity(receipt);
  }

  async listReceipts(filters: any) {
    const page = Number(filters.page) || 1;
    const limit = Math.min(Number(filters.limit) || 20, 100);
    const skip = (page - 1) * limit;

    let status: ReceiptStatus | undefined;
    if (filters.status) {
      const candidate = String(filters.status).toUpperCase();
      if (!Object.values(ReceiptStatus).includes(candidate as ReceiptStatus)) {
        throw new BadRequestException('Invalid status');
      }
      status = candidate as ReceiptStatus;
    }

    const { data: receipts, total } = await this.receiptRepo.listReceipts({
      client_id: filters.client_id ? Number(filters.client_id) : undefined,
      status,
      date_from: filters.date_from,
      date_to: filters.date_to,
      fiscal_period_id: filters.fiscal_period_id ? Number(filters.fiscal_period_id) : undefined,
      skip,
      limit,
    });

    // Enhance each receipt with computed allocation/payment_type/client_name,
    // matching Python's list_receipts_enhanced
    const enhanced = await Promise.all(
      receipts.map(async (receipt) => {
        const allocations = await this.allocationRepo.findByReceipt(receipt.receipt_id);
        const allocatedAmount = allocations.reduce(
          (sum, a) => sum + Number(a.allocated_amount),
          0,
        );

        let paymentType = 'ON_ACCOUNT';
        if (allocatedAmount > 0) {
          paymentType = 'AGAINST_INVOICE';
        } else {
          const unalloc = await this.unallocatedRepo.findByReceiptId(receipt.receipt_id);
          if (unalloc?.balance_type) {
            paymentType = unalloc.balance_type;
          }
        }

        // best-effort client name lookup; falls back gracefully if customer repo has nothing
        let clientName = `Client #${receipt.client_id}`;
        try {
          const detail = await this.customerRepository.getCustomerDetail(receipt.client_id);
          if (detail?.debtor?.name) clientName = detail.debtor.name;
        } catch {
          // swallow — name is cosmetic, not worth failing the list for
        }

        return {
          receipt_id: receipt.receipt_id,
          receipt_no: receipt.receipt_no,
          receipt_date: receipt.receipt_date,
          client_id: receipt.client_id,
          client_name: clientName,
          receipt_amount: Number(receipt.receipt_amount),
          allocated_amount: allocatedAmount,
          unallocated_amount: Number(receipt.receipt_amount) - allocatedAmount,
          receipt_mode: receipt.receipt_mode,
          payment_type: paymentType,
          receipt_status: receipt.receipt_status,
          bank_reference: receipt.bank_reference,
          bank_name: receipt.bank_name,
          remarks: receipt.remarks,
          created_by: receipt.created_by,
        };
      }),
    );

    return {
      data: enhanced,
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
      has_next: page * limit < total,
      has_prev: page > 1,
    };
  }

  private static readonly DEFAULT_COMPANY_KEY = 'ABC'; // write-only placeholder; never used in lookups/filters

  async manualAdjustOnAccountToInvoice(
    dto: ManualAdjustmentDto,
    performedBy: string,
  ): Promise<any> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const adjustAmount = Number(dto.amount);
      if (adjustAmount <= 0) {
        throw new BadRequestException('Adjustment amount must be positive');
      }

      // Lock debtor account — lookup by client_id only, no company_key filter
      const debtor = await queryRunner.manager
        .createQueryBuilder(ARDebtorAccount, 'd')
        .setLock('pessimistic_write')
        .where('d.client_id = :clientId', { clientId: dto.client_id })
        .getOne();

      if (!debtor) {
        throw new NotFoundException(`Debtor account for client ${dto.client_id} not found`);
      }

      const available =
        dto.from_type === AdjustmentFromType.ADVANCE
          ? Number(debtor.advance_amount)
          : Number(debtor.on_account_amount);

      if (adjustAmount > available) {
        throw new BadRequestException(
          `Insufficient balance. Only ${available.toFixed(2)} available in ${dto.from_type}`,
        );
      }

      // Lock invoice — lookup by invoice_state_id + client_id only
      const invoice = await queryRunner.manager
        .createQueryBuilder(ARInvoiceState, 'inv')
        .setLock('pessimistic_write')
        .where('inv.invoice_state_id = :id', { id: dto.invoice_state_id })
        .andWhere('inv.client_id = :clientId', { clientId: dto.client_id })
        .getOne();

      if (!invoice) {
        throw new NotFoundException(`Invoice ${dto.invoice_state_id} not found`);
      }
      if (Number(invoice.outstanding_amount) <= 0) {
        throw new BadRequestException('Invoice is already fully paid');
      }

      const applyAmount = Math.min(adjustAmount, Number(invoice.outstanding_amount));

      // Update invoice state
      invoice.received_amount = Number(invoice.received_amount || 0) + applyAmount;
      invoice.outstanding_amount = Math.max(0, Number(invoice.outstanding_amount) - applyAmount);
      invoice.payment_status =
        invoice.outstanding_amount <= 0.01
          ? 'PAID'
          : invoice.received_amount > 0
          ? 'PARTIALLY_PAID'
          : 'UNPAID';
      (invoice as any).last_receipt_date = new Date();

      await queryRunner.manager.save(ARInvoiceState, invoice);

      // Sync sales_head payment status (cross-DB write — same as receipt allocation path)
      if ((invoice as any).source_invoice_id) {
        await this.syncSalesHeadPaymentStatus(invoice, new Date());
      }

      // Reduce parked balance
      if (dto.from_type === AdjustmentFromType.ADVANCE) {
        debtor.advance_amount = Math.max(0, Number(debtor.advance_amount) - applyAmount);
      } else {
        debtor.on_account_amount = Math.max(0, Number(debtor.on_account_amount) - applyAmount);
      }
      await queryRunner.manager.save(ARDebtorAccount, debtor);

      // Reverse unallocated balance entry
      await queryRunner.manager.save(
        ARUnallocatedBalance,
        queryRunner.manager.create(ARUnallocatedBalance, {
          client_id: dto.client_id,
          company_key: ARService.DEFAULT_COMPANY_KEY,
          amount: -applyAmount,
          balance_type: dto.from_type,
          source_receipt_id: null,
        } as any),
      );

      // Manual adjustment record
      await this.manualAdjustmentRepo.create(
        {
          client_id: dto.client_id,
          company_key: ARService.DEFAULT_COMPANY_KEY,
          adjusted_amount: applyAmount,
          from_type: dto.from_type,
          to_invoice_state_id: dto.invoice_state_id,
          adjustment_date: new Date(),
          remarks: dto.remarks || '',
          created_by: performedBy,
        },
        queryRunner,
      );

      // AR Ledger entry
      await this.ledgerRepo.createEntry(
        {
          client_id: dto.client_id,
          company_key: ARService.DEFAULT_COMPANY_KEY,
          entry_date: new Date(),
          debit: 0,
          credit: applyAmount,
          source_type: 'ADJUSTMENT' as any,
          source_id: dto.invoice_state_id,
          particulars: `Adj from ${dto.from_type} to invoice`,
          description: dto.remarks || `Adjusted ${applyAmount} from ${dto.from_type}`,
        },
        queryRunner,
      );

      await queryRunner.commitTransaction();

      return {
        status: 'success',
        adjusted_amount: applyAmount,
        invoice_no: (invoice as any).invoice_no,
        invoice_payment_status: invoice.payment_status,
        invoice_received_amount: Number(invoice.received_amount),
        new_outstanding: Number(invoice.outstanding_amount),
        new_on_account_amount: Number(debtor.on_account_amount),
        new_advance_amount: Number(debtor.advance_amount),
        message: `Successfully adjusted ${applyAmount.toFixed(2)} from ${dto.from_type} to invoice`,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Manual adjustment failed: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async syncSalesHeadPaymentStatus(invoice: ARInvoiceState, executionDate: Date): Promise<void> {
    try {
      const salesPaymentStatus =
        invoice.payment_status === 'PAID'
          ? 'PAID'
          : invoice.payment_status === 'PARTIALLY_PAID'
          ? 'PARTIAL_PAID'
          : 'UNPAID';

      await this.salesDataSource.query(   // ← use salesDataSource, not this.dataSource
        `UPDATE sales_head
        SET received_amount = ?,
            payment_status = ?,
            payment_date = ?,
            payment_completed_date = CASE WHEN ? = 'PAID' THEN CURDATE() ELSE payment_completed_date END
        WHERE sales_inv_id = ?`,
        [
          Number(invoice.received_amount || 0),
          salesPaymentStatus,
          executionDate,
          salesPaymentStatus,
          invoice.source_invoice_id,
        ],
      );

      this.logger.log(
        `[SALES SYNC] source_invoice_id=${invoice.source_invoice_id} status=${salesPaymentStatus} received=${invoice.received_amount}`,
      );
    } catch (error) {
      this.logger.warn(
        `[SALES SYNC FAILED] source_invoice_id=${invoice.source_invoice_id}: ${error.message}`,
      );
    }
  }

  async approveReceipt(receiptId: number, approvedBy: string): Promise<any> {
    const result = await this.confirmReceipt(receiptId, {} as ConfirmReceiptDto, approvedBy);
    return {
      success: true,
      receipt_no: result.receipt_no,
      status: 'RECEIPT_CONFIRMED',
      message: 'Receipt approved and posted to GL successfully',
    };
  }

  private async resolveFiscalPeriodId(targetDate: Date): Promise<number | undefined> {
    try {
      const period = await this.fiscalPeriodService.getFiscalPeriodForDate(targetDate);
      return period?.id ?? undefined;
    } catch (err) {
      this.logger.warn(`Could not resolve fiscal period for ${targetDate}: ${err.message}`);
      return undefined;
    }
  }

  private static readonly IMMEDIATE_POST_MODES = new Set(['CASH']);

  private async resolveDebitAccountId(modeName: string, bankId?: number): Promise<number> {
    const mode = modeName.toUpperCase().trim();

    if (mode === 'CASH') {
      // Use raw query to match your existing repository style
      const rows = await this.dataSource.query(
        `SELECT ledger_account_id 
        FROM payment_mode 
        WHERE name = 'CASH' AND is_active = 1 
        LIMIT 1`
      );

      if (!rows || rows.length === 0 || !rows[0].ledger_account_id) {
        throw new BadRequestException(
          'CASH payment mode is not mapped to a ledger account. Configure it in Payment Modes.'
        );
      }
      return Number(rows[0].ledger_account_id);
    }

    // Non-cash modes
    if (!bankId) {
      throw new BadRequestException(`Payment mode '${mode}' requires bank selection`);
    }

    const mapping = await this.bankRepository.getLedgerByBankId(bankId);
    if (!mapping?.ledger_account_id) {
      throw new BadRequestException(`No ledger mapping found for bank_id ${bankId}`);
    }

    return mapping.ledger_account_id;
  }
}