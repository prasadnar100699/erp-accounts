import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PartyCoaMappingService, PartyType } from './party-coa-mapping.service';
import { LinkPartyLedgerDto } from '../dto/link-party-ledger.dto';

@Injectable()
export class PartyLedgerManagementService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly mappingService: PartyCoaMappingService,
  ) {}

  async getMapping(companyKey: string, partyType: PartyType, partyId: number) {
    this.validateScope(companyKey, partyId);
    const rows = await this.dataSource.query(
      `SELECT m.id, m.company_key, m.party_type, m.party_id,
              m.coa_account_id, m.is_active, m.created_at, m.updated_at,
              c.code AS coa_code, c.name AS coa_name,
              c.account_type, c.is_group, c.is_active AS coa_is_active,
              c.allow_posting
         FROM party_coa_mapping m
         INNER JOIN chart_of_accounts c ON c.id = m.coa_account_id
        WHERE m.company_key = ? AND m.party_type = ? AND m.party_id = ?
          AND m.is_active = 1
        LIMIT 1`,
      [companyKey, partyType, partyId],
    );
    return rows[0] ?? null;
  }

  async listMappings(companyKey: string, partyType?: PartyType) {
    if (!companyKey?.trim()) throw new BadRequestException('company_key is required.');
    const params: any[] = [companyKey.trim()];
    let filter = '';
    if (partyType) {
      filter = ' AND m.party_type = ?';
      params.push(partyType);
    }
    return this.dataSource.query(
      `SELECT m.id, m.company_key, m.party_type, m.party_id,
              m.coa_account_id, m.is_active, m.created_at, m.updated_at,
              c.code AS coa_code, c.name AS coa_name,
              c.account_type, c.is_group, c.is_active AS coa_is_active,
              c.allow_posting
         FROM party_coa_mapping m
         LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
        WHERE m.company_key = ? AND m.is_active = 1 ${filter}
        ORDER BY m.party_type, m.party_id`,
      params,
    );
  }

  /** Link an existing COA ledger. Does not create or alter any GL journal. */
  async linkExisting(dto: LinkPartyLedgerDto, userId?: number) {
    this.validateScope(dto.company_key, dto.party_id);
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await this.mappingService.link(
        runner,
        dto.company_key.trim(),
        dto.party_type,
        dto.party_id,
        dto.coa_account_id,
        userId,
      );
      await runner.commitTransaction();
      return this.getMapping(dto.company_key.trim(), dto.party_type, dto.party_id);
    } catch (error) {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }
  }

  /**
   * Read-only reconciliation report. It deliberately does not auto-remap or
   * merge accounts because posted journal history must be reviewed first.
   */
  async getReconciliationReport(companyKey: string) {
    if (!companyKey?.trim()) throw new BadRequestException('company_key is required.');
    const rows = await this.dataSource.query(
      `SELECT m.id AS mapping_id, m.party_type, m.party_id,
              m.coa_account_id, m.company_key,
              c.code AS coa_code, c.name AS coa_name,
              c.is_group, c.is_active AS coa_is_active,
              c.allow_posting,
              CASE
                WHEN c.id IS NULL THEN 'COA_NOT_FOUND'
                WHEN c.is_group = 1 THEN 'COA_IS_GROUP'
                WHEN c.is_active = 0 THEN 'COA_INACTIVE'
                WHEN c.allow_posting = 0 THEN 'COA_NOT_POSTABLE'
                ELSE 'VALID'
              END AS reconciliation_status
         FROM party_coa_mapping m
         LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
        WHERE m.company_key = ? AND m.is_active = 1
        ORDER BY reconciliation_status, m.party_type, m.party_id`,
      [companyKey.trim()],
    );
    const invalid = rows.filter((row: any) => row.reconciliation_status !== 'VALID');
    return {
      company_key: companyKey.trim(),
      total: rows.length,
      valid: rows.length - invalid.length,
      requires_review: invalid.length,
      items: rows,
    };
  }

  async deactivateMapping(mappingId: number, companyKey: string) {
    if (!Number.isInteger(mappingId) || mappingId <= 0) throw new BadRequestException('Invalid mapping ID.');
    if (!companyKey?.trim()) throw new BadRequestException('company_key is required.');
    const result = await this.dataSource.query(
      `UPDATE party_coa_mapping
          SET is_active = 0, updated_at = NOW()
        WHERE id = ? AND company_key = ? AND is_active = 1`,
      [mappingId, companyKey.trim()],
    );
    const affected = Number(result?.affectedRows ?? result?.[0]?.affectedRows ?? 0);
    if (!affected) throw new NotFoundException('Active party ledger mapping was not found for this company.');
    return { success: true, mapping_id: mappingId, message: 'Mapping deactivated. The COA ledger and posted transactions were not changed.' };
  }

  private validateScope(companyKey: string, partyId: number) {
    if (!companyKey?.trim()) throw new BadRequestException('company_key is required.');
    if (!Number.isInteger(Number(partyId)) || Number(partyId) <= 0) throw new BadRequestException('party_id must be a positive integer.');
  }
}
