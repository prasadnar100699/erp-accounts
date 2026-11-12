import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { ApPaymentWorkflow } from '../../entities/ap-payment-workflow.entity';

@Injectable()
export class ApPaymentWorkflowRepository {
  constructor(
    @InjectRepository(ApPaymentWorkflow)
    private readonly repository: Repository<ApPaymentWorkflow>,
  ) {}

  private repo(manager?: EntityManager): Repository<ApPaymentWorkflow> {
    return manager ? manager.getRepository(ApPaymentWorkflow) : this.repository;
  }

  findByPaymentId(paymentId: number, manager?: EntityManager) {
    return this.repo(manager).findOne({ where: { payment_id: paymentId } });
  }

  /** One query for a whole list page (avoids N+1). */
  async findByPaymentIds(paymentIds: number[], manager?: EntityManager) {
    const map = new Map<number, ApPaymentWorkflow>();
    if (!paymentIds.length) return map;
    const rows = await this.repo(manager).find({ where: { payment_id: In(paymentIds) } });
    rows.forEach((r) => map.set(r.payment_id, r));
    return map;
  }

  /** Row lock. Must be called inside a transaction. */
  findByPaymentIdForUpdate(paymentId: number, manager: EntityManager) {
    return manager
      .getRepository(ApPaymentWorkflow)
      .createQueryBuilder('w')
      .setLock('pessimistic_write')
      .where('w.payment_id = :paymentId', { paymentId })
      .getOne();
  }

  /** Idempotent create (unique on payment_id and waiting id). */
  async ensure(paymentId: number, waitingId: number, manager: EntityManager) {
    await manager
      .createQueryBuilder()
      .insert()
      .into(ApPaymentWorkflow)
      .values({ payment_id: paymentId, source_payment_waiting_id: waitingId })
      .orIgnore()
      .execute();
    return this.findByPaymentIdForUpdate(paymentId, manager);
  }

  async save(row: ApPaymentWorkflow, manager?: EntityManager) {
    row.version_no = (row.version_no ?? 1) + 1;
    return this.repo(manager).save(row);
  }
}