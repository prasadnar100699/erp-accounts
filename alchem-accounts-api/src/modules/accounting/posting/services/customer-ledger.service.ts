import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

// Accounts Domain Entities (Default Database)
import { ChartOfAccount } from '../../entities/coa.entity';
import { ARDebtorAccount } from '../../entities/ar-debtor-account.entity';

// Sales Domain Entities (Named 'sales' Database Connection mapping)
import { ClientMaster } from '../../integration/entities/client-master.entity';

/**
 * @class CustomerLedgerService
 * @description Enterprise-grade subsystem module tasked with managing the life-cycle,
 * verification, configuration, and generation of Customer Accounts Receivable Ledgers.
 * Guarantees strict transactional safeguards and multi-system idempotency.
 */
@Injectable()
export class CustomerLedgerService {
  private readonly logger = new Logger(CustomerLedgerService.name);

  constructor(
    @InjectDataSource()
    private readonly defaultDataSource: DataSource,
    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
  ) {}

  /**
   * @method ensureCustomerLedger
   * @description Core transactional gateway to ensure a customer possesses a structurally sound,
   * un-duplicated ledger record inside the system Chart of Accounts.
   * @param clientId Primary lookup identifier for the client in the Sales domain
   * @param companyKey Multi-tenant corporate boundary scoping parameter
   * @param queryRunner Required: must be inside an active transaction
   * @returns Promise<number> Resolved primary key database identifier of the ledger account (id)
   */
  public async ensureCustomerLedger(
    clientId: number,
    companyKey: string,
    queryRunner: QueryRunner,   // ← REQUIRED: caller must provide active transaction
  ): Promise<number> {
    this.logger.log(`Starting customer lookup workflow. Client ID: ${clientId}, Company Key: ${companyKey}`);

    if (!clientId) {
      throw new BadRequestException('Invariant Violation: Client identifier parameter must be provided.');
    }

    // Use the SAME queryRunner/manager for the lookup so we see in-flight
    // changes from this transaction and don't open a second connection
    // that can deadlock against it.
    const existingLedgerId = await this.findExistingLedger(clientId, companyKey, queryRunner);
    if (existingLedgerId) {
      this.logger.log(`Ledger exists validation hit: Reusing existing mapping ledger ID: ${existingLedgerId}`);
      return existingLedgerId;
    }

    // No more independent queryRunner.connect()/startTransaction() here —
    // everything below runs inside the caller's existing transaction.
    try {
      const customer = await this.loadCustomer(clientId);
      const parentGroup = await this.findAccountsReceivableParent(queryRunner);
      const ledgerCode = this.buildLedgerCode(clientId);
      const coaAccount = await this.createLedger(queryRunner, ledgerCode, customer, parentGroup.id);

      await this.createOrUpdateDebtorAccount(queryRunner, clientId, String(companyKey), coaAccount.id);

      this.logger.log(`Finished successfully: Provisioned AR Ledger for Client ${clientId}. Ledger ID: ${coaAccount.id}`);
      return coaAccount.id;
    } catch (error) {
      this.logger.error(
        `Critical Exception raised during customer ledger initialization for Client: ${clientId}.`,
        error.stack,
      );
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException ||
        error instanceof BadRequestException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(`AR Subledger Provisioning Fault: ${error.message}`);
    }
    // No commit/rollback/release here — the outer caller (PostingEngineService.post)
    // owns the transaction lifecycle.
  }

  /**
   * @method findExistingLedger
   * @description Evaluates local domain tables to see if a valid mapping already points to a ledger context.
   * @param clientId Unique customer index identifier
   * @param companyKey Multi-tenant platform isolation indicator
   * @param queryRunner Required: transaction manager
   * @returns Promise<number | null> The target primary chart of accounts tracking reference, or null if unmapped
   */
  public async findExistingLedger(
    clientId: number,
    companyKey: string,
    queryRunner: QueryRunner,
  ): Promise<number | null> {
    const debtorAccount = await queryRunner.manager.findOne(ARDebtorAccount, {
      where: { client_id: clientId },
      select: { ledger_account_id: true },
    });

    return debtorAccount?.ledger_account_id ?? null;
  }

  /**
   * @method loadCustomer
   * @description Queries the external Sales database cluster to confirm data validity and execution viability.
   * @param clientId Main key tracking identifier
   * @returns Promise<ClientMaster> Validated active core entity reference mapping
   */
  public async loadCustomer(clientId: number): Promise<ClientMaster> {
    const customerRepository = this.salesDataSource.getRepository(ClientMaster);

    const customer = await customerRepository.findOne({
      where: { clientId: clientId } as any,
    });

    if (!customer) {
      throw new NotFoundException(`Sales System Validation Error: Customer profile matching ID ${clientId} could not be resolved.`);
    }

    // Business Logic Assessment: Ensure operational execution status vectors evaluate correctly
    const isCustomerActive = customer.activeStatus === 1 || (customer as any).active_status === 1;

    if (!isCustomerActive) {
      throw new ConflictException(
        `Integration Guard Condition Violated: Customer profile matching ID ${clientId} is currently deactivated or flagged deleted.`,
      );
    }

    return customer;
  }

  /**
   * @method findAccountsReceivableParent
   * @description Looks for the root parent group "Sundry Debtors" (1200)
   */
  public async findAccountsReceivableParent(queryRunner: QueryRunner): Promise<ChartOfAccount> {
    const coaRepository = queryRunner.manager.getRepository(ChartOfAccount);

    // Primary lookup: By name
    let parentGroup = await coaRepository.findOne({
      where: {
        name: 'Sundry Debtors',
        is_group: true,
      } as any,
    });

    // Fallback: By code
    if (!parentGroup) {
      this.logger.warn(`Primary lookup for 'Sundry Debtors' failed. Trying fallback code 1200...`);
      parentGroup = await coaRepository.findOne({
        where: {
          code: '1200',
          is_group: true,
        } as any,
      });
    }

    if (!parentGroup) {
      throw new InternalServerErrorException(
        'Infrastructure Constraint Error: Absolute root control node for Sundry Debtors (1200) is absent from the ledger chart registers.',
      );
    }

    this.logger.log(`Successfully resolved Sundry Debtors parent group. ID: ${parentGroup.id}, Code: ${parentGroup.code}`);
    return parentGroup;
  }

