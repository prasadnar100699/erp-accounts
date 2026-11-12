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

  history(paymentId: number, manager?: EntityManager) {
    return this.repo(manager).find({ where: { payment_id: paymentId }, order: { version_no: 'ASC' } });
  }
}