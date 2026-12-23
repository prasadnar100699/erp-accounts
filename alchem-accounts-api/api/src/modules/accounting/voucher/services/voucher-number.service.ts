// src/modules/accounting/voucher/services/voucher-number.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { EntityManager, QueryRunner, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import { parseDateOnly } from '../../../../common/date/date-only.util';

@Injectable()
export class VoucherNumberService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
  ) {}

  async generateVoucherNumber(
    voucherType: string,
    voucherDate: Date | string,
    qr?: QueryRunner,
  ): Promise<string> {
    let year: number;
    if (voucherDate instanceof Date) {
      if (Number.isNaN(voucherDate.getTime())) {
        throw new BadRequestException('Invalid voucher date.');
      }
      year = Number(getBusinessToday(voucherDate).slice(0, 4));
    } else {
      const dateOnly = /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(voucherDate);
      if (dateOnly && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(voucherDate)) {
        try {
          year = parseDateOnly(dateOnly[1]).year;
        } catch {
          throw new BadRequestException(`Invalid voucher date: ${voucherDate}`);
        }
      } else {
        const instant = new Date(voucherDate);
        if (Number.isNaN(instant.getTime())) {
          throw new BadRequestException(`Invalid voucher date: ${voucherDate}`);
        }
        year = Number(getBusinessToday(instant).slice(0, 4));
      }
    }

    const manager: EntityManager = qr
      ? qr.manager
      : this.journalRepo.manager;

    const prefix = this.getPrefix(voucherType);
    const likePattern = `${prefix}-%-${year}`;

    const journalRows: { voucher_number: string }[] = await manager
      .createQueryBuilder()
      .select('j.voucher_number', 'voucher_number')
      .from(JournalEntry, 'j')
      .where(
        `(j.voucher_number LIKE :likePattern
          OR (UPPER(j.voucher_type) = :voucherType AND YEAR(j.date) = :year))`,
        { likePattern, voucherType: voucherType.toUpperCase(), year },
      )
      .setLock('pessimistic_write')
      .getRawMany();

    let receiptRows: { receipt_no: string }[] = [];
    if (prefix === 'CR' || prefix === 'BR') {
      receiptRows = await manager.query(
        `SELECT receipt_no FROM ar_receipts
         WHERE receipt_no LIKE ? FOR UPDATE`,
        [likePattern],
      );
    }

    // NEW: AP voucher numbers (BP/CP) are minted here but only ever land in
    // ap_payments.receipt_no — journal_entries doesn't get a row until the
    // voucher is posted separately. Without this scan, generateVoucherNumber
    // always returns the same number for the first payment of the year,
    // colliding forever with any payment that already used it.
    let apPaymentRows: { receipt_no: string }[] = [];
    if (prefix === 'BP' || prefix === 'CP') {
      apPaymentRows = await manager.query(
        `SELECT receipt_no FROM ap_payments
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
    apPaymentRows.forEach((v) => scan(v.receipt_no));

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
      case 'CREDIT_NOTE': return 'CNV';
      case 'SALES': return 'SV';
      case 'CASH_SALES': return 'CSH';
      case 'PURCHASE': return 'PV';
      default: return 'JV';
    }
  }
}