import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';

export type PartyType = 'CUSTOMER' | 'SUPPLIER';

/**
 * Canonical mapping operations. All calls participate in the caller's transaction.
 * The party master is validated by CustomerLedgerService/SupplierLedgerService,
 * because those masters live on separate named database connections.
 */
@Injectable()
export class PartyCoaMappingService {
  async find(queryRunner: QueryRunner, companyKey: string, partyType: PartyType, partyId: number): Promise<number | null> {
    const rows = await queryRunner.query(
      `SELECT coa_account_id AS coaAccountId
         FROM party_coa_mapping
        WHERE company_key = ? AND party_type = ? AND party_id = ? AND is_active = 1
        LIMIT 1 FOR UPDATE`,
      [String(companyKey), partyType, partyId],
    );
    if (!rows?.length) return null;

    const accountId = Number(rows[0].coaAccountId);
    const account = await queryRunner.manager.findOne(ChartOfAccount, { where: { id: accountId } });
    if (!account || account.is_group || !account.is_active || !account.allow_posting) {
      throw new ConflictException(`Party mapping for ${partyType} ${partyId} points to an unavailable or non-posting COA account ${accountId}. Reconcile the mapping before posting.`);
    }
    return accountId;
  }

  async link(queryRunner: QueryRunner, companyKey: string, partyType: PartyType, partyId: number, coaAccountId: number, userId?: number): Promise<void> {
    if (!companyKey || !partyId || !coaAccountId) throw new BadRequestException('Company, party and COA account are required.');
    const account = await queryRunner.manager.findOne(ChartOfAccount, { where: { id: coaAccountId } });
    if (!account) throw new BadRequestException(`COA account ${coaAccountId} does not exist.`);
    if (account.is_group || !account.is_active || !account.allow_posting) throw new BadRequestException('Only active, postable COA ledger accounts can be mapped to a party.');

    const expectedType = partyType === 'CUSTOMER' ? 'ASSET' : 'LIABILITY';
    if (String(account.account_type).toUpperCase() !== expectedType) {
      throw new BadRequestException(`${partyType} ledger must be an ${expectedType} account.`);
    }

    const existingParty = await queryRunner.query(
      `SELECT id, coa_account_id, is_active FROM party_coa_mapping WHERE company_key = ? AND party_type = ? AND party_id = ? LIMIT 1 FOR UPDATE`,
      [String(companyKey), partyType, partyId],
    );
    if (existingParty?.length && Number(existingParty[0].coa_account_id) !== coaAccountId) {
      throw new ConflictException(`${partyType} ${partyId} is already mapped to COA ${existingParty[0].coa_account_id} in company ${companyKey}. Use the controlled remapping process.`);
    }

    const existingLedger = await queryRunner.query(
      `SELECT id, party_type, party_id FROM party_coa_mapping WHERE company_key = ? AND coa_account_id = ? AND is_active = 1 LIMIT 1 FOR UPDATE`,
      [String(companyKey), coaAccountId],
    );
    if (existingLedger?.length && (existingLedger[0].party_type !== partyType || Number(existingLedger[0].party_id) !== partyId)) {
      throw new ConflictException(`COA ${coaAccountId} is already assigned to another party in company ${companyKey}.`);
    }

    if (existingParty?.length) {
      if (Number(existingParty[0].coa_account_id) !== coaAccountId) {
        throw new ConflictException(`${partyType} ${partyId} already has a historical mapping to COA ${existingParty[0].coa_account_id}. Use an approved remapping workflow.`);
      }
      if (Number(existingParty[0].is_active) !== 1) {
        await queryRunner.query(
          `UPDATE party_coa_mapping SET is_active = 1, updated_by = ?, updated_at = NOW() WHERE id = ?`,
          [userId ?? null, existingParty[0].id],
        );
      }
      return;
    }
    await queryRunner.query(
      `INSERT INTO party_coa_mapping (company_key, party_type, party_id, coa_account_id, is_active, created_by, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, NOW(), NOW())`,
      [String(companyKey), partyType, partyId, coaAccountId, userId ?? null, userId ?? null],
    );
  }
}
