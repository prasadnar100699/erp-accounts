import { Injectable } from '@nestjs/common';
import { DataSource, QueryRunner, Repository } from 'typeorm';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';

@Injectable()
export class AccountingEventMappingLineAdminRepository extends Repository<AccountingEventMappingLine> {
  constructor(private readonly dataSource: DataSource) {
    super(AccountingEventMappingLine, dataSource.createEntityManager());
  }

  private repo(queryRunner?: QueryRunner): Repository<AccountingEventMappingLine> {
    return queryRunner ? queryRunner.manager.getRepository(AccountingEventMappingLine) : this;
  }

  async findById(
    id: number,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEventMappingLine | null> {
    return this.repo(queryRunner).findOne({ where: { id } });
  }

  async findByIdWithAccount(
    id: number,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEventMappingLine | null> {
    const manager = queryRunner ? queryRunner.manager : this.manager;
    return manager
      .createQueryBuilder(AccountingEventMappingLine, 'line')
      .leftJoinAndSelect('line.chartOfAccount', 'account')
      .where('line.id = :id', { id })
      .getOne();
  }

  async createLine(
    data: Partial<AccountingEventMappingLine>,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEventMappingLine> {
    const repo = this.repo(queryRunner);
    return repo.save(repo.create(data));
  }

  async saveLine(
    line: AccountingEventMappingLine,
    queryRunner?: QueryRunner,
  ): Promise<AccountingEventMappingLine> {
    return this.repo(queryRunner).save(line);
  }

  async deleteLine(id: number, queryRunner?: QueryRunner): Promise<void> {
    await this.repo(queryRunner).delete(id);
  }
}
