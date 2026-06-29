import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { ARAuditLog } from '../../entities/ar-audit-log.entity';

@Injectable()
export class ARAuditRepository {
  private readonly logger = new Logger(ARAuditRepository.name);

  constructor(
    @InjectRepository(ARAuditLog)
    private readonly repository: Repository<ARAuditLog>,
  ) {}

  private getManager(qr?: QueryRunner) {
    return qr ? qr.manager : this.repository.manager;
  }

  async log(data: Partial<ARAuditLog>, qr?: QueryRunner): Promise<ARAuditLog> {
    const manager = this.getManager(qr);
    const log = manager.create(ARAuditLog, data);
    return manager.save(log);
  }

  async findHistory(receiptId: number, limit = 100, qr?: QueryRunner): Promise<ARAuditLog[]> {
    return this.getManager(qr).find(ARAuditLog, {
      where: { receipt_id: receiptId },
      order: { performed_at: 'DESC' },
      take: limit,
    });
  }
}