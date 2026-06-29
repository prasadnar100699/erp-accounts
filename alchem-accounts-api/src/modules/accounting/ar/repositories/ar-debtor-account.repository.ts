// src/modules/accounting/ar/repositories/ar-debtor-account.repository.ts

import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { DataSource, Repository, QueryRunner } from 'typeorm';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

@Injectable()
export class ARDebtorAccountRepository {
  private readonly logger = new Logger(ARDebtorAccountRepository.name);
  private readonly repository: Repository<ARDebtorAccount>;

  constructor(private readonly dataSource: DataSource) {
    this.repository = this.dataSource.getRepository(ARDebtorAccount);
  }

  private getManager(queryRunner?: QueryRunner) {
    return queryRunner ? queryRunner.manager : this.repository.manager;
  }

  async findByClient(clientId: number, queryRunner?: QueryRunner): Promise<ARDebtorAccount | null> {
    const manager = this.getManager(queryRunner);
    return manager.findOne(ARDebtorAccount, {
      where: { client_id: clientId },
    });
  }

  /**
   * Provision profile configuration strictly modeling schema requirement metrics
   */
  async createDebtor(
    context: PostingContext,
    invoiceAmount: number,
    queryRunner?: QueryRunner,
  ): Promise<ARDebtorAccount> {
    const manager = this.getManager(queryRunner);

    const debtor = manager.create(ARDebtorAccount, {
      client_id: context.client_id,
      company_key: context.company_key ?? 'DEFAULT',
      total_debit: invoiceAmount,
      total_credit: 0,
      outstanding_amount: invoiceAmount,
      advance_amount: 0,
      on_account_amount: 0,
      unallocated_amount: 0,
      last_invoice_date: context.invoice_date ?? new Date(),
      status: 'ACTIVE',
      ledger_account_id: null, // to be populated by mapping configuration logic if necessary
    } as any);

    return manager.save(ARDebtorAccount, debtor);
  }

  async updateDebtorAccount(context: PostingContext, queryRunner?: QueryRunner): Promise<void> {
    try {
      const clientId = context.client_id;
      const invoiceAmount = context.invoice_amount ?? context.grand_total;

      if (!clientId) {
        throw new Error(`Execution context missing parameter requirement: client_id`);
      }

      const debtor = await this.findByClient(clientId, queryRunner);

      if (!debtor) {
        this.logger.log(`No prior balance ledger located for client ID: ${clientId}. Initializing card.`);
        await this.createDebtor(context, invoiceAmount, queryRunner);
      } else {
        const manager = this.getManager(queryRunner);
        await manager.createQueryBuilder(ARDebtorAccount, 'debtor', queryRunner)
          .update()
          .set({
            total_debit: () => `total_debit + ${invoiceAmount}`,
            outstanding_amount: () => `outstanding_amount + ${invoiceAmount}`,
            last_invoice_date: context.invoice_date ?? new Date(),
          } as any)
          .where('client_id = :clientId', { clientId })
          .execute();
      }
    } catch (error: any) {
      this.logger.error(`Failure processing customer balance adjustments: ${error.message}`, error.stack);
      throw new InternalServerErrorException(`AR Subsystem Ledger Allocation Modification Fault.`);
    }
  }

  async recomputeSummary(clientId: number, companyKey: string, queryRunner?: QueryRunner): Promise<void> {
    const manager = this.getManager(queryRunner);

    await manager.createQueryBuilder()
      .update(ARDebtorAccount)
      .set({
        unallocated_amount: () => `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = ${clientId} AND company_key = '${companyKey}'), 0)`,
        advance_amount: () => `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = ${clientId} AND company_key = '${companyKey}' AND balance_type = 'ADVANCE'), 0)`,
        on_account_amount: () => `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = ${clientId} AND company_key = '${companyKey}' AND balance_type = 'ON_ACCOUNT'), 0)`,
      } as any)
      .where('client_id = :clientId', { clientId })
      .andWhere('company_key = :companyKey', { companyKey })
      .execute();
  }
}
