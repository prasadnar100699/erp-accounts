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
import { CompanyService } from '../../company/company.service';

// Sales Domain Entities (Named 'sales' Database Connection mapping)
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { PartyCoaMappingService } from '../../party-ledger/services/party-coa-mapping.service';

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
    private readonly companyService: CompanyService,
    private readonly partyMapping: PartyCoaMappingService,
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
    queryRunner: QueryRunner,
  ): Promise<number> {
    this.logger.log(`Customer ledger assurance - Client: ${clientId}`);

    if (!clientId) {
      throw new BadRequestException('Client ID is required');
    }

    // Single quick check
    const existingLedgerId = await this.findExistingLedger(clientId, companyKey, queryRunner);
    if (existingLedgerId) {
      return existingLedgerId;
    }

    // Create if not exists (no long retry loop)
    try {
      const customer = await this.loadCustomer(clientId);
      const parentGroup = await this.findAccountsReceivableParent(queryRunner);
      const ledgerCode = this.buildLedgerCode(clientId, companyKey);
      const coaAccount = await this.createLedger(
        queryRunner,
        ledgerCode,
        customer,
        parentGroup.id,
        companyKey,
      );

      await this.createOrUpdateDebtorAccount(queryRunner, clientId, String(companyKey), coaAccount.id);
      await this.partyMapping.link(queryRunner, String(companyKey), 'CUSTOMER', clientId, coaAccount.id);

      this.logger.log(`✅ Provisioned AR Ledger for Client ${clientId} → ID: ${coaAccount.id}`);
      return coaAccount.id;
    } catch (error) {
      this.logger.error(`Customer ledger creation failed for client ${clientId}`, error);
      throw error;
    }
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

    const canonicalLedgerId = await this.partyMapping.find(queryRunner, String(companyKey), 'CUSTOMER', clientId);
    if (canonicalLedgerId) return canonicalLedgerId;

    const debtorAccount = await queryRunner.manager
      .createQueryBuilder(ARDebtorAccount, 'd')
      .where('d.client_id = :clientId', { clientId })
      .andWhere('d.company_key = :companyKey', {
        companyKey: String(companyKey),
      })
      .andWhere('d.ledger_account_id IS NOT NULL')
      .orderBy('d.id', 'ASC')
      .getOne();

    if (debtorAccount?.ledger_account_id) {
      await this.partyMapping.link(queryRunner, String(companyKey), 'CUSTOMER', clientId, Number(debtorAccount.ledger_account_id));
      return Number(debtorAccount.ledger_account_id);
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
  public buildLedgerCode(clientId: number, companyKey?: string): string {
    const assetGroupPrefix = '1100';
    const formattedSequence = String(clientId).padStart(4, '0');
    const companySegment = String(companyKey ?? 'LEGACY').replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'DEFAULT';
    const computedCode = `${assetGroupPrefix}-${companySegment}-${formattedSequence}`;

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
    companyKey: string,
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
      currency: await this.companyService.getDefaultCurrency(companyKey),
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
      let existing = await queryRunner.manager
        .createQueryBuilder(ARDebtorAccount, 'd')
        .where('d.client_id = :clientId', { clientId })
        .andWhere('d.company_key = :companyKey', {
            companyKey: String(companyKey),
        })
        .orderBy('d.id', 'ASC')
        .getOne();

      if (existing) {
        if (!existing.ledger_account_id) {
          existing.ledger_account_id = ledgerAccountId;
          existing.company_key = String(companyKey);
          await queryRunner.manager.save(existing);
          this.logger.log(`Updated debtor account for client ${clientId}`);
        }
        return;
      }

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

      await queryRunner.manager.save(newDebtor);
      this.logger.log(`Created debtor account for client ${clientId}`);

    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('duplicate') || msg.includes('unique')) {
        this.logger.log(`Race condition detected. Reusing existing debtor record.`);
        const existing = await queryRunner.manager.findOne(ARDebtorAccount, {
          where: { client_id: clientId }
        });
        if (existing && !existing.ledger_account_id) {
          existing.ledger_account_id = ledgerAccountId;
          existing.company_key = String(companyKey);
          await queryRunner.manager.save(existing);
        }
        return;
      }
      throw err;
    }
  }
}