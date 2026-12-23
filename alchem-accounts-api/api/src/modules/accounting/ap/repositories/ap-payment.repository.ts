// src/modules/accounting/ap/repositories/ap-payment.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { ApPayment } from '../../entities/ap-payment.entity';

@Injectable()
export class ApPaymentRepository {
  constructor(
    @InjectRepository(ApPayment)
    private readonly repository: Repository<ApPayment>,
  ) {}

  private getRepository(
    manager?: EntityManager,
  ): Repository<ApPayment> {
    return manager
      ? manager.getRepository(ApPayment)
      : this.repository;
  }

  /**
   * Create Payment
   */
  async createPayment(
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<ApPayment> {
    const repo = this.getRepository(manager);

    const payment = repo.create(payload);

    return repo.save(payment);
  }

  /**
   * Update any fields
   */
  async updatePayment(
    id: number,
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = this.getRepository(manager);

    await repo.update(id, payload);
  }

  /**
   * Find by primary key
   */
  async findById(
    id: number,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager).findOne({
      where: { id },
    });
  }

  /**
   * Find by waiting invoice
   */
  async findByWaitingId(
    waitingId: number,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager)
      .createQueryBuilder('payment')
      .where('payment.source_payment_waiting_id = :waitingId', { waitingId })
      .andWhere('payment.is_deleted = 0')
      .andWhere(`COALESCE(payment.payment_status, '') NOT IN ('PAID', 'REJECTED', 'CANCELLED', 'VOID')`)
      .orderBy('payment.id', 'DESC')
      .getOne();
  }

  /**
   * Find by voucher number
   */
  async findByReceiptNo(
    receiptNo: string,
    manager?: EntityManager,
  ): Promise<ApPayment | null> {
    return this.getRepository(manager).findOne({
      where: {
        receipt_no: receiptNo,
      },
    });
  }

  /**
   * Update payment status
   */
  async updateStatus(
    paymentId: number,
    status: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      payment_status: status,
      updated_at: new Date(),
    });
  }

  /**
   * Update slip path only
   */
  async updateSlip(
    paymentId: number,
    slipPath: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      slip_path: slipPath,
      updated_at: new Date(),
    });
  }

  /**
   * Phase 3
   * Save slip + update status together
   */
  async markSlipGenerated(
    paymentId: number,
    slipPath: string,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      slip_path: slipPath,
      payment_status: 'BANK_SLIP_CREATED',
      updated_at: new Date(),
    });
  }

  /**
   * Mark payment as completed with the full completion payload.
   */
  async completePayment(
    paymentId: number,
    payload: Partial<ApPayment>,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      ...payload,
      updated_at: new Date(),
    });
  }

  /**
   * Confirm payment
   */
  async confirmPayment(
    paymentId: number,
    confirmedBy: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      confirmed_by: confirmedBy,
      confirmed_at: new Date(),
      payment_status: 'PAID',
      updated_at: new Date(),
    });
  }

  /**
   * Mark payment as paid
   */
  async markPaid(
    paymentId: number,
    confirmedBy: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).update(paymentId, {
      confirmed_by: confirmedBy,
      confirmed_at: new Date(),
      payment_status: 'PAID',
      updated_at: new Date(),
    });
  }

  /**
   * Returns the amount already paid and the amount reserved by active payment
   * requests for the same commercial invoice.
   *
   * A commercial invoice may have multiple AP payment requests. Pending requests
   * reserve part of the invoice balance so that parallel/additional requests do
   * not exceed the total payable amount.
   *
   * PAID rows are counted separately. REJECTED/CANCELLED/VOID/deleted rows do
   * not reserve any amount and therefore do not block a new request.
   */
  async getInvoicePaymentTotals(
    params: {
      waitingId: number;
      supplierKey: number | null | undefined;
      invoiceNumber: string | null | undefined;
      companyKey?: number | string | null;
    },
    manager?: EntityManager,
  ): Promise<{ paidAmount: number; pendingAmount: number }> {
    const qb = this.getRepository(manager)
      .createQueryBuilder('payment')
      .select(
        `COALESCE(SUM(
          CASE
            WHEN UPPER(COALESCE(payment.payment_status, '')) = 'PAID'
            THEN COALESCE(payment.amount_need_to_pay, 0)
            ELSE 0
          END
        ), 0)`,
        'paidAmount',
      )
      .addSelect(
        `COALESCE(SUM(
          CASE
            WHEN UPPER(COALESCE(payment.payment_status, '')) NOT IN
              ('PAID', 'REJECTED', 'CANCELLED', 'VOID')
            THEN COALESCE(payment.amount_need_to_pay, 0)
            ELSE 0
          END
        ), 0)`,
        'pendingAmount',
      )
      .where('payment.is_deleted = 0');

    const supplierKey = Number(params.supplierKey);
    const invoiceNumber = params.invoiceNumber?.trim();
    const companyKey = params.companyKey;

    if (Number.isFinite(supplierKey) && supplierKey > 0 && invoiceNumber) {
      qb.andWhere('payment.supplier_key = :supplierKey', { supplierKey })
        .andWhere('payment.invoice_number = :invoiceNumber', { invoiceNumber });

      if (companyKey != null && String(companyKey).trim() !== '') {
        qb.andWhere('payment.company_key = :companyKey', {
          companyKey: Number(companyKey),
        });
      } else {
        // If company context is unavailable, stay scoped to the source waiting
        // record instead of accidentally combining same-number invoices.
        qb.andWhere('payment.source_payment_waiting_id = :waitingId', {
          waitingId: params.waitingId,
        });
      }
    } else {
      qb.andWhere('payment.source_payment_waiting_id = :waitingId', {
        waitingId: params.waitingId,
      });
    }

    const row = await qb.getRawOne<{
      paidAmount?: string | number;
      pendingAmount?: string | number;
    }>();

    return {
      paidAmount: Number(row?.paidAmount ?? 0),
      pendingAmount: Number(row?.pendingAmount ?? 0),
    };
  }

  /**
   * Delete payment
   */
  async deletePayment(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<void> {
    await this.getRepository(manager).delete(paymentId);
  }

  /**
   * Used by the download endpoint's existence check before hitting the filesystem.
   */
  async getSlipPath(
    paymentId: number,
    manager?: EntityManager,
  ): Promise<string | null> {
    const payment = await this.getRepository(manager).findOne({
      where: { id: paymentId },
      select: { slip_path: true },
    });
    return payment?.slip_path ?? null;
  }
}