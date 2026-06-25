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
   * @returns Promise<number> Resolved primary key database identifier of the ledger account (id)
   */
  public async ensureCustomerLedger(
    clientId: number,
    companyKey: string,
  ): Promise<number> {
    this.logger.log(`Starting customer lookup workflow. Client ID: ${clientId}, Company Key: ${companyKey}`);

    if (!clientId) {
      throw new BadRequestException('Invariant Violation: Client identifier parameter must be provided.');
    }

    // Step 1: Query execution path for fast path lookup before opening transactions
    const existingLedgerId = await this.findExistingLedger(clientId, companyKey);
    if (existingLedgerId) {
      this.logger.log(`Ledger exists validation hit: Reusing existing mapping ledger ID: ${existingLedgerId}`);
      return existingLedgerId;
    }

    // Initialize transactional boundaries across the centralized corporate database engine
    const queryRunner: QueryRunner = this.defaultDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Step 2: Extract reference information from foreign sales system
      const customer = await this.loadCustomer(clientId);

      // Step 3: Find authoritative master asset grouping point for Accounts Receivable accounts
      const parentGroup = await this.findAccountsReceivableParent(queryRunner);
      this.logger.log(`Parent account found: ID ${parentGroup.id} Code [${parentGroup.code}]`);

      // Step 4: Structurally format uniform systemic account tokens
      const ledgerCode = this.buildLedgerCode(clientId);

      // Step 5: Assert structural instance creation under systemic ledger indices
      const coaAccount = await this.createLedger(
        queryRunner,
        ledgerCode,
        customer,
        parentGroup.id,
      );

      // Step 6: Map sub-ledger contexts securely matching enterprise dimensions
      await this.createOrUpdateDebtorAccount(
        queryRunner,
        clientId,
        String(companyKey),
        coaAccount.id,
      );

      // Commit changes across the active relational infrastructure context
      await queryRunner.commitTransaction();
      this.logger.log(`Finished successfully: Provisioned AR Ledger for Client ${clientId}. Ledger ID: ${coaAccount.id}`);

      return coaAccount.id;
    } catch (error) {
      this.logger.error(
        `Critical Exception raised during customer ledger initialization for Client: ${clientId}. Rolling back updates.`,
        error.stack,
      );
      await queryRunner.rollbackTransaction();

      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException ||
        error instanceof BadRequestException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(`AR Subledger Provisioning Fault: ${error.message}`);
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * @method findExistingLedger
   * @description Evaluates local domain tables to see if a valid mapping already points to a ledger context.
   * @param clientId Unique customer index identifier
   * @param companyKey Multi-tenant platform isolation indicator
   * @returns Promise<number | null> The target primary chart of accounts tracking reference, or null if unmapped
   */
  public async findExistingLedger(
    clientId: number,
    companyKey: string,
  ): Promise<number | null> {
    const debtorRepository = this.defaultDataSource.getRepository(ARDebtorAccount);

    const debtorAccount = await debtorRepository.findOne({
      where: {
        clientId: clientId,
        companyKey: String(companyKey),
      } as any, // Casted to bypass underlying schema type mismatch parameters
      select: {
        ledgerAccountId: true,
      },
    });

    if (debtorAccount && debtorAccount.ledgerAccountId) {
      return debtorAccount.ledgerAccountId;
    }

    return null;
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
   * @description Traverses system charts to locate the authoritative root ledger for accounts receivable sub-classes.
   * @param queryRunner Current transacted state engine container
   * @returns Promise<ChartOfAccount> Structured system tracking record mapping node
   */
  public async findAccountsReceivableParent(queryRunner: QueryRunner): Promise<ChartOfAccount> {
    const coaRepository = queryRunner.manager.getRepository(ChartOfAccount);

    let parentGroup = await coaRepository.findOne({
      where: {
        name: 'Accounts Receivable (Debtors)',
        is_group: true,
      } as any,
    });

    if (!parentGroup) {
      this.logger.warn(`Primary standard lookup failed. Executing operational fallback verification on code segment [1100]`);
      parentGroup = await coaRepository.findOne({
        where: {
          code: '1100',
          is_group: true,
        } as any,
      });
    }

    if (!parentGroup) {
      throw new InternalServerErrorException(
        'Infrastructure Constraint Error: Absolute root control node for Accounts Receivable (Debtors) is absent from the ledger chart registers.',
      );
    }

    const allowPosting = parentGroup.allow_posting === true;
    if (allowPosting) {
      throw new ConflictException(
        `Structural Configuration Mismatch: Identified parent control account [${parentGroup.code}] must not be flagged to allow raw direct journal entry posting lines.`,
      );
    }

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
   * @param queryRunner State orchestration data wrapper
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
    const debtorRepository = queryRunner.manager.getRepository(ARDebtorAccount);

    const existingDebtorAccount = await debtorRepository.findOne({
      where: {
        clientId: clientId,
        companyKey: String(companyKey),
      } as any,
    });

    if (existingDebtorAccount) {
      if (existingDebtorAccount.ledgerAccountId && existingDebtorAccount.ledgerAccountId !== ledgerAccountId) {
        throw new ConflictException(
          `Validation Violation: Client link entry for ${clientId} is already mapped to a different ledger node: ${existingDebtorAccount.ledgerAccountId}`,
        );
      }

      existingDebtorAccount.ledgerAccountId = ledgerAccountId;
      if ((existingDebtorAccount as any).status) {
        (existingDebtorAccount as any).status = 'ACTIVE';
      }

      await debtorRepository.save(existingDebtorAccount);
      this.logger.log(`Debtor account updated: Linked ledger destination context on subledger entry ID: ${existingDebtorAccount.id}`);
    } else {
      const newDebtorRecord = debtorRepository.create({
        clientId: clientId,
        companyKey: String(companyKey),
        ledgerAccountId: ledgerAccountId,
        creditLimit: null,
        creditPeriod: null,
        totalDebit: 0.0000,
        totalCredit: 0.0000,
        outstandingAmount: 0.0000,
        advanceAmount: 0.0000,
        onAccountAmount: 0.0000,
        unallocatedAmount: 0.0000,
        status: 'ACTIVE',
      } as any);

      const createdRecord = await debtorRepository.save(newDebtorRecord) as any;
      this.logger.log(`Debtor account created: Inserted fresh analytical sub-ledger row mapping track entry ID: ${createdRecord.id}`);
    }
  }
}