// src/modules/accounting/coa/repositories/coa.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChartOfAccount } from '../entities/coa.entity';

@Injectable()
export class CoaRepository {
  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly repo: Repository<ChartOfAccount>,
  ) {}

  async findAll(): Promise<ChartOfAccount[]> {
    return this.repo.find({
      order: { code: 'ASC' },
      relations: ['children'],
    });
  }

  async findTree(): Promise<ChartOfAccount[]> {
    const accounts = await this.repo.find({ order: { code: 'ASC' } });
    return this.buildTree(accounts);
  }

  private buildTree(accounts: ChartOfAccount[], parentId: number | null = null): any[] {
    const tree: any[] = [];
    for (const acc of accounts) {
      if (acc.parent_id === parentId) {
        const children = this.buildTree(accounts, acc.id);
        const node = { ...acc, children: children.length ? children : undefined };
        tree.push(node);
      }
    }
    return tree.sort((a, b) => a.code.localeCompare(b.code));
  }

  async findOne(id: number) {
    return this.repo.findOne({ where: { id }, relations: ['parent'] });
  }

  async create(data: Partial<ChartOfAccount>) {
    const account = this.repo.create(data);
    return this.repo.save(account);
  }

  async update(id: number, data: Partial<ChartOfAccount>) {
    await this.repo.update(id, data);
    return this.findOne(id);
  }

  async hasPostings(accountId: number): Promise<boolean> {
    // Implement when you have GeneralLedgerEntry entity
    return false; // TODO: implement later
  }
}