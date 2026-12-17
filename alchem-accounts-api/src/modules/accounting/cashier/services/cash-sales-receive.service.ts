// src/modules/accounting/cashier/services/cash-sales-receive.service.ts
//
// The ONLY place a Cash Sales Invoice is posted to the ledger.
// Flow: approved Cash invoice → cashier confirms cash → journal posted →
//       cash book row (receipt) written → sales_head marked posted.
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  forwardRef,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

import { StiTriggerService } from '../../ar/services/sti-trigger.service';
import {
  CashInvoicePostingData,
  CashSalesRepository,
} from '../repositories/cash-sales.repository';
import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { CashierService } from './cashier.service';
import { ReceiveCashInvoiceDto } from '../dto/receive-cash-invoice.dto';

import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { ApSyncRepository } from '../../sync/repositories/ap-sync.repository';
import { PaymentModeRulesService } from './payment-mode-rules.service';

/** Cash-sales posting identifiers live here, not in the generic posting engine. */
const CASH_SALES_EVENT_CODE = 'CASH_SALES_INVOICE';
const CASH_SALES_VOUCHER_TYPE = 'CASH_SALES';
const CASH_SOURCE_TYPE = 'CASH_SALES_INVOICE';

@Injectable()
export class CashSalesReceiveService {
  private readonly logger = new Logger(CashSalesReceiveService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource, // Accounts DB
    private readonly cashSalesRepo: CashSalesRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly stiTriggerService: StiTriggerService,
    private readonly paymentModeRules: PaymentModeRulesService,
    @Inject(forwardRef(() => EventPostingService))
    private readonly eventPostingService: EventPostingService,
  ) {}

