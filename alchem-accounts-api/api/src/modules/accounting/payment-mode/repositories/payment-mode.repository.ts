import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaymentMode } from '../../entities/payment-mode.entity';
import { ChartOfAccount } from '../../entities/coa.entity';

@Injectable()
export class PaymentModeRepository {
  constructor(
    @InjectRepository(PaymentMode)
    private readonly repository: Repository<PaymentMode>,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,
  ) {}

  async findActive(): Promise<PaymentMode[]> {
    return this.repository
      .createQueryBuilder('paymentMode')
      .leftJoinAndSelect('paymentMode.ledgerAccount', 'ledgerAccount')
      .where('paymentMode.isActive = :active', { active: true })
      .orderBy('paymentMode.name', 'ASC')
      .getMany();
  }

  async findOneActiveById(id: number): Promise<PaymentMode | null> {
    return this.repository
      .createQueryBuilder('paymentMode')
      .leftJoinAndSelect('paymentMode.ledgerAccount', 'ledgerAccount')
      .where('paymentMode.id = :id', { id })
      .andWhere('paymentMode.isActive = :active', { active: true })
      .getOne();
  }

  async ledgerAccountExists(ledgerAccountId: number): Promise<boolean> {
    const count = await this.coaRepository.count({ where: { id: ledgerAccountId } });
    return count > 0;
  }

  async create(data: Partial<PaymentMode>): Promise<PaymentMode> {
    const entity = this.repository.create(data);
    const saved = await this.repository.save(entity);
    const created = await this.findOneActiveById(saved.id);
    if (!created) {
      throw new InternalServerErrorException(
        `Failed to load payment mode ${saved.id} immediately after creation`,
      );
    }
    return created;
  }

  async update(id: number, data: Partial<PaymentMode>): Promise<PaymentMode | null> {
    const result = await this.repository.update({ id }, data);
    if (result.affected === 0) {
      return null;
    }
    return this.findOneActiveById(id);
  }

  async deactivate(id: number): Promise<boolean> {
    const result = await this.repository.update({ id, isActive: true }, { isActive: false });
    return (result.affected ?? 0) > 0;
  }
}