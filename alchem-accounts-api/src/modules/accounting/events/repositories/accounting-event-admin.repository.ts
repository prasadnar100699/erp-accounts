import { Injectable } from '@nestjs/common';
import { DataSource, QueryRunner, Repository } from 'typeorm';
import { AccountingEvent } from '../../entities/accounting-event.entity';

@Injectable()
export class AccountingEventAdminRepository extends Repository<AccountingEvent> {
  constructor(private readonly dataSource: DataSource) {
    super(AccountingEvent, dataSource.createEntityManager());
  }

  private repo(queryRunner?: QueryRunner): Repository<AccountingEvent> {
    return queryRunner ? queryRunner.manager.getRepository(AccountingEvent) : this;
  }

  async findAllWithMappingCount(
    isActive?: boolean,
    queryRunner?: QueryRunner,
  ): Promise<Array<AccountingEvent & { mappingCount: number }>> {
    const manager = queryRunner ? queryRunner.manager : this.manager;
    const qb = manager
      .createQueryBuilder(AccountingEvent, 'event')
      .loadRelationCountAndMap('event.mappingCount', 'event.mappingLines')
      .orderBy('event.eventCode', 'ASC');

    if (isActive !== undefined) {
      // Same rule as the COA dropdown query: raw where() strings need the
      // actual DB column name, not the camelCase entity property.
      qb.where('event.is_active = :isActive', { isActive: isActive ? 1 : 0 });
    }

    return qb.getMany() as unknown as Array<AccountingEvent & { mappingCount: number }>;
  }

  async findByIdWithMappingLines(
    id: number,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEvent | null> {
    const manager = queryRunner ? queryRunner.manager : this.manager;
    return manager
      .createQueryBuilder(AccountingEvent, 'event')
      .leftJoinAndSelect('event.mappingLines', 'line')
      .leftJoinAndSelect('line.chartOfAccount', 'account')
      .where('event.id = :id', { id })
      .getOne();
  }

  async findByEventCode(
    eventCode: string,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEvent | null> {
    return this.repo(queryRunner).findOne({ where: { eventCode } });
  }

  async findById(id: number, queryRunner?: QueryRunner): Promise<AccountingEvent | null> {
    return this.repo(queryRunner).findOne({ where: { id } });
  }

  async createEvent(
    data: Partial<AccountingEvent>,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEvent> {
    const repo = this.repo(queryRunner);
    return repo.save(repo.create(data));
  }

  async saveEvent(
    event: AccountingEvent,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEvent> {
    return this.repo(queryRunner).save(event);
  }
}