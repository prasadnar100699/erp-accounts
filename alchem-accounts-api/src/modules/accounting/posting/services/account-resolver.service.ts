import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';   // ← add QueryRunner here
import { ChartOfAccount } from '../../entities/coa.entity';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { SupplierLedgerService } from './supplier-ledger.service';
import { CustomerLedgerService } from './customer-ledger.service';
import { ARBankRepository } from '../../ar/repositories/ar-bank.repository';

@Injectable()
export class AccountResolverService {
  private readonly logger = new Logger(AccountResolverService.name);

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly customerLedgerService: CustomerLedgerService,
    private readonly bankRepository: ARBankRepository,
  ) {}

  public async resolveCustomerOrCash(
    context: PostingContext,
    queryRunner: QueryRunner,   // ← add this; it calls resolveCustomerLedger
  ): Promise<ChartOfAccount | null> {
    if (context.client_id || context.customer_id || context.customer_key) {
      try {
        return await this.resolveCustomerLedger(context, queryRunner);
      } catch (e) {
        this.logger.warn(`Customer resolution failed, falling back to cash: ${e.message}`);
      }
    }
    return await this.resolveCashAccount(context);
  }

  public async resolveAccount(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
    queryRunner: QueryRunner,   // ← add this param
  ): Promise<ChartOfAccount> {
    let account: ChartOfAccount | null = null;

    if (!mappingLine.isDynamic && mappingLine.accountId) {
      account = await this.resolveStaticAccount(mappingLine);
    } else if (mappingLine.isDynamic && mappingLine.dynamicSource) {
      const rawSource = mappingLine.dynamicSource?.toString().toUpperCase().trim();

      switch (rawSource) {
        case 'SUPPLIER_LEDGER':
        case 'SUPPLIER':
          account = await this.resolveSupplierLedger(context);
          break;

        case 'CUSTOMER_LEDGER':
          account = await this.resolveCustomerLedger(context, queryRunner);
          break;

        case 'BANK_LEDGER':
          account = await this.resolveReceiptDebitAccount(context);
          break;

        case 'CUSTOMER_OR_CASH':
        case 'CASH_OR_CUSTOMER':
          account = await this.resolveCustomerOrCash(context, queryRunner);
          break;

        case 'CASH_ACCOUNT':
        case 'CASH':
          account = await this.resolveCashAccount(context);
          break;

        case 'BANK_ACCOUNT':
        case 'BANK':
          account = await this.resolveBankAccount(context);
          break;

        case 'INVENTORY_ACCOUNT':
        case 'INVENTORY':
          account = await this.resolveInventoryAccount(context);
          break;

        case 'EXPENSE_ACCOUNT':
        case 'EXPENSE':
          account = await this.resolveExpenseAccount(context);
          break;

        case 'REVENUE_ACCOUNT':
        case 'REVENUE':
          account = await this.resolveRevenueAccount(context);
          break;

        case 'TAX_ACCOUNT':
        case 'TAX':
          account = await this.resolveTaxAccount(context);
          break;

        default:
          throw new BadRequestException(
            `Unsupported dynamic account source strategy: '${mappingLine.dynamicSource}' (seq ${mappingLine.sequence})`,
          );
      }
    }

    if (!account) {
      throw new BadRequestException(
        `Unable to determine a posting account for mapping line sequence ${mappingLine.sequence}.`,
      );
    }

    this.validatePostingAccount(account);
    return account;
  }

  public async resolveStaticAccount(
    mappingLine: AccountingEventMappingLine,
  ): Promise<ChartOfAccount | null> {
    if (!mappingLine.accountId) return null;
    return this.coaRepository.findOne({ where: { id: mappingLine.accountId } });
  }

  /**
   * Resolves the supplier payable ledger COA for the given context.
   * Delegates provisioning to SupplierLedgerService and guards against orphaned mappings
   * (where supplier_coa_mapping references a COA ID that no longer exists in chart_of_accounts).
   */
  public async resolveSupplierLedger(context: PostingContext): Promise<ChartOfAccount> {
    const supplierKey = context.supplier_key || context.supplier_id;
    const companyKey = context.company_key || context.company_id || 0;

    if (!supplierKey) {
      throw new BadRequestException(
        'Dynamic account configuration requires a valid supplier identifier in context.',
      );
    }

    const accountId = await this.supplierLedgerService.ensureSupplierLedger(
      Number(supplierKey),
      Number(companyKey),
    );

    const account = await this.coaRepository.findOne({ where: { id: accountId } });

    if (!account) {
      throw new BadRequestException(
        `Supplier ledger mapping for supplier key ${supplierKey} resolved to COA ID ${accountId}, ` +
        `but no matching account exists in chart_of_accounts. ` +
        `The supplier_coa_mapping entry may be orphaned. ` +
        `Delete the stale mapping for supplier_key=${supplierKey} and retry to trigger re-provisioning.`,
      );
    }

    return account;
  }

  /**
   * Resolves the customer receivable ledger COA for the given context.
   * Delegates provisioning to CustomerLedgerService and guards against orphaned mappings
   * (where customer_coa_mapping references a COA ID that no longer exists in chart_of_accounts).
   */
  public async resolveCustomerLedger(
    context: PostingContext,
    queryRunner: QueryRunner,   // ← new param
  ): Promise<ChartOfAccount> {
    const clientId = context.client_id || context.customer_id;
    const companyKey = context.company_key || context.company_id || '0';

    if (!clientId) {
      throw new BadRequestException('Dynamic account configuration requires a valid client/customer identifier in context.');
    }

    const accountId = await this.customerLedgerService.ensureCustomerLedger(
      Number(clientId),
      String(companyKey),
      queryRunner,
    );

    const account = await queryRunner.manager.findOne(ChartOfAccount, { where: { id: accountId } });
    if (!account) {
      throw new BadRequestException(
        `Customer ledger mapping for client ID ${clientId} resolved to COA ID ${accountId}, but no matching account exists.`,
      );
    }
    return account;
  }

  public async resolveCashAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'cash_account_id');
  }

  public async resolveBankAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'bank_account_id');
  }

  public async resolveInventoryAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'inventory_account_id');
  }

  public async resolveExpenseAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'expense_account_id');
  }

  public async resolveRevenueAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'revenue_account_id');
  }

  public async resolveTaxAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    return this.resolveFallbackByContextField(context, 'tax_account_id');
  }

  public validatePostingAccount(account: ChartOfAccount): void {
    if (!account) {
      throw new BadRequestException(
        'Posting operation aborted: Target Chart of Account does not exist.',
      );
    }
    if (!account.is_active) {
      throw new BadRequestException(
        `Posting operation aborted: Account [${account.code}] '${account.name}' is inactive.`,
      );
    }
    if (!account.allow_posting) {
      throw new BadRequestException(
        `Posting operation aborted: Direct journals are forbidden on control account [${account.code}].`,
      );
    }
    if (account.is_group) {
      throw new BadRequestException(
        `Posting operation aborted: Account [${account.code}] is a summary group node.`,
      );
    }
  }

  private async resolveFallbackByContextField(
    context: PostingContext,
    fieldKey: string,
  ): Promise<ChartOfAccount | null> {
    const targetAccountId = context[fieldKey];
    if (!targetAccountId) {
      this.logger.debug(
        `Dynamic path requested parameter field '${fieldKey}' but it was omitted from context.`,
      );
      return null;
    }
    return this.coaRepository.findOne({ where: { id: Number(targetAccountId) } });
  }

  public async resolveReceiptDebitAccount(context: PostingContext): Promise<ChartOfAccount> {
    // Priority 1: debit_account_id (pre-resolved in ARService)
    if (context.debit_account_id) {
      const acc = await this.coaRepository.findOne({ 
        where: { id: Number(context.debit_account_id) } 
      });
      if (acc) return acc;
    }

    // Priority 2: bank_id → BankLedgerMapping
    if (context.bank_id) {
      const mapping = await this.bankRepository.getLedgerByBankId(Number(context.bank_id));
      if (mapping?.ledger_account_id) {
        const acc = await this.coaRepository.findOne({ 
          where: { id: mapping.ledger_account_id } 
        });
        if (acc) return acc;
      }
    }

    throw new BadRequestException(
      'Cannot resolve debit account for bank_ledger. ' +
      'Provide debit_account_id or valid bank_id in context.'
    );
  }
}