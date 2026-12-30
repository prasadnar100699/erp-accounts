// src/modules/accounting/fx/repositories/fx-revaluation.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, QueryRunner } from 'typeorm';
import { FxRevaluationRun } from '../entities/fx-revaluation-run.entity';
import { FxRevaluationLine } from '../entities/fx-revaluation-line.entity';

@Injectable()
export class FxRevaluationRepository {
  constructor(
    @InjectRepository(FxRevaluationRun)
    private readonly runRepo: Repository<FxRevaluationRun>,

    @InjectRepository(FxRevaluationLine)
    private readonly lineRepo: Repository<FxRevaluationLine>,

    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async findPostedRun(companyKey: number, module: string, revaluationDate: string): Promise<FxRevaluationRun | null> {
    return this.runRepo.findOne({
      where: { company_key: companyKey, module, revaluation_date: revaluationDate, status: 'POSTED' },
    });
  }

  async findAccountMapping(companyKey: number, module: string) {
    return this.dataSource.query(
      `SELECT gain_account_id, loss_account_id FROM fx_account_mapping WHERE company_key = ? AND module = ? LIMIT 1`,
      [companyKey, module],
    );
  }

  async findChartOfAccount(id: number) {
    const rows = await this.dataSource.query(
      `SELECT id, code, name FROM chart_of_accounts WHERE id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async createRun(
    queryRunner: QueryRunner,
    data: {
      company_key: number;
      module: string;
      revaluation_date: string;
      total_gain: number;
      total_loss: number;
    },
  ): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO fx_revaluation_run
      (company_key, module, revaluation_date, total_gain, total_loss, status)
      VALUES (?, ?, ?, ?, ?, 'POSTED')
      `,
      [data.company_key, data.module, data.revaluation_date, data.total_gain, data.total_loss],
    );
    return result.insertId;
  }

  async createJournalEntry(
    queryRunner: QueryRunner,
    data: {
      date: string;
      description: string;
      company_id: number;
      fiscal_period_id: number;
      voucher_number: string;
      reference_number: string;
    },
  ): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO journal_entries
      (date, description, company_id, fiscal_period_id, currency, voucher_type, voucher_number,
       reference_type, reference_number, is_posted, is_system_generated)
      VALUES (?, ?, ?, ?, 'BIF', 'FX_REVAL', ?, 'FX_REVALUATION', ?, 1, 1)
      `,
      [
        data.date,
        data.description,
        data.company_id,
        data.fiscal_period_id,
        data.voucher_number,
        data.reference_number,
      ],
    );
    return result.insertId;
  }

  async insertJournalLine(
    queryRunner: QueryRunner,
    data: {
      journal_id: number;
      fiscal_period_id: number;
      account_id: number;
      debit: number;
      credit: number;
      description: string;
    },
  ): Promise<void> {
    await queryRunner.manager.query(
      `
      INSERT INTO journal_lines (journal_id, fiscal_period_id, account_id, debit, credit, line_description)
      VALUES (?, ?, ?, ?, ?, ?)
      `,
      [
        data.journal_id,
        data.fiscal_period_id,
        data.account_id,
        data.debit,
        data.credit,
        data.description,
      ],
    );
  }

  async insertGeneralLedgerEntry(
    queryRunner: QueryRunner,
    data: {
      account_id: number;
      fiscal_period_id: number;
      debit: number;
      credit: number;
      company_id: number;
      run_id: number;
      reference_number: string;
      description: string;
      journal_id: number;
    },
  ): Promise<void> {
    await queryRunner.manager.query(
      `
      INSERT INTO general_ledger_entries
      (posting_date, account_id, fiscal_period_id, debit, credit, company_id, currency,
       reference_type, reference_id, reference_number, description, journal_entry_id)
      VALUES (NOW(), ?, ?, ?, ?, ?, 'BIF', 'FX_REVALUATION', ?, ?, ?, ?)
      `,
      [
        data.account_id,
        data.fiscal_period_id,
        data.debit,
        data.credit,
        data.company_id,
        data.run_id,
        data.reference_number,
        data.description,
        data.journal_id,
      ],
    );
  }

  async insertRevaluationLine(
    queryRunner: QueryRunner,
    data: {
      run_id: number;
      source_invoice_id: number;
      party_key: number;
      old_rate: number;
      new_rate: number;
      foreign_amount: number;
      variance: number;
    },
  ): Promise<void> {
    await queryRunner.manager.query(
      `
      INSERT INTO fx_revaluation_lines
      (run_id, source_invoice_id, party_key, old_rate, new_rate, foreign_amount, variance)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        data.run_id,
        data.source_invoice_id,
        data.party_key,
        data.old_rate,
        data.new_rate,
        data.foreign_amount,
        data.variance,
      ],
    );
  }

  async findRunById(runId: number, companyKey: number): Promise<FxRevaluationRun | null> {
    return this.runRepo.findOne({ where: { id: runId, company_key: companyKey } });
  }

  async findJournalByVoucherNumber(voucherNumber: string, companyKey: number) {
    const rows = await this.dataSource.query(
      `
      SELECT * FROM journal_entries
      WHERE reference_type = 'FX_REVALUATION' AND voucher_number = ? AND company_id = ?
      LIMIT 1
      `,
      [voucherNumber, companyKey],
    );
    return rows[0] ?? null;
  }

  async findJournalLinesByJournalId(journalId: number) {
    return this.dataSource.query(`SELECT * FROM journal_lines WHERE journal_id = ?`, [journalId]);
  }

  async findGeneralLedgerEntriesByJournalId(journalId: number) {
    return this.dataSource.query(
      `SELECT * FROM general_ledger_entries WHERE journal_entry_id = ?`,
      [journalId],
    );
  }

  async createReversalJournalEntry(
    queryRunner: QueryRunner,
    data: {
      description: string;
      reference_id: number;
      company_id: number;
      voucher_number: string;
      fiscal_period_id: number | null;
    },
  ): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO journal_entries
      (date, description, company_id, currency, exchange_rate, fiscal_period_id, reference_type, reference_id,
       voucher_type, voucher_number, is_posted, is_system_generated, posted_at)
      VALUES (CURDATE(), ?, ?, 'BIF', 1, ?, 'FX_REVALUATION_REVERSAL', ?, 'JV', ?, 1, 1, NOW())
      `,
      [data.description, data.company_id, data.fiscal_period_id, data.reference_id, data.voucher_number],
    );
    return result.insertId;
  }

  async insertReversalJournalLine(
    queryRunner: QueryRunner,
    data: {
      journal_id: number;
      fiscal_period_id: number | null;
      account_id: number;
      debit: number;
      credit: number;
      description: string;
    },
  ): Promise<void> {
    await queryRunner.manager.query(
      `
      INSERT INTO journal_lines
      (journal_id, fiscal_period_id, account_id, debit, credit, line_description)
      VALUES (?, ?, ?, ?, ?, ?)
      `,
      [
        data.journal_id,
        data.fiscal_period_id,
        data.account_id,
        data.debit,
        data.credit,
        data.description,
      ],
    );
  }

  async insertReversalGeneralLedgerEntry(
    queryRunner: QueryRunner,
    data: {
      account_id: number;
      fiscal_period_id: number | null;
      debit: number;
      credit: number;
      company_id: number;
      branch_id: number | null;
      currency: string;
      exchange_rate: number;
      reference_id: number;
      reference_number: string;
      description: string;
      journal_entry_id: number;
    },
  ): Promise<void> {
    await queryRunner.manager.query(
      `
      INSERT INTO general_ledger_entries
      (posting_date, account_id, fiscal_period_id, debit, credit, company_id, branch_id,
       currency, exchange_rate, reference_type, reference_id, reference_number,
       description, journal_entry_id, created_at)
      VALUES (NOW(), ?, ?, ?, ?, ?, ?, ?, ?, 'FX_REVALUATION_REVERSAL', ?, ?, ?, ?, NOW())
      `,
      [
        data.account_id,
        data.fiscal_period_id,
        data.debit,
        data.credit,
        data.company_id,
        data.branch_id,
        data.currency,
        data.exchange_rate,
        data.reference_id,
        data.reference_number,
        data.description,
        data.journal_entry_id,
      ],
    );
  }

  async markRunReversed(runId: number, companyKey: number, reversalJournalId: number): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE fx_revaluation_run
      SET reversed = 1, status = 'REVERSED', reversed_at = NOW(), reversal_journal_id = ?
      WHERE id = ? AND company_key = ?
      `,
      [reversalJournalId, runId, companyKey],
    );
  }

  async findHistoryPaginated(skip: number, limit: number, companyKey: number) {
    return this.dataSource.query(
      `
      SELECT
          r.id AS run_id, r.module, r.revaluation_date, r.total_gain, r.total_loss,
          r.status, r.created_by, r.created_at, j.id AS journal_id, j.voucher_number
      FROM fx_revaluation_run r
      LEFT JOIN journal_entries j
          ON j.reference_type = 'FX_REVALUATION' AND j.reference_id = r.id AND j.company_id = r.company_key
      WHERE r.company_key = ?
      ORDER BY r.id DESC
      LIMIT ? OFFSET ?
      `,
      [companyKey, limit, skip],
    );
  }

  async countHistory(companyKey: number): Promise<number> {
    const result = await this.dataSource.query(`SELECT COUNT(*) AS cnt FROM fx_revaluation_run WHERE company_key = ?`, [companyKey]);
    return Number(result[0]?.cnt ?? 0);
  }

  async findRevaluationLinesByRunId(runId: number): Promise<FxRevaluationLine[]> {
    // If sorting by the relation ID or internal row ID
    return this.lineRepo.find({
      where: { run_id: runId },
      order: { source_invoice_id: 'ASC' }
    });
  }

  createQueryRunner(): QueryRunner {
    return this.dataSource.createQueryRunner();
  }

  async findRunForUpdate(
    queryRunner: QueryRunner,
    companyKey: number,
    module: string,
    revaluationDate: string,
  ) {
    const rows = await queryRunner.manager.query(
      `
      SELECT id, status, reversed
      FROM fx_revaluation_run
      WHERE company_key = ?
        AND module = ?
        AND revaluation_date = ?
      ORDER BY id DESC
      LIMIT 1
      FOR UPDATE
      `,
      [companyKey, module, revaluationDate],
    );

    return rows[0] ?? null;
  }

  async updateRun(
    queryRunner: QueryRunner,
    runId: number,
    companyKey: number,
    totalGain: number,
    totalLoss: number,
  ) {
    await queryRunner.manager.query(
      `
      UPDATE fx_revaluation_run
      SET total_gain = ?,
          total_loss = ?,
          status = 'POSTED'
      WHERE id = ? AND company_key = ?
      `,
      [totalGain, totalLoss, runId, companyKey],
    );
  }

  async updateJournalEntry(
    queryRunner: QueryRunner,
    journalId: number,
    data: {
      date: string;
      description: string;
      company_id: number;
      fiscal_period_id: number;
      voucher_number: string;
      reference_number: string;
    },
  ) {
    await queryRunner.manager.query(
      `
      UPDATE journal_entries
      SET date = ?,
          description = ?,
          company_id = ?,
          fiscal_period_id = ?,
          voucher_number = ?,
          reference_number = ?,
          is_posted = 1,
          is_system_generated = 1
      WHERE id = ?
        AND company_id = ?
        AND reference_type = 'FX_REVALUATION'
      `,
      [
        data.date,
        data.description,
        data.company_id,
        data.fiscal_period_id,
        data.voucher_number,
        data.reference_number,
        journalId,
        data.company_id,
      ],
    );
  }

  async findJournalForUpdate(
    queryRunner: QueryRunner,
    voucherNumber: string,
    companyKey: number,
  ) {
    const rows = await queryRunner.manager.query(
      `
      SELECT id, fiscal_period_id
      FROM journal_entries
      WHERE reference_type = 'FX_REVALUATION'
        AND voucher_number = ?
        AND company_id = ?
      LIMIT 1
      FOR UPDATE
      `,
      [voucherNumber, companyKey],
    );

    return rows[0] ?? null;
  }

  async clearExistingPosting(
    queryRunner: QueryRunner,
    journalId: number,
    runId: number,
  ) {
    // Remove old ledger rows linked to this journal.
    await queryRunner.manager.query(
      `
      DELETE FROM general_ledger_entries
      WHERE journal_entry_id = ?
        AND reference_type = 'FX_REVALUATION'
      `,
      [journalId],
    );

    // Remove old journal lines.
    await queryRunner.manager.query(
      `DELETE FROM journal_lines WHERE journal_id = ?`,
      [journalId],
    );

    // Remove old invoice-level FX audit details for this run.
    await queryRunner.manager.query(
      `DELETE FROM fx_revaluation_lines WHERE run_id = ?`,
      [runId],
    );
  }
}
