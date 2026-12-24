// src/modules/accounting/ar/services/ar.service.ts
import { Injectable, Logger, NotFoundException, Inject, forwardRef, BadRequestException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
// Repositories
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository, PaymentAdjustmentType } from '../repositories/ar-debtor-account.repository';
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
import { ARAgingRepository } from '../repositories/ar-aging.repository';
import { ARCreditInvoiceRepository } from '../repositories/ar-credit-invoice.repository';

// Entities
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { ARReceiptPaymentDetail } from '../../entities/ar-receipt-payment-detail.entity';
import { ARUnallocatedBalance, BalanceType } from '../../entities/ar-unallocated-balance.entity';

// Supporting Services
import { ReceiptAllocationService, AllocationResult } from './receipt-allocation.service';
import { ReceiptPaymentService } from './receipt-payment.service';
import { ReceiptAuditService } from './receipt-audit.service';
import { StiTriggerService } from './sti-trigger.service';

// DTOs
import { CreateReceiptDto } from '../dto/create-receipt.dto';
import { ConfirmReceiptDto } from '../dto/confirm-receipt.dto';
import { ReceiptAllocateDto } from '../dto/receipt-allocation.dto';
import { ReceiptResponseDto } from '../dto/receipt-response.dto';
import { ARCustomerQueryDto } from '../dto/ar-customer-query.dto';
import { PaginatedARCustomersResponse } from '../dto/ar-customer-response.dto';
import { ARCustomerDetailResponseDto } from '../dto/ar-customer-detail-response.dto';
import { ARAgingQueryDto } from '../dto/ar-aging-query.dto';
import { ARCreditInvoiceQueryDto } from '../dto/ar-credit-invoice-query.dto';
// entities
import { ARReceipt, ReceiptStatus } from '../../entities/ar-receipt.entity';
import { VoucherNumberService } from '../../voucher/services/voucher-number.service';
import { SalesRepository } from '../../sync/repositories/sales.repository';
import { ReceiptValidationService } from './receipt-validation.service';

@Injectable()
export class ARService {
  private readonly logger = new Logger(ARService.name);

  private static readonly IMMEDIATE_POST_MODES = new Set([
    'CASH',
    'BANK_TRANSFER',
    'OV',
    'BANK',
    'WALLET',
    'UPI',
    'IBB_MPLUS',
  ]);

