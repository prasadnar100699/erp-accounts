import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';

import { ApPayment } from '../../entities/ap-payment.entity';
import { ApPaymentWorkflowRepository } from '../repositories/ap-payment-workflow.repository';
import { ApSwiftDocumentRepository } from '../repositories/ap-swift-document.repository';
import { BankStatus } from '../enums/bank-status.enum';

/** PAYMENT = deleting the supplier payment only. PURCHASE = deleting the Purchase (waiting-list) record. */
export type DeletionScope = 'PAYMENT' | 'PURCHASE';

export interface DeletionBlocker { code: string; message: string }

export interface DeletionCheckResult {
  canDelete: boolean;
  blocked: boolean;
  reasons: string[];
  blockers: DeletionBlocker[];
  paymentId: number | null;
  waitingListId: number | null;
}

/**
 * ASSUMPTION (client question 2 unanswered): a voucher that exists but was never
 * posted/confirmed does NOT block deletion. Set true to block on any voucher.
 */
const BLOCK_ON_UNPOSTED_VOUCHER = false;

@Injectable()
export class PaymentDeletionGuardService {
  constructor(
    private readonly dataSource: DataSource, // default (accounts)
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,
    private readonly workflowRepo: ApPaymentWorkflowRepository,
    private readonly swiftRepo: ApSwiftDocumentRepository,
  ) {}

  async checkByPaymentId(
    paymentId: number,
    scope: DeletionScope = 'PAYMENT',
    manager?: EntityManager,
  ): Promise<DeletionCheckResult> {
    const m = manager ?? this.dataSource.manager;
    const payment = await m.getRepository(ApPayment).findOne({ where: { id: paymentId, is_deleted: 0 } });
    if (!payment) throw new NotFoundException('Supplier payment not found');
    return this.evaluate(payment, payment.source_payment_waiting_id ?? null, scope, m);
  }

  /** Entry point for the Purchase delete flow (keyed by payment_waiting_id, never invoice number alone). */
  async checkByWaitingId(
    waitingId: number,
    scope: DeletionScope = 'PURCHASE',
    manager?: EntityManager,
  ): Promise<DeletionCheckResult> {
    const m = manager ?? this.dataSource.manager;
    const payment = await m
      .getRepository(ApPayment)
      .findOne({ where: { source_payment_waiting_id: waitingId, is_deleted: 0 } });
    return this.evaluate(payment, waitingId, scope, m);
  }

