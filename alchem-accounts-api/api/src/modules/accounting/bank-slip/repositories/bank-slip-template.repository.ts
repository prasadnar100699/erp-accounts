// src/modules/accounting/bank-slip/repositories/bank-slip-template.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { BankSlipTemplate } from '../entities/bank-slip-template.entity';
import { BankSlipTemplateAssignment } from '../../entities/bank-slip-template-assignment.entity';

@Injectable()
export class BankSlipTemplateRepository {
  constructor(
    @InjectRepository(BankSlipTemplate)
    private readonly repo: Repository<BankSlipTemplate>,
    @InjectRepository(BankSlipTemplateAssignment)
    private readonly assignmentRepo: Repository<BankSlipTemplateAssignment>,
  ) {}

  getRepository(): Repository<BankSlipTemplate> {
    return this.repo;
  }

  async findAll(): Promise<BankSlipTemplate[]> {
    return this.repo.find({ order: { template_no: 'ASC' } });
  }

  async findById(id: number): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({ where: { id } });
  }

  async findByTemplateUid(templateUid: string): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({ where: { template_uid: templateUid } });
  }

  async findByBankCode(bankCode: string): Promise<BankSlipTemplate | null> {
    return this.repo.findOne({ where: { slip_module: bankCode } as any });
  }

  async existsTemplateUid(templateUid: string): Promise<boolean> {
    const count = await this.repo.count({ where: { template_uid: templateUid } });
    return count > 0;
  }

  async create(data: Partial<BankSlipTemplate>): Promise<BankSlipTemplate> {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  async save(template: BankSlipTemplate): Promise<BankSlipTemplate> {
    return this.repo.save(template);
  }

  async delete(id: number): Promise<void> {
    await this.repo.delete(id);
  }

  // ── Many-to-many assignment methods ─────────────────────────────────────

  /** All bank IDs a template is currently assigned to. */
  async findBanksForTemplate(templateId: number): Promise<number[]> {
    const rows = await this.assignmentRepo.find({ where: { template_id: templateId } });
    return rows.map((r) => r.bank_id);
  }

  /** All templates currently assigned to a bank. */
  async findTemplatesForBank(bankId: number): Promise<BankSlipTemplate[]> {
    const assignments = await this.assignmentRepo.find({ where: { bank_id: bankId } });
    const templateIds = assignments.map((a) => a.template_id);
    if (templateIds.length === 0) return [];
    return this.repo.findBy({ id: In(templateIds) });
  }

  /**
   * Bulk map: templateId -> bank_ids[], for listing all templates with their
   * assigned banks in a single query (avoids N+1 when building GET /bank-slip-templates).
   */
  async findAllAssignments(): Promise<Map<number, number[]>> {
    const rows = await this.assignmentRepo.find();
    const map = new Map<number, number[]>();
    for (const row of rows) {
      const existing = map.get(row.template_id) ?? [];
      existing.push(row.bank_id);
      map.set(row.template_id, existing);
    }
    return map;
  }

  /** First/"default" assignment for a bank — used by the slip generator. */
  async findAssignedTemplate(bankId: number): Promise<BankSlipTemplate | null> {
    const assignment = await this.assignmentRepo.findOne({
      where: { bank_id: bankId },
      order: { created_at: 'ASC' },
    });
    if (!assignment) return null;
    return this.findById(assignment.template_id);
  }

  async isBankAssigned(bankId: number): Promise<boolean> {
    const count = await this.assignmentRepo.count({ where: { bank_id: bankId } });
    return count > 0;
  }

  async assignToBank(templateId: number, bankId: number): Promise<void> {
    const exists = await this.assignmentRepo.findOne({
      where: { template_id: templateId, bank_id: bankId },
    });
    if (!exists) {
      await this.assignmentRepo.save(
        this.assignmentRepo.create({ template_id: templateId, bank_id: bankId }),
      );
    }
  }

  async unassignFromBank(templateId: number, bankId: number): Promise<void> {
    await this.assignmentRepo.delete({ template_id: templateId, bank_id: bankId });
  }

  /** Remove every assignment for a bank (e.g. before a bulk re-assign). */
  async clearBank(bankId: number): Promise<void> {
    await this.assignmentRepo.delete({ bank_id: bankId });
  }

  /** Remove every assignment for a template (e.g. before deleting it). */
  async clearTemplate(templateId: number): Promise<void> {
    await this.assignmentRepo.delete({ template_id: templateId });
  }
}