  constructor(
    private readonly dataSource: DataSource,

    private readonly invoiceStateRepository: ARInvoiceStateRepository,
    private readonly debtorRepository: ARDebtorAccountRepository,
    private readonly customerRepository: ARCustomerRepository,
    private readonly bankRepository: ARBankRepository,

    private readonly receiptRepo: ARReceiptRepository,
    private readonly allocationRepo: ARReceiptAllocationRepository,
    private readonly paymentDetailRepo: ARReceiptPaymentDetailRepository,
    private readonly unallocatedRepo: ARUnallocatedBalanceRepository,
    private readonly auditRepo: ARAuditRepository,

    private readonly manualAdjustmentRepo: ARManualAdjustmentRepository,
    private readonly ledgerRepo: ARLedgerRepository,

    private readonly receiptAllocationService: ReceiptAllocationService,
    private readonly receiptPaymentService: ReceiptPaymentService,
    private readonly receiptAuditService: ReceiptAuditService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly voucherNumberService: VoucherNumberService,
    private readonly paymentModeRepository: PaymentModeRepository,
    private readonly stiTriggerService: StiTriggerService,
    private readonly agingRepository: ARAgingRepository,
    private readonly receiptValidationService: ReceiptValidationService,
    private readonly creditInvoiceRepository: ARCreditInvoiceRepository,

    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
    private readonly salesRepository: SalesRepository,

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

  // ====================== RECEIPT CREATION ======================

  async createReceipt(dto: CreateReceiptDto, existingQueryRunner?: QueryRunner): Promise<any> {
    const queryRunner: QueryRunner =
      existingQueryRunner || this.dataSource.createQueryRunner();
    const isExternalTransaction = !!existingQueryRunner;
    if (!isExternalTransaction) {
      await queryRunner.connect();
      await queryRunner.startTransaction();
    }

    let receipt: ARReceipt;

    try {
      await this.receiptValidationService.validateCreate(dto, queryRunner);
      const receiptDate = new Date(dto.receipt_date);

      // ── Single source of truth for CASH vs BANK classification.
      // Everything that isn't literally CASH (BANK, BANK_TRANSFER, UPI,
      // CHEQUE, DD, TRANSFER, etc.) is treated as a bank receipt.
      const isCash = dto.receipt_mode?.toUpperCase().trim() === 'CASH';
      const voucherType = isCash ? 'CASH_RECEIPT' : 'BANK_RECEIPT';

      // Use the SAME voucherType for number generation, so the prefix
      // (CR/BR) always matches journal_entries.voucher_type.
      const receiptNo = await this.voucherNumberService.generateVoucherNumber(
        voucherType,
        receiptDate,
        queryRunner,
      );

      // Cash receipts are always posted immediately. The approval_required
      // flag applies only to non-cash payment channels; cash must never enter
      // the cashier approval queue.
      const isImmediate = isCash || (
        !dto.approval_required && ARService.IMMEDIATE_POST_MODES.has(
          dto.receipt_mode.toUpperCase().trim(),
        )
      );

      const fiscalPeriodId = await this.resolveFiscalPeriodId(receiptDate);

      // company_key is persisted exactly as supplied — no default, no cast,
      // no validation gate. If the caller omits it, it stays undefined and
      // flows through the entire workflow untouched.
      const receiptData: Partial<ARReceipt> = {
        client_id: dto.client_id,
        company_key: dto.company_key,
        receipt_date: receiptDate,
        receipt_no: receiptNo,
        receipt_amount: dto.receipt_amount,
        receipt_mode: dto.receipt_mode,
        ledger_account_id: dto.ledger_account_id,
        bank_id: dto.bank_id,
        bank_name: dto.bank_name,
        bank_reference: dto.bank_reference,
        cheque_number: dto.cheque_number,
        cheque_date: dto.cheque_date ? new Date(dto.cheque_date) : undefined,
        remarks: dto.remarks,
        created_by: dto.created_by || 'system',
        created_by_id: dto.created_by_id,
        receipt_status: isImmediate ? ReceiptStatus.RECEIPT_CONFIRMED : ReceiptStatus.RECEIPT_CREATED,
        snapshot_locked: isImmediate,
        fiscal_period_id: fiscalPeriodId,
      };

      receipt = await this.receiptRepo.createReceipt(receiptData, queryRunner);

      // Payment Detail
      await this.receiptPaymentService.createPaymentDetail(receipt.receipt_id, dto, queryRunner);

      // Allocation Logic — invoice_state balances + unallocated balance
      // rows are created here (matches Python: allocation happens at
      // creation time, not at confirmation time).
      const allocationResult = await this.receiptAllocationService.performAllocation(
        receipt,
        dto,
        queryRunner,
      );

      // Audit Log — receipt created
      await this.receiptAuditService.logReceiptCreated(
        receipt.receipt_id,
        dto.created_by || 'system',
        queryRunner,
      );

      // Audit Log — allocation (if any lines were allocated)
      if (allocationResult.lines.length > 0) {
        await this.receiptAuditService.logAllocation(
          receipt.receipt_id,
          dto.created_by || 'system',
          `Allocated ${allocationResult.allocated} across ${allocationResult.lines.length} invoice(s)`,
          queryRunner,
        );
      }

      // Immediate GL Posting for CASH — this triggers the FULL downstream
      // AR workflow via PostingEngineService.afterPosting() ->
      // ARService.completeCustomerPaymentWorkflow().
      if (isImmediate) {
        const postingResult = await this.postReceiptToGL(receipt, dto, allocationResult, queryRunner);
        if (!postingResult?.journalEntryId) {
          throw new Error(
            `GL posting failed for receipt ${receipt.receipt_no}: ${postingResult?.errors?.join(', ') ?? 'no journal entry returned'}`,
          );
        }
      }

      if (!isExternalTransaction) {
        await queryRunner.commitTransaction();
      }

      return {
        success: true,
        receipt_id: receipt.receipt_id,
        receipt_no: receiptNo,
        voucher_type: voucherType,
        status: receipt.receipt_status,
        allocated: allocationResult.allocated,
        unallocated: allocationResult.unallocated,
        message: `Receipt ${receiptNo} created successfully`,
      };
    } catch (error) {
      if (!isExternalTransaction) {
        await queryRunner.rollbackTransaction();
      }
      this.logger.error(`Receipt creation failed: ${error.message}`, error.stack);
      throw error;
    } finally {
      if (!isExternalTransaction) {
        await queryRunner.release();
      }
    }
  }

  private async postReceiptToGL(
    receipt: ARReceipt,
    dto: CreateReceiptDto,
    allocationResult: AllocationResult,
    qr: QueryRunner,
  ) {
    const debitAccountId = await this.resolveDebitAccountId(
      dto.receipt_mode,
      dto.bank_id,
      dto.ledger_account_id,
    );

    const context: PostingContext = {
      reference_id: receipt.receipt_id,
      reference_no: receipt.receipt_no,
      receipt_id: receipt.receipt_id,
      receipt_date: receipt.receipt_date,
      receipt_amount: receipt.receipt_amount,
      payment_mode: dto.receipt_mode,
      debit_account_id: debitAccountId,
      bank_id: dto.bank_id,
      client_id: receipt.client_id,
      company_key: receipt.company_key, // pass through untouched
      currency: receipt.currency_code || 'BIF',
      exchange_rate: receipt.exchange_rate || 1,
      fiscal_period_id: receipt.fiscal_period_id,
      description: dto.remarks,
      narration: dto.remarks,
      payment_type: allocationResult.balanceType ?? undefined,
      invoice_ids: allocationResult.lines.map((l) => l.invoiceStateId),
      confirmed_by: dto.created_by || 'system',
      authToken: dto.auth_token,
    };

    context.voucher_type =
      receipt.receipt_mode?.toUpperCase() === 'CASH'
        ? 'CASH_RECEIPT'
        : 'BANK_RECEIPT';

    context.voucher_number = receipt.receipt_no;

    return this.eventPostingService.postEvent(
        'CUSTOMER_PAYMENT',
        context,
        qr,
    );
  }

  async getCashLedgers() {
    return this.bankRepository.getCashLedgers();
  }

  async markReceiptPosted(
    receiptId: number,
    journalEntryId: number,
    qr: QueryRunner,
  ): Promise<void> {
    await this.receiptRepo.updateJournalEntry(receiptId, journalEntryId, qr);
  }

  // ====================== RECEIPT CONFIRMATION ======================

  async confirmReceipt(
    receiptId: number,
    dto: ConfirmReceiptDto,
    confirmedBy: string,
    authToken?: string,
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
      // transitions status and posts GL. Do NOT re-run performAllocation.
      // Fetch the allocation lines already created so the full workflow
      // context (invoice_ids, payment_type) is available downstream, same
      // as the immediate-CASH path.
      const existingAllocations = await this.allocationRepo.findByReceipt(receiptId, queryRunner);
      const unallocated = await this.unallocatedRepo.findByReceiptId(receiptId, queryRunner);

      const debitAccountId = await this.resolveDebitAccountId(
        receipt.receipt_mode,
        receipt.bank_id,
        receipt.ledger_account_id,
      );

      const context: PostingContext = {
        client_id: receipt.client_id,
        customer_id: receipt.client_id,
        company_key: receipt.company_key, // pass through untouched, never cast
        receipt_amount: receipt.receipt_amount,
        reference_id: receipt.receipt_id,
        reference_no: receipt.receipt_no,
        receipt_id: receipt.receipt_id,
        receipt_date: receipt.receipt_date,
        debit_account_id: debitAccountId,
        bank_id: receipt.bank_id,
        narration: `Receipt ${receipt.receipt_no} - ${receipt.receipt_mode} (Confirmed)`,
        payment_mode: receipt.receipt_mode,
        fiscal_period_id: receipt.fiscal_period_id,
        payment_type: unallocated?.balance_type,
        invoice_ids: existingAllocations.map((a) => a.invoice_state_id),
        confirmed_by: confirmedBy,
        authToken,
      };

      // Post to GL — afterPosting() hook runs the full AR workflow
      // (completeCustomerPaymentWorkflow) inside this same transaction.
      const postingResult = await this.eventPostingService.postEvent(
        'CUSTOMER_PAYMENT',
        context,
        queryRunner,
      );

      if (!postingResult?.journalEntryId) {
        throw new Error(
          `Posting engine failed to return a journal entry ID for receipt ${receipt.receipt_no}`,
        );
      }

      await queryRunner.commitTransaction();

      // Re-fetch fresh state for the response payload
      const updated = await this.receiptRepo.findById(receiptId);

      return {
        success: true,
        receipt_id: receiptId,
        receipt_no: receipt.receipt_no,
        status: updated?.receipt_status ?? ReceiptStatus.RECEIPT_CONFIRMED,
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

  // ====================== FULL AR WORKFLOW (post-GL hook) ======================

  /**
   * Orchestrates every AR side-effect that must happen after GL posting for
   * a CUSTOMER_PAYMENT event, matching the Python implementation:
   *
   *   Update Receipt -> Update Invoice State (already applied at allocation
   *   time, so this step just re-confirms) -> Update Debtor Summary ->
   *   Update AR Ledger -> Update Sales Head -> STI Trigger -> Audit Log
   *
   * Runs entirely inside the caller's transaction (queryRunner), EXCEPT the
   * Sales Head update, which uses the separate 'sales' DataSource
   * connection and is treated as best-effort (logged, never fatal, never
   * rolls back the AR transaction). STI trigger is likewise best-effort.
   *
   * This is the single orchestration point — do not duplicate this logic
   * inside PostingEngineService.
   */
  async completeCustomerPaymentWorkflow(
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
    const receiptId = Number(context.receipt_id ?? context.reference_id);

    this.logger.log(`[AR WORKFLOW] Starting post-posting workflow for receipt ${receiptId}, journal ${journalEntryId}`);

    // 1. Update Receipt — gl_journal_entry_id, receipt_status,
    //    snapshot_locked, confirmed_at
    await this.receiptRepo.updateJournalEntry(receiptId, journalEntryId, queryRunner);
    await queryRunner.manager.update(
      ARReceipt,
      { receipt_id: receiptId } as any,
      {
        confirmed_by: context.confirmed_by || 'system',
        confirmed_at: new Date(),
      } as any,
    );
    this.logger.log(`[AR WORKFLOW] Receipt ${receiptId} updated with journal_entry_id=${journalEntryId}`);

    // Reload receipt for authoritative amounts/client/company_key
    const receipt = await queryRunner.manager.findOne(ARReceipt, {
      where: { receipt_id: receiptId } as any,
    });
    if (!receipt) {
      throw new NotFoundException(`Receipt ${receiptId} not found during workflow completion`);
    }

    // 2. Invoice State — already updated by ReceiptAllocationService at
    //    creation time via applyPayment(). Nothing further to do here
    //    unless allocations exist that weren't yet applied (defensive:
    //    idempotent, applyPayment is safe to call only once per allocation
    //    row, which is guaranteed since allocation only happens at
    //    creation).

    // 3. Update Debtor Summary — apply balance-side effects based on
    //    payment_type, then recompute roll-up totals.
    const paymentType = (context.payment_type as string) || 'ON_ACCOUNT';
    const amount = Number(receipt.receipt_amount);

    const adjustmentType: PaymentAdjustmentType =
      context.invoice_ids && context.invoice_ids.length > 0
        ? 'AGAINST_INVOICE'
        : paymentType === BalanceType.ADVANCE
        ? 'ADVANCE'
        : 'ON_ACCOUNT';

    await this.debtorRepository.applyPaymentAdjustment(
      Number(receipt.client_id),
      adjustmentType,
      amount,
      queryRunner,
    );
    await this.debtorRepository.recomputeSummary(
      Number(receipt.client_id),
      receipt.company_key,
      queryRunner,
    );
    this.logger.log(`[AR WORKFLOW] Debtor summary re-confirmed for client ${receipt.client_id}`);

    // 4. AR Ledger — one row per payment with running balance
    const debtorAfter = await this.debtorRepository.findByClient(Number(receipt.client_id), queryRunner);
    const runningBalance = debtorAfter ? Number(debtorAfter.outstanding_amount) : null;

    await this.ledgerRepo.createEntry(
      {
        client_id: receipt.client_id,
        company_key: receipt.company_key,
        entry_date: receipt.receipt_date || new Date(),
        debit: 0,
        credit: amount,
        source_type: 'RECEIPT' as any,
        source_id: receipt.receipt_id,
        particulars: `Receipt ${receipt.receipt_no}`,
        description: `Customer payment via ${receipt.receipt_mode}, JE #${journalEntryId}`,
        journal_entry_id: journalEntryId,
        voucher_number: receipt.receipt_no,
        running_balance: runningBalance,
      } as any,
      queryRunner,
    );
    this.logger.log(`[AR WORKFLOW] AR Ledger entry written for receipt ${receiptId}`);

    // 5. Sales Head sync — only relevant when receipt was allocated
    //    against one or more invoices. Best-effort: never throws, uses the
    //    separate Sales DataSource via SalesRepository, never the default
    //    Accounts DataSource.
    //
    //    FIX: pass receiptId through so the sync only sums THIS receipt's
    //    allocation rows, not every allocation ever made against the
    //    invoice (which was causing cumulative amounts to be reported).
    if (context.invoice_ids && context.invoice_ids.length > 0) {
      for (const invoiceStateId of context.invoice_ids) {
        await this.syncSalesHeadForInvoiceState(
          invoiceStateId,
          amount,
          queryRunner,
          {
            receiptNo: receipt.receipt_no,
            receiptDate: receipt.receipt_date ?? new Date(),
            journalEntryId: journalEntryId,   // already available in this method
          },
          receiptId,
        );
      }
    }

    // 6. STI Trigger — best-effort, never throws, writes rotating file logs.
    //
    //    FIX: filter allocations down to this receipt only. Previously
    //    findByInvoice() returned every allocation ever made against the
    //    invoice (across all receipts), so paidAmount kept accumulating
    //    the invoice's lifetime total instead of just this payment.
    const authToken = (context as any).authToken || (context as any).auth_token;
    const invoiceStateIds = context.invoice_ids ?? [];
    if (invoiceStateIds.length === 0) {
      this.logger.debug(
        `[AR WORKFLOW] STI skipped for receipt ${receiptId}: no invoice allocations.`,
      );
    } else if (!authToken) {
      this.logger.warn(
        `[AR WORKFLOW] STI skipped for receipt ${receiptId}: authorization token missing.`,
      );
    } else {
      for (const invoiceStateId of invoiceStateIds) {
        const invoiceState = await queryRunner.manager.findOne(ARInvoiceState, {
          where: { invoice_state_id: invoiceStateId } as any,
        });
        const sourceInvoiceId = (invoiceState as any)?.source_invoice_id;
        if (!sourceInvoiceId) {
          this.logger.debug(
            `[AR WORKFLOW] STI skipped for invoice state ${invoiceStateId}: no source sales invoice ID.`,
          );
          continue;
        }

        const allocations = await this.allocationRepo.findByInvoice(invoiceStateId, queryRunner);
        const thisReceiptAllocations = allocations.filter(
          (a) => Number(a.receipt_id) === receiptId,
        );
        const allocatedToThisInvoice = thisReceiptAllocations.length > 0
          ? thisReceiptAllocations.reduce((sum, a) => sum + Number(a.allocated_amount), 0)
          : amount;

        const paymentStatus = (invoiceState as any)?.payment_status ?? 'PARTIAL';

        const stiResult = await this.stiTriggerService.triggerPaymentSti({
          salesInvId: Number(sourceInvoiceId),
          paidAmount: allocatedToThisInvoice,
          paymentStatus,
          receiptId,
          companyKey: receipt.company_key,
          customerId: receipt.client_id,
          invoiceIds: invoiceStateIds,
          authToken,
        });

        if (!stiResult.success) {
          this.logger.warn(
            `[AR WORKFLOW] STI trigger FAILED for invoice ${sourceInvoiceId} (receipt ${receiptId}). ` +
            `Marked for manual retry. Accounting posting proceeds regardless.`,
          );
        }
      }
    }

    // 7. Audit Log — RECEIPT_CONFIRMED
    await this.receiptAuditService.logReceiptConfirmed(
      receiptId,
      context.confirmed_by || 'system',
      queryRunner,
    );

    this.logger.log(`[AR WORKFLOW] Completed post-posting workflow for receipt ${receiptId}`);
  }

  /**
   * Best-effort sales_head sync for a single invoice allocation line.
   * Uses SalesRepository (backed by the 'sales' InjectDataSource) exclusively.
   * Any failure here is caught, logged, and swallowed — it must never roll
   * back the AR/accounting transaction that is running on the default
   * datasource via queryRunner.
   *
   * FIX: now takes receiptId and filters allocations down to just this
   * receipt, instead of summing every allocation ever made against the
   * invoice across all receipts.
   */
  private async syncSalesHeadForInvoiceState(
    invoiceStateId: number,
    paymentAmount: number,
    queryRunner: QueryRunner,
    options?: {
      receiptNo?: string;
      receiptDate?: Date;
      journalEntryId?: number;
    },
    receiptId?: number,
  ): Promise<void> {
    try {
      const invoiceState = await queryRunner.manager.findOne(ARInvoiceState, {
        where: { invoice_state_id: invoiceStateId } as any,
      });
      const sourceInvoiceId = (invoiceState as any)?.source_invoice_id;
      if (!sourceInvoiceId) {
        this.logger.warn(
          `[SALES SYNC] No source_invoice_id on invoice_state ${invoiceStateId}; skipping sales_head sync.`,
        );
        return;
      }

      const allocations = await this.allocationRepo.findByInvoice(invoiceStateId, queryRunner);
      const relevantAllocations = receiptId !== undefined
        ? allocations.filter((a) => Number(a.receipt_id) === receiptId)
        : allocations;

      const allocatedToThisInvoice = relevantAllocations.length > 0
        ? relevantAllocations.reduce((sum, a) => sum + Number(a.allocated_amount), 0)
        : paymentAmount;

      await this.salesRepository.updatePaymentStatus(
        Number(sourceInvoiceId),
        allocatedToThisInvoice,
        {
          receiptNo: options?.receiptNo,
          receiptDate: options?.receiptDate,
          journalEntryId: options?.journalEntryId,
        },
      );
    } catch (error: any) {
      this.logger.warn(
        `[SALES SYNC FAILED] invoice_state_id=${invoiceStateId}: ${error.message}`,
      );
    }
  }

  // ====================== MANUAL ADJUSTMENT ======================

  async allocateReceipt(receiptId: number, dto: ReceiptAllocateDto, allocatedBy: string) {
    return this.receiptAllocationService.allocate(receiptId, dto, allocatedBy);
  }

  async getReceipt(receiptId: number): Promise<ReceiptResponseDto> {
    const receipt = await this.receiptRepo.findById(receiptId);
    if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
    return ReceiptResponseDto.fromEntity(receipt);
  }

  async updateReceiptPaymentDetails(receiptId: number, dto: any, actor: { id: number; name: string }) {
    const allowed = ['bank_name', 'bank_branch', 'bank_account_id', 'bank_reference', 'transaction_id', 'upi_id', 'cheque_number', 'cheque_date', 'dd_number', 'dd_issue_date', 'remarks'];
    const reason = String(dto?.reason || '').trim();
    if (!reason) throw new BadRequestException('Modification reason is required');
    const changes = dto?.changes || {};
    const keys = Object.keys(changes);
    if (!keys.length || keys.some((key) => !allowed.includes(key))) throw new BadRequestException('Only permitted payment detail fields can be updated');

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const receipt = await runner.manager.findOne(ARReceipt, { where: { receipt_id: receiptId }, lock: { mode: 'pessimistic_write' } });
      if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
      if (receipt.receipt_status === ReceiptStatus.RECEIPT_REVERSED || receipt.receipt_status === ReceiptStatus.RECEIPT_REJECTED) {
        throw new BadRequestException('Reversed or rejected receipts cannot be edited');
      }
      const detailRepo = runner.manager.getRepository(ARReceiptPaymentDetail);
      let detail = await detailRepo.findOne({ where: { receipt_id: receiptId } });
      if (!detail) {
        detail = detailRepo.create({ receipt_id: receiptId, payment_mode: receipt.receipt_mode });
      }
      const current: Record<string, any> = {
        bank_name: receipt.bank_name ?? detail.bank_name ?? null,
        bank_branch: detail.bank_branch ?? null,
        bank_account_id: receipt.bank_account_id ?? null,
        bank_reference: receipt.bank_reference ?? detail.transaction_id ?? null,
        transaction_id: detail.transaction_id ?? null,
        upi_id: detail.upi_id ?? null,
        cheque_number: receipt.cheque_number ?? detail.cheque_number ?? null,
        cheque_date: receipt.cheque_date ?? detail.cheque_date ?? null,
        dd_number: detail.dd_number ?? null,
        dd_issue_date: detail.dd_issue_date ?? null,
        remarks: receipt.remarks ?? null,
      };
      const next = { ...current, ...changes };
      // Payment mode, receipt amount, customer, allocations and ledger/journal data are intentionally not accepted.
      receipt.bank_name = next.bank_name;
      receipt.bank_account_id = next.bank_account_id;
      receipt.bank_reference = next.bank_reference;
      receipt.cheque_number = next.cheque_number;
      receipt.cheque_date = next.cheque_date;
      receipt.remarks = next.remarks;
      detail.bank_name = next.bank_name;
      detail.bank_branch = next.bank_branch;
      detail.transaction_id = next.transaction_id || next.bank_reference;
      detail.upi_id = next.upi_id;
      detail.cheque_number = next.cheque_number;
      detail.cheque_date = next.cheque_date;
      detail.dd_number = next.dd_number;
      detail.dd_issue_date = next.dd_issue_date;
      await runner.manager.save(ARReceipt, receipt);
      await detailRepo.save(detail);
      await runner.manager.query(
        `INSERT INTO ar_receipt_edit_history (receipt_id, receipt_no, company_key, receipt_status, old_values, new_values, changed_fields, reason, edited_by_id, edited_by, edited_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [receiptId, receipt.receipt_no, receipt.company_key, receipt.receipt_status, JSON.stringify(current), JSON.stringify(next), JSON.stringify(keys), reason, actor.id || null, actor.name || 'Accounts'],
      );
      await runner.commitTransaction();
      return { success: true, message: 'Receipt payment details updated. Amount, payment mode, allocations and accounting entries were not changed.' };
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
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

  /** Return the editable posting side of a pending cashier receipt.
   * The debit account is the cash/bank ledger selected by the cashier; the
   * receivable credit is resolved by the existing CUSTOMER_PAYMENT posting rules.
   */
  async getReceiptReviewPreview(receiptId: number): Promise<any> {
    const receipt = await this.receiptRepo.findById(receiptId);
    if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
    if (receipt.receipt_status !== ReceiptStatus.RECEIPT_CREATED) {
      throw new BadRequestException('Only pending receipts can be edited for approval.');
    }
    const accounts = await this.dataSource.query(
      `SELECT id, code, name, account_type, currency
       FROM chart_of_accounts
       WHERE is_active = 1 AND allow_posting = 1 AND is_group = 0
       ORDER BY code`,
    );
    const debitId = Number(receipt.ledger_account_id || 0);
    const debit = accounts.find((a: any) => Number(a.id) === debitId) || null;
    return {
      receipt: {
        receipt_id: receipt.receipt_id, receipt_no: receipt.receipt_no,
        receipt_amount: Number(receipt.receipt_amount), currency: receipt.currency_code,
        receipt_mode: receipt.receipt_mode, receipt_status: receipt.receipt_status,
        client_id: receipt.client_id, remarks: receipt.remarks,
      },
      lines: [
        { line_key: 'RECEIPT_DEBIT', side: 'DEBIT', account_id: debitId || null,
          account_code: debit?.code || null, account_name: debit?.name || 'Unmapped cash/bank ledger',
          debit: Number(receipt.receipt_amount), credit: 0, editable: true },
        { line_key: 'AR_CREDIT', side: 'CREDIT', account_id: null,
          account_code: null, account_name: 'Customer receivable control (resolved by posting rules)',
          debit: 0, credit: Number(receipt.receipt_amount), editable: false },
      ],
      accounts,
      totals: { debit: Number(receipt.receipt_amount), credit: Number(receipt.receipt_amount) },
    };
  }

  /** Save review edits before approval. Only the receipt's debit cash/bank ledger
   * is editable here; the AR control side remains governed by posting configuration.
   */
  async updateReceiptReviewLines(receiptId: number, lines: any[], updatedBy: string): Promise<any> {
    if (!Array.isArray(lines) || lines.length !== 2) {
      throw new BadRequestException('A receipt must contain its debit and credit posting lines.');
    }
    const debit = lines.find((line) => line?.line_key === 'RECEIPT_DEBIT');
    const credit = lines.find((line) => line?.line_key === 'AR_CREDIT');
    if (!debit || !credit) throw new BadRequestException('Receipt debit and credit lines are required.');
    const debitAmount = Number(debit.debit);
    const creditAmount = Number(credit.credit);
    if (!Number.isFinite(debitAmount) || !Number.isFinite(creditAmount) || debitAmount <= 0 || creditAmount <= 0 ||
        Number(debit.credit || 0) !== 0 || Number(credit.debit || 0) !== 0 ||
        Math.abs(debitAmount - creditAmount) > 0.001) {
      throw new BadRequestException('Receipt journal must have one positive debit and one equal credit.');
    }
    if (!Number.isInteger(Number(debit.account_id)) || Number(debit.account_id) <= 0) {
      throw new BadRequestException('Select a valid debit cash/bank ledger account.');
    }
    const accountRows = await this.dataSource.query(
      `SELECT id FROM chart_of_accounts WHERE id = ? AND is_active = 1 AND allow_posting = 1 AND is_group = 0`,
      [Number(debit.account_id)],
    );
    if (!accountRows.length) throw new BadRequestException('Selected ledger account is inactive or does not allow posting.');
    const receipt = await this.receiptRepo.findById(receiptId);
    if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
    if (receipt.receipt_status !== ReceiptStatus.RECEIPT_CREATED) {
      throw new BadRequestException('Only pending receipts can be edited.');
    }
    if (Math.abs(debitAmount - Number(receipt.receipt_amount)) > 0.001) {
      throw new BadRequestException('Journal line amounts must match the receipt amount.');
    }
    const update = await this.dataSource.getRepository(ARReceipt).update(
      { receipt_id: receiptId, receipt_status: ReceiptStatus.RECEIPT_CREATED },
      { ledger_account_id: Number(debit.account_id) },
    );
    if (!update.affected) throw new BadRequestException('Receipt changed while you were editing it. Refresh and try again.');
    return { success: true, message: `Receipt accounting lines saved by ${updatedBy}.` };
  }

  async rejectReceipt(receiptId: number, rejectedBy: string, reason: string): Promise<any> {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new BadRequestException('A rejection reason is required.');
    const receipt = await this.receiptRepo.findById(receiptId);
    if (!receipt) throw new NotFoundException(`Receipt ${receiptId} not found`);
    if (receipt.receipt_status !== ReceiptStatus.RECEIPT_CREATED) {
      throw new BadRequestException('Only pending receipts can be rejected.');
    }
    const update = await this.dataSource.getRepository(ARReceipt).update(
      { receipt_id: receiptId, receipt_status: ReceiptStatus.RECEIPT_CREATED },
      { receipt_status: ReceiptStatus.RECEIPT_REJECTED, reversal_reason: `${cleanReason} (Rejected by ${rejectedBy})` },
    );
    if (!update.affected) throw new BadRequestException('Receipt changed while it was being rejected. Refresh and try again.');
    return { success: true, status: ReceiptStatus.RECEIPT_REJECTED, message: `Receipt ${receipt.receipt_no} rejected.` };
  }

  async approveReceipt(receiptId: number, approvedBy: string, authToken?: string): Promise<any> {
    const result = await this.confirmReceipt(receiptId, {} as ConfirmReceiptDto, approvedBy, authToken);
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

  private async resolveDebitAccountId(
    modeName: string,
    bankId?: number,
    ledgerAccountId?: number,
  ): Promise<number> {
    const mode = modeName.toUpperCase().trim();

    if (mode === 'CASH') {
      return this.bankRepository.resolveCashLedgerId(ledgerAccountId);
    }

    if (ledgerAccountId) {
      return ledgerAccountId;
    }

    if (!bankId) {
      throw new BadRequestException(`Payment mode '${mode}' requires bank selection`);
    }

    const mapping = await this.bankRepository.getLedgerByBankId(bankId);
    if (!mapping?.ledger_account_id) {
      throw new BadRequestException(`No ledger mapping found for bank_id ${bankId}`);
    }
    return mapping.ledger_account_id;
  }

  async manualAdjustOnAccountToInvoice(
    dto: ManualAdjustmentDto,
    performedBy: string = 'system',
  ): Promise<any> {
    this.logger.log(`[MANUAL ADJUST] received company_key="${dto.company_key}" client_id=${dto.client_id}`);
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { client_id, invoice_state_id, amount, from_type, remarks } = dto;
      const adjustAmount = Number(amount);

      if (adjustAmount <= 0) {
        throw new BadRequestException('Adjustment amount must be positive');
      }

      // company_key is no longer required or validated — any company user
      // can perform this adjustment regardless of which company_key their
      // session carries.

      // ── Flexible lookup: support both invoice_state_id and source_invoice_id ──
      let invoice = await queryRunner.manager.findOne(ARInvoiceState, {
        where: [
          { invoice_state_id: invoice_state_id },
          { source_invoice_id: invoice_state_id },
        ],
      });

      if (!invoice) {
        throw new NotFoundException(`Invoice state or source invoice ${invoice_state_id} not found`);
      }

      if (Number(invoice.client_id) !== client_id) {
        throw new BadRequestException('Invoice does not belong to this client');
      }

      // 2. Fetch Debtor Account — match on client_id ONLY, ignore company_key.
      // A client can have multiple debtor rows split across company_key
      // values; pick whichever row actually has enough balance for the
      // requested from_type. Fall back to the first row found (by most
      // recently updated) if none has enough, so the error message still
      // reports a real balance instead of a manufactured 0.
      const candidateDebtors = await queryRunner.manager.find(ARDebtorAccount, {
        where: { client_id },
        order: { updated_at: 'DESC' },
      });

      let debtor = candidateDebtors.find((d) => {
        const bal = from_type === AdjustmentFromType.ADVANCE
          ? Number(d.advance_amount || 0)
          : Number(d.on_account_amount || 0);
        return bal >= adjustAmount;
      }) ?? candidateDebtors[0];

      if (!debtor) {
        // No debtor row exists for this client under any company_key yet.
        debtor = queryRunner.manager.create(ARDebtorAccount, {
          client_id,
          company_key: dto.company_key || 'ABC',
          advance_amount: 0,
          on_account_amount: 0,
          total_debit: 0,
          total_credit: 0,
          outstanding_amount: 0,
        });
        await queryRunner.manager.save(debtor);
      }

      // effectiveCompanyKey now comes from whichever debtor row we actually
      // adjusted, not from the caller's session — so downstream records
      // (unallocated balance, manual adjustment log, AR ledger entry) stay
      // consistent with the row the money actually moved on.
      const effectiveCompanyKey = debtor.company_key;

      // 3. Validate available balance
      const available =
        from_type === AdjustmentFromType.ADVANCE
          ? Number(debtor.advance_amount || 0)
          : Number(debtor.on_account_amount || 0);

      if (available < adjustAmount) {
        throw new BadRequestException(
          `Insufficient ${from_type} balance. Available: ${available}, Requested: ${adjustAmount}`,
        );
      }

      const applyAmount = Math.min(adjustAmount, Number(invoice.outstanding_amount || 0));

      // 4. Update Invoice
      invoice.received_amount = Number(invoice.received_amount || 0) + applyAmount;
      invoice.outstanding_amount = Math.max(0, Number(invoice.outstanding_amount) - applyAmount);
      invoice.payment_status =
        invoice.outstanding_amount <= 0.01 ? 'PAID' : invoice.received_amount > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
      invoice.last_receipt_date = new Date();

      await queryRunner.manager.save(invoice);

      // 5. Sync to sales_head
      if (invoice.source_invoice_id) {
        try {
          await this.salesRepository.updatePaymentStatus(
            Number(invoice.source_invoice_id),
            applyAmount,
          );
        } catch (e: any) {
          this.logger.warn(`[SALES SYNC FAILED] manual adjust: ${e.message}`);
        }
      }

      // 5b. STI Trigger
      if (invoice.source_invoice_id) {
        if (!dto.auth_token) {
          this.logger.warn(
            `[MANUAL ADJUST] Skipping STI trigger for invoice ${invoice.source_invoice_id}: no auth token provided.`,
          );
        } else {
          const stiResult = await this.stiTriggerService.triggerPaymentSti({
            salesInvId: Number(invoice.source_invoice_id),
            paidAmount: applyAmount,
            paymentStatus: invoice.payment_status,
            receiptId: 0,
            companyKey: effectiveCompanyKey,
            customerId: client_id,
            invoiceIds: [invoice.invoice_state_id],
            authToken: dto.auth_token,
          });

          if (!stiResult.success) {
            this.logger.warn(
              `[MANUAL ADJUST] STI trigger FAILED for invoice ${invoice.source_invoice_id}. ` +
              `Accounting adjustment proceeds regardless.`,
            );
          }
        }
      }

      // 6. Reduce debtor parked balance
      if (from_type === AdjustmentFromType.ADVANCE) {
        debtor.advance_amount = Math.max(0, Number(debtor.advance_amount) - applyAmount);
      } else {
        debtor.on_account_amount = Math.max(0, Number(debtor.on_account_amount) - applyAmount);
      }
      await queryRunner.manager.save(debtor);

      // 7. Reverse unallocated balance
      await queryRunner.manager.save(
        ARUnallocatedBalance,
        queryRunner.manager.create(ARUnallocatedBalance, {
          client_id,
          company_key: effectiveCompanyKey,
          amount: -applyAmount,
          balance_type: from_type,
          source_receipt_id: null,
        } as any),
      );

      // 8. Manual Adjustment Record
      await this.manualAdjustmentRepo.create(
        {
          client_id,
          company_key: effectiveCompanyKey,
          adjusted_amount: applyAmount,
          from_type,
          to_invoice_state_id: invoice.invoice_state_id,
          adjustment_date: new Date(),
          remarks: remarks || '',
          created_by: performedBy,
        },
        queryRunner,
      );

      // 9. AR Ledger Entry
      await this.ledgerRepo.createEntry(
        {
          client_id,
          company_key: effectiveCompanyKey,
          entry_date: new Date(),
          debit: 0,
          credit: applyAmount,
          source_type: 'ADJUSTMENT' as any,
          source_id: invoice.invoice_state_id,
          particulars: `Adj from ${from_type} to invoice`,
          description: remarks || `Adjusted ${applyAmount} from ${from_type}`,
        },
        queryRunner,
      );

      // 10. Audit
      this.logger.log(
        `Manual adjustment of ${applyAmount} from ${from_type} applied to invoice ${invoice.invoice_no} (company_key=${effectiveCompanyKey})`,
      );

      await queryRunner.commitTransaction();

      return {
        status: 'success',
        adjusted_amount: applyAmount,
        invoice_state_id: invoice.invoice_state_id,
        source_invoice_id: invoice.source_invoice_id,
        invoice_no: invoice.invoice_no,
        invoice_payment_status: invoice.payment_status,
        new_received: Number(invoice.received_amount),
        new_outstanding: Number(invoice.outstanding_amount),
        new_on_account: Number(debtor.on_account_amount),
        new_advance: Number(debtor.advance_amount),
        message: `Successfully adjusted ${applyAmount.toFixed(2)} from ${from_type}`,
      };
    } catch (error: any) {
      await queryRunner.rollbackTransaction();
      this.logger.error(`Manual adjustment failed: ${error.message}`, error.stack);
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async getAgingSummary(query: ARAgingQueryDto) {
    return this.agingRepository.getAgingSummary(query);
  }

  async getAgingInvoices(clientId: number, asOfDate?: string) {
    return this.agingRepository.getClientInvoices(clientId, asOfDate);
  }

  async listCreditInvoices(query: ARCreditInvoiceQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { rows, total, summary } = await this.creditInvoiceRepository.findPage(query);
    return {
      success: true,
      message: 'Credit invoices fetched successfully',
      data: rows,
      pagination: { page, limit, total, pages: limit > 0 ? Math.ceil(total / limit) : 0 },
      summary,
    };
  }

  async resolveCashLedgerId(requestedId?: number | null): Promise<number> {
    return this.bankRepository.resolveCashLedgerId(requestedId);
  }
}