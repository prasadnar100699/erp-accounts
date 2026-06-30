// src/modules/accounting/voucher/services/voucher-number.service.ts
import { Injectable } from '@nestjs/common';
import { EntityManager, QueryRunner, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';

@Injectable()
export class VoucherNumberService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
  ) {}

  /**
   * IMPORTANT: callers MUST pass the active QueryRunner for the transaction
   * that will insert the row using this number. Without it, this falls back
   * to the unsynchronized global connection and concurrent calls can race.
   */
  async generateVoucherNumber(
    voucherType: string,
    voucherDate: Date,
    qr?: QueryRunner,
  ): Promise<string> {
    const manager: EntityManager = qr ? qr.manager : this.journalRepo.manager;

    const prefix = this.getPrefix(voucherType);
    const year = voucherDate.getFullYear();
    const likePattern = `${prefix}-%-${year}`;
    const likePatternUnderscore = `${prefix}_%_${year}`;

    // Lock matching journal rows AND matching receipt rows for this number
    // space so a concurrent transaction blocks here until we commit/rollback.
    const journalRows: { voucher_number: string }[] = await manager
      .createQueryBuilder()
      .select('j.voucher_number', 'voucher_number')
      .from(JournalEntry, 'j')
      .where('UPPER(j.voucher_type) = :voucherType', { voucherType: voucherType.toUpperCase() })
      .andWhere('YEAR(j.date) = :year', { year })
      .setLock('pessimistic_write')
      .getRawMany();

    // Receipt numbers can be reserved before any journal exists (CASH receipt
    // inserts ar_receipts row, THEN posts GL). Must lock+scan this table too.
    let receiptRows: { receipt_no: string }[] = [];
    if (prefix === 'CR' || prefix === 'BR') {
      receiptRows = await manager.query(
        `SELECT receipt_no FROM ar_receipts
         WHERE receipt_no LIKE ? FOR UPDATE`,
        [likePattern],
      );
    }

    let lastNumber = 0;
    const scan = (value: string) => {
      if (!value) return;
      let current = 0;
      let match = value.match(/^[A-Z]+-(\d+)-\d{4}$/i);
      if (match) current = Number(match[1]);
      if (!current) {
        match = value.match(/^[A-Z]+_(\d+)_\d{4}$/i);
        if (match) current = Number(match[1]);
      }
      if (!current) {
        match = value.match(/^[A-Z]+-\d{4}-(\d+)$/i);
        if (match) current = Number(match[1]);
      }
      if (current > lastNumber) lastNumber = current;
    };

    journalRows.forEach((v) => scan(v.voucher_number));
    receiptRows.forEach((v) => scan(v.receipt_no));

    const nextNumber = lastNumber + 1;
    return `${prefix}-${String(nextNumber).padStart(6, '0')}-${year}`;
  }

  private getPrefix(voucherType: string): string {
    switch ((voucherType || '').toUpperCase().trim()) {
      case 'REVERSAL': return 'RV';
      case 'BANK_RECEIPT': return 'BR';
      case 'CASH_RECEIPT': return 'CR';
      case 'BANK_PAYMENT': return 'BP';
      case 'CASH_PAYMENT': return 'CP';
      case 'CONTRA': return 'CV';
      case 'JOURNAL': return 'JV';
      case 'SALES': return 'SV';
      case 'PURCHASE': return 'PV';
      default: return 'JV';
    }
  }
}