  async receive(invoiceId: number, dto: ReceiveCashInvoiceDto, user: any, authToken?: string) {
    try {
      const actor = await this.cashierService.resolveActor(user);
      const mode = await this.paymentModeRules.getActiveMode(dto.paymentModeId);
      this.paymentModeRules.assertAllowed(mode, 'CASH');
      this.paymentModeRules.validateInput(mode, dto);
      const referenceNo =
        mode.category === 'CHEQUE' ? dto.chequeNo : dto.referenceNo;
      await this.paymentModeRules.assertReferenceUnused(mode, referenceNo);
      // Payment mode is transaction metadata only. Cash Sales receipts are
      // always posted to the existing Cash-in-Hand ledger by the posting
      // resolver; an IBB M Plus / wallet mode does not need its own ledger.

      const inv = await this.cashSalesRepo.findPostingData(invoiceId);
      if (!inv) {
        throw new NotFoundException(
          'Cash invoice not found, not approved, not in Cash payment mode, or already received.',
        );
      }

      const amount = inv.totalAmount + inv.taxAmount; // cash to collect
      if (amount <= 0) {
        throw new BadRequestException('Invoice amount must be greater than zero.');
      }

      const localCurrency = await this.apSyncRepository.getCompanyLocalCurrency(
        inv.companyKey ?? undefined,
      );
      const context = this.buildPostingContext(inv, localCurrency, dto, actor.id, mode.name);

      const qr: QueryRunner = this.dataSource.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();

      try {
        const dup = await qr.query(
          `SELECT id FROM cash_transactions
           WHERE source_type = ? AND source_id = ? AND status <> 'CANCELLED' LIMIT 1`,
          [CASH_SOURCE_TYPE, invoiceId],
        );
        if (dup?.[0]) throw new ConflictException('Cash already received for this invoice.');

        // 1) Journal + ledger
        const posting = await this.eventPostingService.postEvent(
          CASH_SALES_EVENT_CODE,
          context,
          qr,
        );
        if (!posting?.journalEntryId) {
          throw new Error(`Accounting engine returned no journal entry for invoice ${invoiceId}`);
        }
        const voucherNumber = posting.voucherNumber ?? null;

        // 2) Cash receipt (cash book, direction IN)
        const cashTxId = await this.cashTxRepo.insert(
          {
            source_type: CASH_SOURCE_TYPE,
            direction: 'IN',
            source_id: invoiceId,
            source_ref: inv.invoiceNo,
            company_key: inv.companyKey,
            payment_date: dto.receiptDate,
            amount,
            currency_code: localCurrency,
            local_currency: localCurrency,
            exchange_rate: 1,
            local_amount: amount,
            narration:
              dto.narration?.trim() || `Cash received - Sales Invoice ${inv.invoiceNo}`,
            receiver_name: dto.receivedFrom.trim(),
            paid_by: actor.id,
            payment_mode_id: mode.id,
            // The actual accounting leg is Cash-in-Hand, resolved by the
            // posting engine. Do not treat the payment mode as a ledger map.
            ledger_account_id: null,
            reference_no: referenceNo ?? null,
            instrument_date: mode.category === 'CHEQUE' ? dto.chequeDate ?? null : null,
            clearance_status: mode.category === 'CHEQUE' ? 'PENDING' : 'NOT_REQUIRED',
          },
          qr,
        );
        await this.cashTxRepo.attachJournal(cashTxId, posting.journalEntryId, voucherNumber, qr);

        // 3) Mark the invoice posted (Sales DB). Throws if already posted → rollback.
        await this.cashSalesRepo.markPosted(invoiceId, posting.journalEntryId, {
          receivedAmount: amount,
          receiptNo: voucherNumber,
          receiptDate: dto.receiptDate,
        });

        await qr.commitTransaction();

        // 4) STI trigger — best-effort, AFTER commit so a slow/failed Java call
        //    never rolls back or holds the accounting transaction.
        let stiTriggered = false;
        let stiStatusCode = 0;
        try {
          const sti = await this.stiTriggerService.triggerPaymentSti({
            salesInvId: invoiceId,
            paidAmount: amount,
            paymentStatus: 'PAID',
            receiptId: cashTxId,
            companyKey: inv.companyKey != null ? String(inv.companyKey) : undefined,
            customerId: inv.clientId,
            invoiceIds: [invoiceId],
            authToken,
          });
          stiTriggered = sti.success;
          stiStatusCode = sti.statusCode;
          if (!sti.success) {
            this.logger.warn(
              `[CASH RECEIVE] STI trigger FAILED for invoice ${invoiceId} (status ${sti.statusCode}). ` +
                `Cash receipt stays posted; check logs/sti for details.`,
            );
          }
        } catch (e) {
          this.logger.warn(`[CASH RECEIVE] STI trigger error for invoice ${invoiceId}: ${(e as Error).message}`);
        }

        return {
          success: true,
          message: `Cash received for invoice ${inv.invoiceNo}`,
          data: {
            invoiceId,
            invoiceNo: inv.invoiceNo,
            cashTransactionId: cashTxId,
            journalEntryId: posting.journalEntryId,
            voucherNumber,
            receiptDate: dto.receiptDate,
            amount,
            currency: localCurrency,
            stiTriggered,
            stiStatusCode,
          },
        };
      } catch (err) {
        await qr.rollbackTransaction();
        throw err;
      } finally {
        await qr.release();
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `receive failed for invoice ${invoiceId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException(
        (error as Error).message || 'Failed to receive cash',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private buildPostingContext(
    inv: CashInvoicePostingData,
    localCurrency: string,
    dto: ReceiveCashInvoiceDto,
    userKey: number,
    modeName?: string,
  ): PostingContext {
    const revenueAmount = inv.totalAmount + inv.discountAmount; // pre-discount subtotal
    const cashAmount = inv.totalAmount + inv.taxAmount; // cash received

    return {
      reference_id: inv.invoiceId,
      reference_no: inv.invoiceNo || '',
      reference_type: 'SALES_INVOICE',
      invoice_number: inv.invoiceNo ?? undefined,

      // Forces the cash-account path in AccountResolverService.resolveCustomerOrCash.
      // Cash mode is decided by client_payment_mode, so don't rely on sales_head.inv_type.
      invoice_type: 'CASH',
      payment_mode: String(modeName ?? 'CASH').toUpperCase(),
      // Intentionally omit cash_account_id/debit_account_id. The resolver's
      // default Cash-in-Hand mapping (account 5 in this installation) is used
      // for every Cash Sales receipt, irrespective of payment mode.
      voucher_type: CASH_SALES_VOUCHER_TYPE,

      // Preserve the selected date-only value for the posting pipeline.
      invoice_date: dto.receiptDate,
      due_date: new Date(),
      client_id: inv.clientId,
      customer_id: inv.clientId,
      company_key: inv.companyKey != null ? String(inv.companyKey) : undefined,
      company_id: Number(inv.companyKey || 0),
      branch_id: inv.warehouseId ? Number(inv.warehouseId) || undefined : undefined,

      grand_total: cashAmount,
      invoice_amount: cashAmount,
      amount: cashAmount,
      total_amount: inv.totalAmount,
      net_amount: inv.netAmount,
      tax_amount: inv.taxAmount,
      discount_amount: inv.discountAmount,
      revenue_amount: revenueAmount,
      customer_ledger_amount: cashAmount,

      currency: localCurrency,
      exchange_rate: 1.0,

      description: `Cash Sales Invoice - ${inv.invoiceNo}`,
      narration: dto.narration?.trim() || `Cash received from ${dto.receivedFrom.trim()}`,
      invoice_lines: [],
      created_by: userKey,
    } as PostingContext;
  }
}