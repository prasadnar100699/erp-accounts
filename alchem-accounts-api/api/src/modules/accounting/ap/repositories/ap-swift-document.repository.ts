import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { ApPaymentSwiftDocument } from '../../entities/ap-payment-swift-document.entity';

@Injectable()
export class ApSwiftDocumentRepository {
  constructor(
    @InjectRepository(ApPaymentSwiftDocument)
    private readonly repository: Repository<ApPaymentSwiftDocument>,
  ) {}

  private repo(manager?: EntityManager) {
    return manager ? manager.getRepository(ApPaymentSwiftDocument) : this.repository;
  }

  findCurrent(paymentId: number, manager?: EntityManager) {
    return this.repo(manager).findOne({ where: { payment_id: paymentId, is_current: 1 } });
  }

  async findCurrentByPaymentIds(paymentIds: number[], manager?: EntityManager) {
    const map = new Map<number, ApPaymentSwiftDocument>();
    if (!paymentIds.length) return map;
    const rows = await this.repo(manager).find({
      where: { payment_id: In(paymentIds), is_current: 1 },
    });
    rows.forEach((r) => map.set(r.payment_id, r));
    return map;
  }

  async createVersion(
    data: {
      payment_id: number;
      source_payment_waiting_id: number;
      storage_path: string;
      original_name?: string | null;
      mime_type?: string | null;
      file_size?: string | null;
      uploaded_by: number;
    },
    manager: EntityManager,
  ): Promise<ApPaymentSwiftDocument> {
    const repo = this.repo(manager);
    const current = await repo.find({
      where: { payment_id: data.payment_id },
      order: { version_no: 'DESC' },
    });
    const nextVersion = (Number(current[0]?.version_no ?? 0) || 0) + 1;

    if (current.length) {
      await repo.update(
        { payment_id: data.payment_id, is_current: 1 },
        { is_current: 0, replaced_at: new Date(), replaced_by: data.uploaded_by },
      );
    }

    const document = repo.create({
      ...data,
      version_no: nextVersion,
      is_current: 1,
      uploaded_at: new Date(),
    });
    return repo.save(document);
  }

  history(paymentId: number, manager?: EntityManager) {
    return this.repo(manager).find({ where: { payment_id: paymentId }, order: { version_no: 'ASC' } });
  }
}