  private async evaluate(
    payment: ApPayment | null,
    waitingId: number | null,
    scope: DeletionScope,
    m: EntityManager,
  ): Promise<DeletionCheckResult> {
    const blockers: DeletionBlocker[] = [];
    const add = (code: string, message: string) => blockers.push({ code, message });

    if (payment) {
      const wf = await this.workflowRepo.findByPaymentId(payment.id, m);
      const status = (payment.payment_status ?? '').toUpperCase();

      // 1. OVP
      if (wf && (wf.ovp_sent === 1 || [BankStatus.OVP_SENT, BankStatus.BANK_PROCESSING, BankStatus.ACCEPTED].includes(wf.bank_status as BankStatus))) {
        add('OVP_SENT', 'OVP has already been sent to the bank.');
      }

      // 2. SWIFT: verify the file really exists
      const swift = await this.swiftRepo.findCurrent(payment.id, m);
      if (swift) {
        const remoteTomcatReference = /^java-document:\d+$/.test(swift.storage_path || '') || /^https?:\/\//i.test(swift.storage_path || '');
        const abs = remoteTomcatReference
          ? null
          : path.isAbsolute(swift.storage_path)
            ? swift.storage_path
            : path.resolve(process.cwd(), swift.storage_path);
        add(
          'SWIFT_UPLOADED',
          remoteTomcatReference || (abs ? fs.existsSync(abs) : false)
            ? 'SWIFT confirmation document has been uploaded.'
            : 'A SWIFT document record exists but the stored file is missing; contact an administrator.',
        );
      }

      // 3. Bank accepted
      if (wf?.bank_status === BankStatus.ACCEPTED) {
        add('BANK_ACCEPTED', 'The bank has accepted this transfer.');
      }

      // 4. Voucher
      if (payment.receipt_no && BLOCK_ON_UNPOSTED_VOUCHER) {
        add('VOUCHER_EXISTS', `Supplier payment voucher ${payment.receipt_no} exists.`);
      }

      // 5. Payment journal posted. Match by voucher number (postEvent uses receipt_no as reference_no).
      //    TODO: tighten to reference_type once event-posting.service.ts is reviewed.
      let journalPosted = status === 'PAID' || payment.confirmed_at != null;
      if (!journalPosted && payment.receipt_no) {
        const rows = await m.query(
          `SELECT id FROM journal_entries
            WHERE is_posted = 1 AND (reference_number = ? OR voucher_number = ?) LIMIT 1`,
          [payment.receipt_no, payment.receipt_no],
        );
        journalPosted = rows.length > 0;
      }
      if (journalPosted) {
        add('PAYMENT_JOURNAL_POSTED', 'The supplier payment has been confirmed and its journal entry is posted.');
      }

      // 8a. Payment ledger entries
      const pl = await m.query(
        `SELECT id FROM ap_ledger WHERE source_type = 'PAYMENT' AND source_id = ? LIMIT 1`,
        [payment.id],
      );
      if (pl.length) add('AP_LEDGER_PAYMENT', 'AP ledger entries exist for this payment.');
    }

    // Resolve the Purchase-side invoice via the composite key (not invoice number alone)
    const ci = waitingId ? await this.resolveCommercialInvoices(waitingId) : { keys: [] as number[], posted: false, supplierKey: null as number | null, invoiceNumber: null as string | null };

    // 7. AP invoice state / allocation (collision-safe: supplier + invoice number must match too)
    if (waitingId && ci.supplierKey != null && ci.invoiceNumber) {
      const ids = [waitingId, ...ci.keys];
      const states = await m.query(
        `SELECT id, status, is_closed FROM ap_invoice_state
          WHERE source_invoice_id IN (${ids.map(() => '?').join(',')})
            AND supplier_key = ? AND invoice_number = ?`,
        [...ids, ci.supplierKey, ci.invoiceNumber],
      );
      if (scope === 'PAYMENT') {
        if (states.some((s: any) => s.is_closed === 'Y' || String(s.status).toUpperCase() === 'PAID')) {
          add('AP_INVOICE_SETTLED', 'The AP invoice has been settled by this payment.');
        }
      } else if (states.length) {
        add('AP_INVOICE_STATE_EXISTS', 'An AP invoice state exists for this purchase record.');
      }
    }

    if (scope === 'PURCHASE') {
      // 6. Purchase invoice journal posted
      if (ci.posted) add('PURCHASE_JOURNAL_POSTED', 'The purchase invoice journal entry has been posted.');

      // 8b. Invoice ledger entries
      if (ci.keys.length && ci.supplierKey != null) {
        const rows = await m.query(
          `SELECT id FROM ap_ledger
            WHERE source_type = 'INVOICE' AND supplier_key = ?
              AND source_id IN (${ci.keys.map(() => '?').join(',')}) LIMIT 1`,
          [ci.supplierKey, ...ci.keys],
        );
        if (rows.length) add('AP_LEDGER_INVOICE', 'AP ledger entries exist for this purchase invoice.');
      }
    }

    const reasons = blockers.map((b) => b.message);
    return {
      canDelete: blockers.length === 0,
      blocked: blockers.length > 0,
      reasons,
      blockers,
      paymentId: payment?.id ?? null,
      waitingListId: waitingId,
    };
  }

  private async resolveCommercialInvoices(waitingId: number) {
    const w = await this.inventoryDs.query(
      `SELECT invoice_number, supplier_key, company_key FROM payment_waiting_list
        WHERE payment_waiting_id = ? LIMIT 1`,
      [waitingId],
    );
    if (!w.length) return { keys: [], posted: false, supplierKey: null, invoiceNumber: null };
    const { invoice_number, supplier_key, company_key } = w[0];
    const rows = await this.inventoryDs.query(
      `SELECT commercial_invoice_key AS k,
              COALESCE(accounting_posted + 0, 0) AS posted,
              journal_entry_id
         FROM commercial_invoice
        WHERE invoice_number = ? AND supplier_key = ? AND company_key = ?`,
      [invoice_number, supplier_key, company_key],
    );
    return {
      keys: rows.map((r: any) => Number(r.k)),
      posted: rows.some((r: any) => Number(r.posted) === 1 || r.journal_entry_id != null),
      supplierKey: supplier_key != null ? Number(supplier_key) : null,
      invoiceNumber: invoice_number as string | null,
    };
  }
}