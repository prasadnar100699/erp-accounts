// src/modules/accounting/general-ledger/repositories/voucher.repository.ts
// Dedicated repository for Voucher Drill-Down. Deliberately separate from
// GeneralLedgerRepository — no ledger transformation logic is reused here.
// Fetches the FULL set of journal lines for a journal_id, unfiltered by
// any single ledger account (matches Tally-style voucher view).

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';
import {
  VoucherDetailsResponseDto,
  VoucherLineResponseDto,
} from '../dto/voucher-details-response.dto';

@Injectable()
export class VoucherRepository {
  constructor(
    @InjectRepository(JournalEntry)
    private readonly journalRepo: Repository<JournalEntry>,
  ) {}

  async findVoucherDetails(
    journalId: number,
  ): Promise<VoucherDetailsResponseDto | null> {
    const journal: any = await this.journalRepo
      .createQueryBuilder('je')
      .where('je.id = :journalId', { journalId })
      .getOne();

    if (!journal) {
      return null;
    }

    const lines = await this.fetchLines(journalId);

    const totalDebit = lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);
    const totalCredit = lines.reduce((sum, l) => sum + Number(l.credit || 0), 0);

    // JournalEntry has no `posting_date` column — the actual field is `date`.
    // It also has no `created_by` / `approval_status` columns at all: the
    // closest we have is `posted_by` (the user who POSTED it, not created
    // it — there's no creator-tracking field on this table) and the boolean
    // `is_posted`, from which status is derived the same way
    // voucher.service.ts already does for the journals list/detail endpoints.
    const isReversal = !!journal.reference_number?.startsWith('REV-');
    const status = isReversal ? 'reversed' : journal.is_posted ? 'posted' : 'draft';

    return {
      journal_id: journal.id,
      voucher_no:
        journal.voucher_number || journal.reference_number || `JRN-${journal.id}`,
      voucher_type: journal.voucher_type || 'JOURNAL',
      posting_date: journal.date,
      reference_number: journal.reference_number ?? null,
      reference_type: journal.reference_type ?? null,
      created_by: journal.posted_by != null ? String(journal.posted_by) : null,
      approval_status: status,
      currency: journal.currency ?? null,
      exchange_rate: journal.exchange_rate ?? null,
      description: journal.description ?? null,
      narration: journal.description ?? null,
      total_debit: totalDebit,
      total_credit: totalCredit,
      is_balanced: Math.abs(totalDebit - totalCredit) < 0.005,
      lines,
    };
  }

  /**
   * Fetches all journal_lines for a journal, joined to chart_of_accounts.
   * Optional analytical columns (cost_center/department/project/remarks)
   * are attempted first; if they don't exist on this schema yet, we fall
   * back to the core column set so this never hard-crashes the endpoint.
   */
  private async fetchLines(journalId: number): Promise<VoucherLineResponseDto[]> {
    const baseQb = () =>
      this.journalRepo.manager
        .createQueryBuilder()
        .from('journal_lines', 'jl')
        .leftJoin('chart_of_accounts', 'coa', 'coa.id = jl.account_id')
        .where('jl.journal_id = :journalId', { journalId })
        .orderBy('jl.id', 'ASC');

    try {
      const raw = await baseQb()
        .select([
          'jl.id AS line_id',
          'jl.account_id AS account_id',
          'jl.debit AS debit',
          'jl.credit AS credit',
          'jl.cost_center AS cost_center',
          'jl.department AS department',
          'jl.project AS project',
          'jl.remarks AS remarks',
          'coa.code AS account_code',
          'coa.name AS account_name',
        ])
        .getRawMany();

      return this.mapLines(raw);
    } catch {
      // Optional analytical columns not present on this schema — retry
      // with the guaranteed core columns only.
      const raw = await baseQb()
        .select([
          'jl.id AS line_id',
          'jl.account_id AS account_id',
          'jl.debit AS debit',
          'jl.credit AS credit',
          'coa.code AS account_code',
          'coa.name AS account_name',
        ])
        .getRawMany();

      return this.mapLines(raw);
    }
  }

  private mapLines(raw: any[]): VoucherLineResponseDto[] {
    return raw.map((r) => ({
      line_id: Number(r.line_id),
      account_id: Number(r.account_id),
      account_code: r.account_code || '',
      account_name: r.account_name || '',
      debit: parseFloat(r.debit || 0),
      credit: parseFloat(r.credit || 0),
      cost_center: r.cost_center ?? null,
      department: r.department ?? null,
      project: r.project ?? null,
      remarks: r.remarks ?? null,
    }));
  }
}