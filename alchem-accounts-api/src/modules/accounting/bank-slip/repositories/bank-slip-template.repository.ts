// src/modules/accounting/bank-slip/repositories/bank-slip-template.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BankSlipTemplate } from '../entities/bank-slip-template.entity';

@Injectable()
export class BankSlipTemplateRepository {
  constructor(
    @InjectRepository(BankSlipTemplate)
    private readonly repo: Repository<BankSlipTemplate>,
  ) {}

  getRepository(): Repository<BankSlipTemplate> {
    return this.repo;
  }

  /**
   * List all templates
   */
  async findAll(): Promise<BankSlipTemplate[]> {
    return this.repo.find({
      order: {
        template_no: 'ASC',
      },
    });
  }

  /**
   * Find template by ID
   */
  async findById(
    id: number,
  ): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({
      where: { id },
    });
  }

  /**
   * Find template assigned to bank
   */
  async findByBankId(
    bankId: number,
  ): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({
      where: {
        bank_id: bankId,
      },
    });
  }

  /**
   * Find template using template UID
   */
  async findByTemplateUid(
    templateUid: string,
  ): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({
      where: {
        template_uid: templateUid,
      },
    });
  }

  /**
   * Optional helper
   * Find by bank code if your entity stores it.
   */
  async findByBankCode(
    bankCode: string,
  ): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({
      where: {
        bank_code: bankCode,
      } as any,
    });
  }

  /**
   * Generator always calls this.
   */
  async findAssignedTemplate(
    bankId: number,
  ): Promise<BankSlipTemplate | null> {
    return this.findByBankId(bankId);
  }

  /**
   * Check whether UID already exists.
   */
  async existsTemplateUid(
    templateUid: string,
  ): Promise<boolean> {
    const count = await this.repo.count({
      where: {
        template_uid: templateUid,
      },
    });

    return count > 0;
  }

  /**
   * Check if bank already assigned.
   */
  async isBankAssigned(
    bankId: number,
  ): Promise<boolean> {
    const count = await this.repo.count({
      where: {
        bank_id: bankId,
      },
    });

    return count > 0;
  }

  /**
   * Remove assignment from existing template.
   */
  async clearBank(
    bankId: number,
  ): Promise<void> {
    await this.repo.update(
      {
        bank_id: bankId,
      },
      {
        bank_id: null,
      },
    );
  }

  /**
   * Assign bank to template.
   */
  async assignBank(
    templateId: number,
    bankId: number | null,
  ): Promise<BankSlipTemplate | null> {
    if (bankId !== null) {
      await this.clearBank(bankId);
    }

    await this.repo.update(templateId, {
      bank_id: bankId,
    });

    return this.findById(templateId);
  }

  /**
   * Remove bank assignment.
   */
  async unassignBank(
    templateId: number,
  ): Promise<void> {
    await this.repo.update(templateId, {
      bank_id: null,
    });
  }

  /**
   * Create template.
   */
  async create(
    data: Partial<BankSlipTemplate>,
  ): Promise<BankSlipTemplate> {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  /**
   * Save template.
   */
  async save(
    template: BankSlipTemplate,
  ): Promise<BankSlipTemplate> {
    return this.repo.save(template);
  }

  /**
   * Delete template.
   */
  async delete(
    id: number,
  ): Promise<void> {
    await this.repo.delete(id);
  }
}