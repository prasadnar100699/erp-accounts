// src/modules/accounting/voucher/services/voucher-number.service.ts
import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';

@Injectable()
export class VoucherNumberService {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
  ) {}

  async generateVoucherNumber(
    voucherType: string,
    voucherDate: Date,
  ): Promise<string> {

    const prefix = this.getPrefix(voucherType);
    const year = voucherDate.getFullYear();

    const vouchers =
      await this.journalRepo
        .createQueryBuilder('j')
        .select([
          'j.id',
          'j.voucher_number',
        ])
        .where(
          'UPPER(j.voucher_type) = :voucherType',
          {
            voucherType:
              voucherType.toUpperCase(),
          },
        )
        .andWhere(
          'YEAR(j.date) = :year',
          { year },
        )
        .getMany();

    let lastNumber = 0;

    for (const voucher of vouchers) {

      const voucherNo =
        voucher.voucher_number || '';

      let current = 0;

      let match =
        voucherNo.match(
          /^[A-Z]+-(\d+)-\d{4}$/i,
        );

      if (match) {
        current = Number(match[1]);
      }

      if (!current) {
        match =
          voucherNo.match(
            /^[A-Z]+_(\d+)_\d{4}$/i,
          );

        if (match) {
          current = Number(match[1]);
        }
      }

      if (!current) {
        match =
          voucherNo.match(
            /^[A-Z]+-\d{4}-(\d+)$/i,
          );

        if (match) {
          current = Number(match[1]);
        }
      }

      if (current > lastNumber) {
        lastNumber = current;
      }
    }

    const nextNumber =
      lastNumber + 1;

    return `${prefix}-${String(nextNumber).padStart(6, '0')}-${year}`;
  }

  private getPrefix(
    voucherType: string,
  ): string {
    switch (
      (voucherType || '')
        .toUpperCase()
        .trim()
    ) {
      case 'REVERSAL':
        return 'RV';
      case 'BANK_RECEIPT':
        return 'BR';

      case 'CASH_RECEIPT':
        return 'CR';

      case 'BANK_PAYMENT':
        return 'BP';

      case 'CASH_PAYMENT':
        return 'CP';

      case 'CONTRA':
        return 'CV';

      case 'JOURNAL':
        return 'JV';

      case 'SALES':
        return 'SV';

      case 'PURCHASE':
        return 'PV';

      default:
        return 'JV';
    }
  }
}