  /**
   * @method buildLedgerCode
   * @description Constructs consistent, formatted database ledger sequence keys.
   * @param clientId Index identity parameter
   * @returns string Padded classification code string
   */
  public buildLedgerCode(clientId: number): string {
    const assetGroupPrefix = '1100';
    const formattedSequence = String(clientId).padStart(4, '0');
    const computedCode = `${assetGroupPrefix}-${formattedSequence}`;

    this.logger.debug(`Formulated standardized analytical AR code sequence locator: ${computedCode}`);
    return computedCode;
  }

  /**
   * @method createLedger
   * @description Generates new elements in the chart of accounts structure if they don't already exist.
   * @param queryRunner Transacted scope controller
   * @param code Computed uniform account marker code
   * @param customer ClientMaster definition dataset model container
   * @param parentId Hierarchy structural linking sequence identity
   * @returns Promise<ChartOfAccount> Fully generated data row entry instances
   */
  public async createLedger(
    queryRunner: QueryRunner,
    code: string,
    customer: ClientMaster,
    parentId: number,
  ): Promise<ChartOfAccount> {
    const coaRepository = queryRunner.manager.getRepository(ChartOfAccount);

    const existingAccount = await coaRepository.findOne({
      where: { code },
    });

    if (existingAccount) {
      this.logger.warn(`Ledger exists validation hit: Reusing existing account structure matching code segment [${code}]`);
      return existingAccount;
    }

    const customerName = customer.clientName || 'Unknown Client';

    const newLedgerInstance = coaRepository.create({
      code,
      name: `Debtors - ${customerName}`,
      description: 'Auto-created customer receivable ledger',
      account_type: 'ASSET',
      normal_balance: 'DEBIT',
      allow_posting: true,
      is_group: false,
      is_locked: false,
      system_account: false,
      is_active: true,
      currency: 'USD',
      parent_id: parentId,
      is_default_control: false,
    } as any);

    const savedLedger = (await coaRepository.save(newLedgerInstance as any)) as unknown as ChartOfAccount;
    this.logger.log(`Ledger created: Successfully inserted dynamic ChartOfAccount row instance with ID: ${savedLedger.id}`);

    return savedLedger;
  }

  /**
   * @method createOrUpdateDebtorAccount
   * @description Maps sub-ledger control lines to ensure sub-ledgers align across transactions.
   * Uses pessimistic locking (FOR UPDATE) within the transaction to serialize access.
   * @param queryRunner State orchestration data wrapper (must be active transaction)
   * @param clientId Customer identity register tracker sequence identifier
   * @param companyKey Multi-tenant workspace segment anchor
   * @param ledgerAccountId Provisioned ledger index target mapping reference
   */
  public async createOrUpdateDebtorAccount(
    queryRunner: QueryRunner,
    clientId: number,
    companyKey: string,
    ledgerAccountId: number,
  ): Promise<void> {
    try {
      // Step 1: Try to find and lock existing debtor account
      //         This uses pessimistic locking (FOR UPDATE) which is transaction-safe
      const existing = await queryRunner.manager
        .createQueryBuilder(ARDebtorAccount, 'debtor')
        .setLock('pessimistic_write')  // ← Lock row if it exists
        .where('debtor.client_id = :clientId', { clientId })
        .getOne();

      if (existing) {
        // Row exists — update it if needed
        if (!existing.ledger_account_id) {
          existing.ledger_account_id = ledgerAccountId;
          existing.company_key = String(companyKey);
          await queryRunner.manager.save(ARDebtorAccount, existing);
          this.logger.log(`Debtor account updated for client ${clientId} → ledger ${ledgerAccountId}`);
        } else {
          this.logger.log(`Debtor account already exists for client ${clientId} with ledger ${existing.ledger_account_id}`);
        }
        return;
      }

      // Step 2: Row doesn't exist — create it
      //         No need for advisory locks; transaction isolation handles concurrency
      const newDebtor = queryRunner.manager.create(ARDebtorAccount, {
        client_id: clientId,
        company_key: String(companyKey),
        ledger_account_id: ledgerAccountId,
        status: 'ACTIVE',
        total_debit: 0,
        total_credit: 0,
        outstanding_amount: 0,
        advance_amount: 0,
        on_account_amount: 0,
        unallocated_amount: 0,
      });

      await queryRunner.manager.save(ARDebtorAccount, newDebtor);
      this.logger.log(`Debtor account created for client ${clientId} → ledger ${ledgerAccountId}`);
    } catch (err: any) {
      // If we get a unique constraint violation (race condition with another transaction),
      // retry the lookup to reuse the other transaction's debtor record
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('duplicate') || msg.includes('unique')) {
        this.logger.log(`Concurrent debtor creation detected. Rechecking and reusing existing record.`);
        const existing = await queryRunner.manager.findOne(ARDebtorAccount, { where: { client_id: clientId } });
        if (existing) {
          if (!existing.ledger_account_id) {
            existing.ledger_account_id = ledgerAccountId;
            existing.company_key = String(companyKey);
            await queryRunner.manager.save(ARDebtorAccount, existing);
          }
          return;
        }
      }
      // Non-recoverable error
      throw err;
    }
  }
}