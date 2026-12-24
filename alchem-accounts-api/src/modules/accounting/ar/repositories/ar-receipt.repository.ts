import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARReceipt, ReceiptStatus } from '../../entities/ar-receipt.entity';

@Injectable()
export class ARReceiptRepository {
  private readonly logger = new Logger(ARReceiptRepository.name);

  constructor(
    @InjectRepository(ARReceipt)
    private readonly repository: Repository<ARReceipt>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async createReceipt(data: Partial<ARReceipt>, qr?: QueryRunner): Promise<ARReceipt> {
    const manager = this.getManager(qr);
    const receipt = manager.create(ARReceipt, data);
    return manager.save(receipt);
  }

  async findById(receiptId: number, qr?: QueryRunner): Promise<ARReceipt | null> {
   return this.getManager(qr).findOne(ARReceipt, {
      where: { receipt_id: receiptId },
      relations: { allocations: true, paymentDetail: true }, // New syntax for TypeORM v0.3+
    });
  }

  async findByReceiptNo(receiptNo: string, qr?: QueryRunner): Promise<ARReceipt | null> {
    return this.getManager(qr).findOne(ARReceipt, { where: { receipt_no: receiptNo } });
  }

  async exists(receiptId: number, qr?: QueryRunner): Promise<boolean> {
    const count = await this.getManager(qr).count(ARReceipt, { where: { receipt_id: receiptId } });
    return count > 0;
  }

  async updateStatus(receiptId: number, status: ReceiptStatus, qr?: QueryRunner): Promise<void> {
    await this.getManager(qr).update(ARReceipt, { receipt_id: receiptId }, { receipt_status: status });
  }

  async confirmReceipt(receiptId: number, confirmedBy: string, confirmedById?: number, qr?: QueryRunner): Promise<void> {
    await this.getManager(qr).update(
      ARReceipt,
      { receipt_id: receiptId },
      {
        receipt_status: ReceiptStatus.RECEIPT_CONFIRMED,
        confirmed_by: confirmedBy,
        confirmed_by_id: confirmedById,
        confirmed_at: new Date(),
        snapshot_locked: true,
      },
    );
  }

  async listReceipts(filters: {
    client_id?: number;
    status?: ReceiptStatus;
    date_from?: Date | string;
    date_to?: Date | string;
    fiscal_period_id?: number;
    receipt_mode?: string;
    search?: string;
    payment_type?: string;
    skip?: number;
    limit?: number;
  }, qr?: QueryRunner): Promise<{ data: ARReceipt[]; total: number }> {
    const manager = this.getManager(qr);
    const qb = manager.createQueryBuilder(ARReceipt, 'r');

    if (filters.client_id) {
      qb.andWhere('r.client_id = :clientId', { clientId: filters.client_id });
    }
    if (filters.status) {
      qb.andWhere('r.receipt_status = :status', { status: filters.status });
    }
    if (filters.date_from) {
      qb.andWhere('r.receipt_date >= :dateFrom', { dateFrom: filters.date_from });
    }
    if (filters.date_to) {
      qb.andWhere('r.receipt_date <= :dateTo', { dateTo: filters.date_to });
    }
    if (filters.fiscal_period_id) {
      qb.andWhere('r.fiscal_period_id = :fiscalPeriodId', { fiscalPeriodId: filters.fiscal_period_id });
    }
    if (filters.receipt_mode) {
      qb.andWhere('UPPER(r.receipt_mode) = :receiptMode', { receiptMode: filters.receipt_mode.toUpperCase() });
    }
    if (filters.search) {
      const term = `%${filters.search.trim()}%`;
      qb.andWhere(
        '(r.receipt_no LIKE :term OR r.invoice_no LIKE :term OR r.bank_reference LIKE :term OR r.bank_name LIKE :term OR r.remarks LIKE :term OR CAST(r.client_id AS CHAR) LIKE :term)',
        { term },
      );
    }
    if (filters.payment_type === 'AGAINST_INVOICE') {
      qb.andWhere('EXISTS (SELECT 1 FROM ar_receipt_allocation ra WHERE ra.receipt_id = r.receipt_id)');
    } else if (filters.payment_type === 'ON_ACCOUNT' || filters.payment_type === 'ADVANCE') {
      qb.andWhere('NOT EXISTS (SELECT 1 FROM ar_receipt_allocation ra WHERE ra.receipt_id = r.receipt_id)')
        .andWhere('EXISTS (SELECT 1 FROM ar_unallocated_balance ub WHERE ub.source_receipt_id = r.receipt_id AND ub.balance_type = :balanceType)', { balanceType: filters.payment_type });
    }

    qb.orderBy('r.receipt_id', 'DESC');

    const skip = filters.skip ?? 0;
    const limit = filters.limit ?? 20;
    qb.skip(skip).take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async updateJournalEntry(
    receiptId: number,
    journalEntryId: number,
    qr?: QueryRunner,
  ): Promise<void> {
    await this.getManager(qr).update(
      ARReceipt,
      { receipt_id: receiptId },
      {
        gl_journal_entry_id: journalEntryId,
        receipt_status: ReceiptStatus.RECEIPT_CONFIRMED,
        snapshot_locked: true,
        confirmed_at: new Date(),
      },
    );
  }
}