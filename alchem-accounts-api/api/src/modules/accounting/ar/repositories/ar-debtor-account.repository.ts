// src/modules/accounting/ar/repositories/ar-debtor-account.repository.ts

import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { DataSource, Repository, QueryRunner } from 'typeorm';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';
import { ARReceipt } from '../../entities/ar-receipt.entity';
import { ARReceiptAllocation } from '../../entities/ar-receipt-allocation.entity';

export type PaymentAdjustmentType = 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';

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

  async createDebtor(
    context: PostingContext,
    invoiceAmount: number,
    queryRunner?: QueryRunner,
  ): Promise<ARDebtorAccount> {
    const manager = this.getManager(queryRunner);

    const debtor = manager.create(ARDebtorAccount, {
      client_id: context.client_id,
      // company_key is persisted as-is (string like "ABC") if supplied.
      // Never defaulted to a numeric value, never validated as mandatory.
      company_key: context.company_key,
      total_debit: invoiceAmount,
      total_credit: 0,
      outstanding_amount: invoiceAmount,
      advance_amount: 0,
      on_account_amount: 0,
      unallocated_amount: 0,
      last_invoice_date: context.invoice_date ?? new Date(),
      status: 'ACTIVE',
      ledger_account_id: null,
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
        await manager
          .createQueryBuilder(ARDebtorAccount, 'debtor', queryRunner)
          .update()
          .set({
            total_debit: () => `total_debit + :invoiceAmount`,
            outstanding_amount: () => `outstanding_amount + :invoiceAmount`,
            last_invoice_date: context.invoice_date ?? new Date(),
          } as any)
          .setParameters({ invoiceAmount })
          .where('client_id = :clientId', { clientId })
          .execute();
      }
    } catch (error: any) {
      this.logger.error(`Failure processing customer balance adjustments: ${error.message}`, error.stack);
      throw new InternalServerErrorException(`AR Subsystem Ledger Allocation Modification Fault.`);
    }
  }

  /**
   * Applies the balance-side effects of a customer payment to ar_debtor_account,
   * matching the Python implementation:
   *
   * - AGAINST_INVOICE: reduce outstanding_amount, increase total_credit
   * - ON_ACCOUNT:      increase on_account_amount, total_credit, unallocated_amount
   * - ADVANCE:         increase advance_amount, total_credit
   *
   * Uses parameterized values (never string interpolation) and never touches
   * company_key beyond passing it through the WHERE-scoping call site.
   */
  async applyPaymentAdjustment(
    clientId: number,
    adjustmentType: PaymentAdjustmentType,
    amount: number,
    queryRunner?: QueryRunner,
  ): Promise<void> {
    if (!amount || amount <= 0) return;

    const manager = this.getManager(queryRunner);
    const qb = manager.createQueryBuilder(ARDebtorAccount, 'debtor', queryRunner).update();

    switch (adjustmentType) {
      case 'AGAINST_INVOICE':
        qb.set({
          outstanding_amount: () => `outstanding_amount - :amount`,
          total_credit: () => `total_credit + :amount`,
        } as any);
        break;
      case 'ON_ACCOUNT':
        qb.set({
          on_account_amount: () => `on_account_amount + :amount`,
          total_credit: () => `total_credit + :amount`,
          unallocated_amount: () => `unallocated_amount + :amount`,
        } as any);
        break;
      case 'ADVANCE':
        qb.set({
          advance_amount: () => `advance_amount + :amount`,
          total_credit: () => `total_credit + :amount`,
        } as any);
        break;
    }

    await qb
      .setParameters({ amount })
      .where('client_id = :clientId', { clientId })
      .execute();
  }

  /**
   * Full recompute of debtor summary, matching Python's _recompute_debtor_summary:
   *   - total_debit / outstanding_amount  <- SUM from ar_invoice_state (source of truth)
   *   - total_credit                      <- SUM of confirmed allocations for this client
   *   - unallocated / advance / on_account <- SUM from ar_unallocated_balance
   * Idempotent: safe to call multiple times (e.g. at creation AND again after GL posting).
   */
  async recomputeSummary(clientId: number, companyKey: string | undefined, queryRunner?: QueryRunner): Promise<void> {
    const manager = this.getManager(queryRunner);
    const hasCompanyKey = companyKey !== undefined && companyKey !== null && companyKey !== '';

    const invoiceQb = manager
      .createQueryBuilder(ARInvoiceState, 'inv')
      .select('COALESCE(SUM(inv.invoice_amount), 0)', 'totalDebit')
      .addSelect('COALESCE(SUM(inv.outstanding_amount), 0)', 'totalOutstanding')
      .where('inv.client_id = :clientId', { clientId });
    if (hasCompanyKey) invoiceQb.andWhere('inv.company_key = :companyKey', { companyKey });
    const invoiceAgg = await invoiceQb.getRawOne();

    const creditQb = manager
      .createQueryBuilder(ARReceiptAllocation, 'alloc')
      .innerJoin(ARReceipt, 'r', 'r.receipt_id = alloc.receipt_id')
      .select('COALESCE(SUM(alloc.allocated_amount), 0)', 'totalCredit')
      .where('r.client_id = :clientId', { clientId });
    if (hasCompanyKey) creditQb.andWhere('r.company_key = :companyKey', { companyKey });
    const creditAgg = await creditQb.getRawOne();

    const unallocatedSubquery = hasCompanyKey
      ? `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId AND company_key = :companyKey), 0)`
      : `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId), 0)`;

    const advanceSubquery = hasCompanyKey
      ? `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId AND company_key = :companyKey AND balance_type = 'ADVANCE'), 0)`
      : `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId AND balance_type = 'ADVANCE'), 0)`;

    const onAccountSubquery = hasCompanyKey
      ? `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId AND company_key = :companyKey AND balance_type = 'ON_ACCOUNT'), 0)`
      : `COALESCE((SELECT SUM(amount) FROM ar_unallocated_balance WHERE client_id = :clientId AND balance_type = 'ON_ACCOUNT'), 0)`;

    const qb = manager
      .createQueryBuilder()
      .update(ARDebtorAccount)
      .set({
        total_debit: () => `:totalDebit`,
        outstanding_amount: () => `:totalOutstanding`,
        total_credit: () => `:totalCredit`,
        unallocated_amount: () => unallocatedSubquery,
        advance_amount: () => advanceSubquery,
        on_account_amount: () => onAccountSubquery,
      } as any)
      .where('client_id = :clientId', { clientId });

    const params: Record<string, any> = {
      clientId,
      totalDebit: Number(invoiceAgg.totalDebit),
      totalOutstanding: Number(invoiceAgg.totalOutstanding),
      totalCredit: Number(creditAgg.totalCredit),
    };
    if (hasCompanyKey) params.companyKey = companyKey;
    qb.setParameters(params);

    await qb.execute();
  }
}