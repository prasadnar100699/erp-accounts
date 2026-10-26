// src/modules/accounting/coa/repositories/coa.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';

import { ChartOfAccount } from '../../entities/coa.entity';
import { DEFAULT_COA_CURRENCY } from '../dto/create-coa.dto';

@Injectable()
export class CoaRepository {
  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly repo: Repository<ChartOfAccount>,
  ) {}

  async findAll(): Promise<ChartOfAccount[]> {
    return this.repo.find({
      relations: {
        children: true,
      },
      order: {
        code: 'ASC',
      },
    });
  }

  async findByCode(code: string): Promise<ChartOfAccount | null> {
    return this.repo.findOne({
      where: { code },
    });
  }

  async existsById(id: number): Promise<boolean> {
    return this.repo.exists({
      where: { id },
    });
  }

  async findChildren(parentId: number): Promise<ChartOfAccount[]> {
    return this.repo.find({
      where: {
        parent_id: parentId,
      },
      order: {
        code: 'ASC',
      },
    });
  }

  async findActiveChildren(parentId: number): Promise<ChartOfAccount[]> {
    return this.repo.find({
      where: {
        parent_id: parentId,
        is_active: true,
      },
      order: {
        code: 'ASC',
      },
    });
  }

  async getAncestorIds(accountId: number): Promise<number[]> {
    const ancestorIds: number[] = [];
    let currentId: number | null = accountId;

    while (currentId !== null) {
      ancestorIds.push(currentId);

      const account = await this.repo.findOne({
        select: {
          id: true,
          parent_id: true,
        },
        where: { id: currentId },
      });

      currentId = account?.parent_id ?? null;
    }

    return ancestorIds;
  }

  async findTree(): Promise<any[]> {
    const accounts = await this.repo.find({
      order: {
        code: 'ASC',
      },
    });

    return this.buildTree(accounts);
  }

  private buildTree(
    accounts: ChartOfAccount[],
    parentId: number | null = null,
  ): any[] {
    const tree: any[] = [];

    for (const acc of accounts) {
      if (acc.parent_id === parentId) {
        const children = this.buildTree(
          accounts,
          acc.id,
        );

        tree.push({
          ...acc,
          children:
            children.length > 0
              ? children
              : [],
        });
      }
    }

    return tree.sort((a, b) =>
      a.code.localeCompare(b.code),
    );
  }

  async findOne(
    id: number,
  ): Promise<ChartOfAccount | null> {
    return this.repo.findOne({
      where: { id },
      relations: {
        parent: true,
      },
    });
  }

  async create(
    data: Partial<ChartOfAccount>,
  ): Promise<ChartOfAccount> {
    try {
      const accountData = {
        ...data,

        parent_id:
          data.parent_id ?? null,

        description:
          data.description ?? null,

        normal_balance:
          data.normal_balance ?? null,

        currency: 
          data.currency ?? null,

        allow_posting:
          data.allow_posting ?? false,

        is_group:
          data.is_group ?? false,

        is_default_control:
          data.is_default_control ?? false,

        is_active:
          data.is_active ?? true,

        is_locked:
          data.is_locked ?? false,
          

        system_account:
          data.system_account ?? false,
      } as Partial<ChartOfAccount>;

      const account = this.repo.create(accountData);

      return await this.repo.save(account);
    } catch (error) {
      console.error(
        'COA CREATE ERROR:',
        error,
      );
      throw error;
    }
  }

  async update(
    id: number,
    data: Partial<ChartOfAccount>,
  ): Promise<ChartOfAccount | null> {
    await this.repo.update(id, data);

    return this.findOne(id);
  }

  async delete(id: number): Promise<void> {
    await this.repo.delete(id);
  }

  async hasPostings(
    accountId: number,
  ): Promise<boolean> {
    // TODO:
    // Replace when GL module is implemented

    return false;
  }

  async findLedgerSummary(
    id: number,
  ): Promise<ChartOfAccount | null> {
    return this.repo.findOne({
      select: {
        id: true,
        code: true,
        name: true,
      },
      where: { id },
    });
  }

  async findByNameAndParent(
    name: string,
    parentId: number | null,
  ): Promise<ChartOfAccount | null> {
    return this.repo
      .createQueryBuilder('coa')
      .where('LOWER(coa.name) = LOWER(:name)', { name })
      .andWhere(
        parentId === null
          ? 'coa.parent_id IS NULL'
          : 'coa.parent_id = :parentId',
        { parentId },
      )
      .getOne();
  }
}