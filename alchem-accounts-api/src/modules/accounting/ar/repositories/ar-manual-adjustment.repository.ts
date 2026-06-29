// src/modules/accounting/ar/repositories/ar-manual-adjustment.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARManualAdjustment } from '../../entities/ar-manual-adjustment.entity';

@Injectable()
export class ARManualAdjustmentRepository {
  constructor(
    @InjectRepository(ARManualAdjustment)
    private readonly repository: Repository<ARManualAdjustment>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async create(data: Partial<ARManualAdjustment>, qr?: QueryRunner): Promise<ARManualAdjustment> {
    const manager = this.getManager(qr);
    const adj = manager.create(ARManualAdjustment, data);
    return manager.save(adj);
  }

  async sumByClient(clientId: number, qr?: QueryRunner): Promise<number> {
    const manager = this.getManager(qr);
    const result = await manager
      .createQueryBuilder(ARManualAdjustment, 'adj')
      .select('COALESCE(SUM(adj.adjusted_amount), 0)', 'total')
      .where('adj.client_id = :clientId', { clientId })
      .getRawOne();
    return Number(result?.total || 0);
  }
}