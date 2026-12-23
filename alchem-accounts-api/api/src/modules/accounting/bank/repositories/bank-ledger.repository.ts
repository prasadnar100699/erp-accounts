import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankLedgerMapping } from '../../entities/bank-ledger-mapping.entity';

/**
 * bank_ledger_mapping lives in the ACCOUNTS DB (default connection)
 */
@Injectable()
export class BankLedgerRepository {
  constructor(
    @InjectRepository(BankLedgerMapping)
    private readonly repo: Repository<BankLedgerMapping>,
  ) {}

  async findAll() {
    return this.repo.find({
      where: { isDefault: true } as any,
      relations: {
        ledgerAccount: true,
      },
    });
  }

  async findByBankId(bankId: number) {
    return this.repo.findOne({
      where: { bankId, isDefault: true } as any,
      relations: {
        ledgerAccount: true,
      },
    });
  }

  async findByLedgerAccountId(ledgerAccountId: number) {
    return this.repo.findOne({
      where: { ledgerAccountId, isDefault: true } as any,
      relations: {
        ledgerAccount: true,
      },
    });
  }

  async create(mapping: Partial<BankLedgerMapping>) {
    const ent = this.repo.create(mapping as any);
    return this.repo.save(ent);
  }
}
