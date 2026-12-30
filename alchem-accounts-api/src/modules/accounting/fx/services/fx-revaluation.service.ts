// src/modules/accounting/fx/services/fx-revaluation.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { FxRevaluationRepository } from '../repositories/fx-revaluation.repository';
import { FxInvoiceRepository } from '../repositories/fx-invoice.repository';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import {
  RevaluableItem,
  RevaluationAccountingLine,
  RevaluationPreviewResult,
} from '../interfaces/fx-revaluation-preview.interface';

const LOCAL_CURRENCY = 'BIF';
const MODULE = 'AP';

@Injectable()
export class FxRevaluationService {
  constructor(
    private readonly fxRevaluationRepository: FxRevaluationRepository,
    private readonly fxInvoiceRepository: FxInvoiceRepository,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  /**
   * Resolves the fiscal period for the revaluation date (falls back to the
   * current fiscal period if no period covers that date) and rejects locked
   * periods. Handled in the backend so it doesn't depend on the browser's
   * current_fiscal_period_id.
   */
  private async resolveFiscalPeriodId(revaluationDate: string): Promise<number> {
    // Local-time midnight so the DB driver doesn't shift the calendar day.
    const target = new Date(`${revaluationDate}T00:00:00`);
    const period = await this.fiscalPeriodService.getFiscalPeriodForDate(target);

    if (!period) {
      throw new BadRequestException(
        `No fiscal period is configured for ${revaluationDate}`,
      );
    }

    // Throws if the period is locked / closed.
    await this.fiscalPeriodService.validateFiscalPeriod(period.id);

    return period.id;
  }

  async getRevaluationPreview(revaluationDate: string, companyKey: number, module = 'AP'): Promise<RevaluationPreviewResult> {
    const existingRun = await this.fxRevaluationRepository.findPostedRun(
      companyKey,
      'AP',
      revaluationDate,
    );

    if (existingRun) {
      throw new BadRequestException(
        `Revaluation already posted for ${revaluationDate}`,
      );
    }

    const invoices = await this.fxInvoiceRepository.findApInvoicesForRevaluationPreview(LOCAL_CURRENCY, companyKey);

    const validItems: RevaluableItem[] = [];
    let totalGain = 0;
    let totalLoss = 0;

    for (const row of invoices) {
      const invoiceRate = Number(row.invoice_fx_rate);
      const paymentRate = Number(row.payment_fx_rate);
      const invoiceAmount = Number(row.total_amount ?? 0);

      const supplierAccountId =
        await this.supplierLedgerService.ensureSupplierLedger(
          Number(row.supplier_key),
          undefined,
          companyKey,
        );

      const realizedFx = invoiceAmount * (paymentRate - invoiceRate);

      if (Math.round(realizedFx * 100) / 100 === 0) continue;

      let impact: 'GAIN' | 'LOSS';
      if (realizedFx > 0) {
        impact = 'LOSS';
        totalLoss += Math.abs(realizedFx);
      } else {
        impact = 'GAIN';
        totalGain += Math.abs(realizedFx);
      }

      validItems.push({
        invoice_id: row.source_invoice_id,
        invoice_no: row.invoice_number,
        invoice_date: row.invoice_date,
        payment_date: row.payment_date,
        supplier_key: row.supplier_key,
        supplier_account_id: supplierAccountId,
        currency: row.currency_code,
        invoice_amount: round2(invoiceAmount),
        paid_amount: round2(invoiceAmount),
        invoice_fx_rate: invoiceRate,
        payment_fx_rate: paymentRate,
        realized_fx: round2(realizedFx),
        impact,
      });
    }

    return {
      success: true,
      module: 'AP',
      revaluation_date: revaluationDate,
      base_currency: LOCAL_CURRENCY,
      revaluable_count: validItems.length,
      incomplete_count: 0,
      summary: {
        total_gain: round2(totalGain),
        total_loss: round2(totalLoss),
        net_effect: round2(totalGain - totalLoss),
      },
      revaluable_items: validItems,
      incomplete_items: [],
    };
  }

  async getRevaluationAccountingPreview(revaluationDate: string, companyKey: number) {
    const preview = await this.getRevaluationPreview(revaluationDate, companyKey, MODULE);

    const mappingRows = await this.fxRevaluationRepository.findAccountMapping(companyKey, 'AP');
    const mapping = mappingRows[0];

    if (!mapping) {
      throw new BadRequestException('FX Account Mapping not configured for AP');
    }

    const gainAccountId = mapping.gain_account_id;
    const lossAccountId = mapping.loss_account_id;

    const gainAccount = await this.fxRevaluationRepository.findChartOfAccount(gainAccountId);
    const lossAccount = await this.fxRevaluationRepository.findChartOfAccount(lossAccountId);

    const accountingLines: RevaluationAccountingLine[] = [];
    let totalGain = 0;
    let totalLoss = 0;

    for (const item of preview.revaluable_items) {
      const amount = Math.abs(Number(item.realized_fx));
      if (amount === 0) continue;

      if (item.impact === 'LOSS') {
        totalLoss += amount;
        accountingLines.push({
          invoice_id: item.invoice_id,
          invoice_no: item.invoice_no,
          account_id: lossAccountId,
          account_code: lossAccount?.code ?? null,
          account_name: lossAccount?.name ?? 'Exchange Loss',
          entry_type: 'DR',
          debit: round2(amount),
          credit: 0,
          description: `Realized FX Loss - ${item.invoice_no}`,
        });
      } else {
        totalGain += amount;
        accountingLines.push({
          invoice_id: item.invoice_id,
          invoice_no: item.invoice_no,
          account_id: gainAccountId,
          account_code: gainAccount?.code ?? null,
          account_name: gainAccount?.name ?? 'Exchange Gain',
          entry_type: 'CR',
          debit: 0,
          credit: round2(amount),
          description: `Realized FX Gain - ${item.invoice_no}`,
        });
      }
    }

    return {
      success: true,
      module: 'AP',
      revaluation_date: revaluationDate,
      base_currency: preview.base_currency,
      summary: preview.summary,
      revaluable_count: preview.revaluable_count,
      gain_account: {
        id: gainAccountId,
        code: gainAccount?.code ?? null,
        name: gainAccount?.name ?? null,
      },
      loss_account: {
        id: lossAccountId,
        code: lossAccount?.code ?? null,
        name: lossAccount?.name ?? null,
      },
      accounting_lines: accountingLines,
      accounting_summary: {
        total_gain: round2(totalGain),
        total_loss: round2(totalLoss),
        net_effect: round2(totalGain - totalLoss),
      },
    };
  }

  /**
   * Follows the Python original's approach: manual QueryRunner-based inserts
   * into journal_entries/journal_lines/general_ledger_entries rather than
   * routing through EventPostingService. Kept this way pending confirmation
   * on whether to register a proper accounting event for FX revaluation —
   * the gain/loss account here is resolved dynamically per invoice (not a
   * fixed mapping-line lookup), which doesn't map cleanly onto the existing
   * accounting_event_mapping_line engine without further design work.
   */
  async postRevaluation(revaluationDate: string, companyKey: number) {
    const fiscalPeriodId =
      await this.resolveFiscalPeriodId(revaluationDate);

    const mappingRows =
      await this.fxRevaluationRepository.findAccountMapping(companyKey, MODULE);

    if (!mappingRows[0]) {
      throw new BadRequestException(
        'FX Account Mapping not configured for AP',
      );
    }

    const queryRunner: QueryRunner =
      this.fxRevaluationRepository.createQueryRunner();

    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const voucherNo =
        `FX-AP-${revaluationDate.replace(/-/g, '')}`;

      // Lock and check for an existing run for this company/date.
      const existingRun =
        await this.fxRevaluationRepository.findRunForUpdate(
          queryRunner,
          companyKey,
          MODULE,
          revaluationDate,
        );

      if (
        existingRun &&
        (
          Number(existingRun.reversed) === 1 ||
          existingRun.status === 'REVERSED'
        )
      ) {
        throw new BadRequestException(
          `FX Revaluation for ${revaluationDate} was reversed. Create a separate approved correction instead.`,
        );
      }

      // Calculate the latest amounts.
      const preview = await this.getRevaluationPreview(revaluationDate, companyKey, MODULE);
      const accounting =
        await this.getRevaluationAccountingPreview(revaluationDate, companyKey);

      let runId: number;
      let journalId: number;

      const existingJournal =
        await this.fxRevaluationRepository.findJournalForUpdate(
          queryRunner,
          voucherNo,
          companyKey,
        );

      if (existingRun) {
        // Reuse the original run.
        runId = Number(existingRun.id);

        if (!existingJournal) {
          throw new BadRequestException(
            `Existing FX run ${runId} has no corresponding journal. Please reconcile it before reposting.`,
          );
        }

        journalId = Number(existingJournal.id);

        // Update existing run totals.
        await this.fxRevaluationRepository.updateRun(
          queryRunner,
          runId,
          companyKey,
          preview.summary.total_gain,
          preview.summary.total_loss,
        );

        // Update the original journal header.
        await this.fxRevaluationRepository.updateJournalEntry(
          queryRunner,
          journalId,
          {
            date: revaluationDate,
            description: `FX Revaluation ${revaluationDate}`,
            company_id: companyKey,
            fiscal_period_id: fiscalPeriodId,
            voucher_number: voucherNo,
            reference_number: voucherNo,
          },
        );

        // Remove the previous posting details before rebuilding them.
        await this.fxRevaluationRepository.clearExistingPosting(
          queryRunner,
          journalId,
          runId,
        );
      } else {
        // Do not create a new run if an orphan journal already exists.
        if (existingJournal) {
          throw new BadRequestException(
            `FX journal ${voucherNo} exists without a matching revaluation run. Please reconcile it before posting.`,
          );
        }

        // First posting for this date.
        runId = await this.fxRevaluationRepository.createRun(
          queryRunner,
          {
            company_key: companyKey,
            module: MODULE,
            revaluation_date: revaluationDate,
            total_gain: preview.summary.total_gain,
            total_loss: preview.summary.total_loss,
          },
        );

        journalId =
          await this.fxRevaluationRepository.createJournalEntry(
            queryRunner,
            {
              date: revaluationDate,
              description: `FX Revaluation ${revaluationDate}`,
              company_id: companyKey,
              fiscal_period_id: fiscalPeriodId,
              voucher_number: voucherNo,
              reference_number: voucherNo,
            },
          );
      }

      // Rebuild journal lines and GL entries on the SAME journal.
      for (const line of accounting.accounting_lines) {
        await this.fxRevaluationRepository.insertJournalLine(
          queryRunner,
          {
            journal_id: journalId,
            fiscal_period_id: fiscalPeriodId,
            account_id: line.account_id,
            debit: line.debit,
            credit: line.credit,
            description: line.description,
          },
        );

        await this.fxRevaluationRepository.insertGeneralLedgerEntry(
          queryRunner,
          {
            account_id: line.account_id,
            fiscal_period_id: fiscalPeriodId,
            debit: line.debit,
            credit: line.credit,
            company_id: companyKey,
            run_id: runId,
            reference_number: voucherNo,
            description: line.description,
            journal_id: journalId,
          },
        );
      }

      // Rebuild invoice-level audit details for the SAME run.
      for (const item of preview.revaluable_items) {
        await this.fxRevaluationRepository.insertRevaluationLine(
          queryRunner,
          {
            run_id: runId,
            source_invoice_id: item.invoice_id,
            party_key: item.supplier_key,
            old_rate: item.invoice_fx_rate,
            new_rate: item.payment_fx_rate,
            foreign_amount: item.invoice_amount,
            variance: Math.abs(item.realized_fx),
          },
        );
      }

      await queryRunner.commitTransaction();

      return {
        success: true,
        run_id: runId,
        journal_id: journalId,
        voucher_number: voucherNo,
        fiscal_period_id: fiscalPeriodId,
        updated_existing: !!existingRun,
        message: existingRun
          ? 'Existing FX Revaluation updated successfully'
          : 'FX Revaluation posted successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async reverseRevaluation(runId: number, companyKey: number) {
    const run = await this.fxRevaluationRepository.findRunById(runId, companyKey);
    if (!run) {
      throw new NotFoundException('Revaluation run not found');
    }
    if (run.reversed) {
      throw new BadRequestException('Revaluation already reversed');
    }

    const voucherNoOfOriginal = `FX-AP-${String(run.revaluation_date).replace(/-/g, '')}`;
    const journal = await this.fxRevaluationRepository.findJournalByVoucherNumber(voucherNoOfOriginal, companyKey);
    if (!journal) {
      throw new BadRequestException('Original journal not found');
    }

    const reversalVoucher = `FXREV-${runId}`;

    const queryRunner: QueryRunner = this.fxRevaluationRepository.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const reversalJournalId = await this.fxRevaluationRepository.createReversalJournalEntry(
        queryRunner,
        {
          description: `FX Revaluation Reversal Run #${runId}`,
          reference_id: runId,
          company_id: companyKey,
          voucher_number: reversalVoucher,
          // Same period as the original journal (its lines/GL rows are copied below).
          fiscal_period_id: journal.fiscal_period_id ?? null,
        },
      );

      const lines = await this.fxRevaluationRepository.findJournalLinesByJournalId(journal.id);
      for (const line of lines) {
        await this.fxRevaluationRepository.insertReversalJournalLine(queryRunner, {
          journal_id: reversalJournalId,
          fiscal_period_id: line.fiscal_period_id,
          account_id: line.account_id,
          debit: Number(line.credit),
          credit: Number(line.debit),
          description: `Reversal - ${line.line_description}`,
        });
      }

      const glEntries = await this.fxRevaluationRepository.findGeneralLedgerEntriesByJournalId(
        journal.id,
      );
      for (const gl of glEntries) {
        await this.fxRevaluationRepository.insertReversalGeneralLedgerEntry(queryRunner, {
          account_id: gl.account_id,
          fiscal_period_id: gl.fiscal_period_id,
          debit: Number(gl.credit),
          credit: Number(gl.debit),
          company_id: gl.company_id,
          branch_id: gl.branch_id,
          currency: gl.currency,
          exchange_rate: gl.exchange_rate,
          reference_id: runId,
          reference_number: reversalVoucher,
          description: `Reversal - ${gl.description}`,
          journal_entry_id: reversalJournalId,
        });
      }

      await this.fxRevaluationRepository.markRunReversed(runId, companyKey, reversalJournalId);
      await queryRunner.commitTransaction();

      return {
        success: true,
        run_id: runId,
        reversal_journal_id: reversalJournalId,
        voucher_number: reversalVoucher,
        message: 'FX Revaluation reversed successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async getFxHistory(companyKey: number, skip = 0, limit = 20) {
    const total = await this.fxRevaluationRepository.countHistory(companyKey);
    const rows = await this.fxRevaluationRepository.findHistoryPaginated(skip, limit, companyKey);

    const data = rows.map((row: any) => ({
      run_id: row.run_id,
      module: row.module,
      revaluation_date: String(row.revaluation_date),
      total_gain: Number(row.total_gain ?? 0),
      total_loss: Number(row.total_loss ?? 0),
      net_effect: Number(row.total_gain ?? 0) - Number(row.total_loss ?? 0),
      journal_number: row.voucher_number,
      created_by: row.created_by || '',
      created_at: row.created_at ? String(row.created_at) : null,
    }));

    return { success: true, data, total, skip, limit };
  }

  async getFxHistoryDetail(runId: number, companyKey: number) {
    const run = await this.fxRevaluationRepository.findRunById(runId, companyKey);
    if (!run) {
      throw new NotFoundException('Revaluation run not found');
    }

    const lines = await this.fxRevaluationRepository.findRevaluationLinesByRunId(runId);

    const voucherNo = `FX-AP-${String(run.revaluation_date).replace(/-/g, '')}`;
    const journal = await this.fxRevaluationRepository.findJournalByVoucherNumber(voucherNo, companyKey);

    return {
      success: true,
      run: {
        run_id: run.id,
        module: run.module,
        revaluation_date: String(run.revaluation_date),
        total_gain: Number(run.total_gain ?? 0),
        total_loss: Number(run.total_loss ?? 0),
        net_effect: Number(run.total_gain ?? 0) - Number(run.total_loss ?? 0),
        status: run.status,
        created_by: run.created_by,
        created_at: String(run.created_at),
        reversed_at: run.reversed_at ? String(run.reversed_at) : null,
      },
      journal: {
        journal_id: journal?.id ?? null,
        voucher_number: journal?.voucher_number ?? null,
      },
      // fx_revaluation_lines only stores old_rate/new_rate/foreign_amount/
      // variance/party_key/source_invoice_id — the richer per-invoice fields
      // (invoice_no, currency, invoice_amount, etc.) were never persisted
      // and aren't real columns, so they're reported as null here rather
      // than read off a nonexistent entity property.
      lines: lines.map((l) => ({
        invoice_id: l.source_invoice_id,
        invoice_no: null,
        currency: null,
        invoice_amount: l.foreign_amount != null ? Number(l.foreign_amount) : null,
        paid_amount: null,
        outstanding_amount: null,
        invoice_fx_rate: l.old_rate != null ? Number(l.old_rate) : null,
        payment_fx_rate: l.new_rate != null ? Number(l.new_rate) : null,
        revaluation_rate: null,
        realized_fx: l.variance != null ? Number(l.variance) : null,
        unrealized_fx: null,
        total_fx: l.variance != null ? Number(l.variance) : null,
        impact: null,
      })),
    };
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
