import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CoaPartyOpeningService } from './coa-party-opening.service';
import { CreatePartyOpeningBalanceDto } from '../dto/create-party-opening-balance.dto';

@Injectable()
export class PartyOpeningBalanceManagementService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly openingService: CoaPartyOpeningService,
  ) {}

  async create(dto: CreatePartyOpeningBalanceDto, userId?: number) {
    const debit = this.money(dto.debit, 'debit');
    const credit = this.money(dto.credit, 'credit');
    if (!dto.company_key?.trim()) throw new BadRequestException('company_key is required.');

    // A zero/zero opening is a valid no-op and must not create a journal.
    if (debit === 0 && credit === 0) {
      return { posted: false, message: 'Both opening amounts are zero. No journal was created.' };
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const mappingRows = await runner.query(
        `SELECT m.id, m.coa_account_id, c.code, c.name, c.is_group,
                c.is_active, c.allow_posting
           FROM party_coa_mapping m
           INNER JOIN chart_of_accounts c ON c.id = m.coa_account_id
          WHERE m.company_key = ? AND m.party_type = ? AND m.party_id = ?
            AND m.is_active = 1
          LIMIT 1 FOR UPDATE`,
        [dto.company_key.trim(), dto.party_type, dto.party_id],
      );
      if (!mappingRows?.length) {
        throw new NotFoundException('No active COA ledger is mapped to this party in the selected company. Link or create the party ledger first.');
      }
      const mapping = mappingRows[0];
      if (Number(mapping.is_group) === 1 || Number(mapping.is_active) !== 1 || Number(mapping.allow_posting) !== 1) {
        throw new BadRequestException('The mapped COA account is not an active postable ledger.');
      }

      const existing = await runner.query(
        `SELECT id, journal_entry_id, opening_debit, opening_credit
           FROM party_opening_balance_history
          WHERE company_key = ? AND party_type = ? AND party_id = ?
            AND fiscal_period_id = ? AND operation_status IN ('POSTED', 'UNPOSTED')
          ORDER BY revision_no DESC LIMIT 1 FOR UPDATE`,
        [dto.company_key.trim(), dto.party_type, dto.party_id, dto.fiscal_period_id],
      );
      if (existing?.length) {
        throw new ConflictException(
          `An opening balance is already recorded for this party and fiscal period (history ID ${existing[0].id}). Use a controlled reversal/adjustment process instead of recording another opening balance.`,
        );
      }

      const maxRows = await runner.query(
        `SELECT COALESCE(MAX(revision_no), 0) AS max_revision
           FROM party_opening_balance_history
          WHERE company_key = ? AND party_type = ? AND party_id = ?
            AND fiscal_period_id = ?`,
        [dto.company_key.trim(), dto.party_type, dto.party_id, dto.fiscal_period_id],
      );
      const revisionNo = Number(maxRows?.[0]?.max_revision ?? 0) + 1;
      const insertResult = await runner.query(
        `INSERT INTO party_opening_balance_history
          (company_key, party_type, party_id, coa_account_id, fiscal_period_id,
           opening_debit, opening_credit, effective_date, operation_status,
           revision_no, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, NOW())`,
        [dto.company_key.trim(), dto.party_type, dto.party_id, mapping.coa_account_id,
          dto.fiscal_period_id, debit, credit, dto.effective_date, revisionNo, userId ?? null],
      );
      const historyId = Number(insertResult?.insertId);
      if (!historyId) throw new BadRequestException('Unable to create opening balance history record.');

      const result = await this.openingService.postOpeningJournal(
        {
          batchId: historyId,
          sessionId: `PARTY-OPENING-${historyId}`,
          type: dto.party_type === 'CUSTOMER' ? 'CLIENT' : 'SUPPLIER',
          voucherDate: dto.effective_date,
          fiscalPeriodId: dto.fiscal_period_id,
          offsetAccountId: dto.offset_account_id,
          companyKey: dto.company_key.trim(),
          lines: [{
            accountId: Number(mapping.coa_account_id),
            accountCode: String(mapping.code),
            accountName: String(mapping.name),
            debit,
            credit,
            partyKey: Number(dto.party_id),
          }],
        },
        runner,
      );
      if (!result) throw new BadRequestException('Opening journal was not created.');

      await runner.query(
        `UPDATE party_opening_balance_history SET journal_entry_id = ? WHERE id = ?`,
        [result.journalEntryId, historyId],
      );
      await runner.commitTransaction();
      return {
        posted: true,
        party_type: dto.party_type,
        party_id: dto.party_id,
        company_key: dto.company_key.trim(),
        coa_account_id: Number(mapping.coa_account_id),
        opening_debit: debit,
        opening_credit: credit,
        journal_entry_id: result.journalEntryId,
        voucher_number: result.voucherNumber,
        fiscal_period_id: dto.fiscal_period_id,
        revision_no: revisionNo,
      };
    } catch (error) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  async history(companyKey: string, partyType: 'CUSTOMER' | 'SUPPLIER', partyId: number) {
    if (!companyKey?.trim()) throw new BadRequestException('company_key is required.');
    return this.dataSource.query(
      `SELECT h.*, c.code AS coa_code, c.name AS coa_name
         FROM party_opening_balance_history h
         LEFT JOIN chart_of_accounts c ON c.id = h.coa_account_id
        WHERE h.company_key = ? AND h.party_type = ? AND h.party_id = ?
        ORDER BY h.fiscal_period_id DESC, h.revision_no DESC, h.id DESC`,
      [companyKey.trim(), partyType, partyId],
    );
  }

  private money(value: unknown, field: string): number {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException(`${field} must be a valid non-negative amount.`);
    return Math.round(amount * 100) / 100;
  }
}
