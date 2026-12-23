// src/modules/accounting/ar/repositories/ar-ledger.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARLedger } from '../../entities/ar-ledger.entity';

@Injectable()
export class ARLedgerRepository {
  constructor(
    @InjectRepository(ARLedger)
    private readonly repository: Repository<ARLedger>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async createEntry(data: Partial<ARLedger>, qr?: QueryRunner): Promise<ARLedger> {
    const manager = this.getManager(qr);
    const entry = manager.create(ARLedger, data);
    return manager.save(entry);
  }

  async findByClient(clientId: number, qr?: QueryRunner): Promise<ARLedger[]> {
    return this.getManager(qr).find(ARLedger, {
      where: { client_id: clientId },
      order: { entry_date: 'DESC', id: 'DESC' },
    });
  }
}