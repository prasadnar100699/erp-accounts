import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { SupplierLedgerService } from './supplier-ledger.service';
import { CustomerLedgerService } from './customer-ledger.service';

@Injectable()
export class AccountResolverService {
  private readonly logger = new Logger(AccountResolverService.name);

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly customerLedgerService: CustomerLedgerService,
  ) {}

  /**
   * Main orchestrator to resolve the correct Chart Of Account for a specific mapping line.
   */
  public async resolveAccount(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
  ): Promise<ChartOfAccount> {
    let account: ChartOfAccount | null = null;

    if (!mappingLine.isDynamic && mappingLine.accountId) {
      account = await this.resolveStaticAccount(mappingLine);
    } 
    else if (mappingLine.isDynamic && mappingLine.dynamicSource) {
      const dynamicSource = mappingLine.dynamicSource.toUpperCase().trim();

      switch (dynamicSource) {
        case 'SUPPLIER_LEDGER':
          account = await this.resolveSupplierLedger(context);
          break;
        case 'CUSTOMER_LEDGER':
          account = await this.resolveCustomerLedger(context);
          break;
        case 'CASH_ACCOUNT':
          account = await this.resolveCashAccount(context);
          break;
        case 'BANK_ACCOUNT':
          account = await this.resolveBankAccount(context);
          break;
        case 'INVENTORY_ACCOUNT':
          account = await this.resolveInventoryAccount(context);
          break;
        case 'EXPENSE_ACCOUNT':
          account = await this.resolveExpenseAccount(context);
          break;
        case 'REVENUE_ACCOUNT':
          account = await this.resolveRevenueAccount(context);
          break;
        case 'TAX_ACCOUNT':
          account = await this.resolveTaxAccount(context);
          break;
        default:
          throw new BadRequestException(
            `Unsupported dynamic account source strategy: '${mappingLine.dynamicSource}'`,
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

  public async resolveStaticAccount(mappingLine: AccountingEventMappingLine): Promise<ChartOfAccount | null> {
    if (!mappingLine.accountId) return null;
    return this.coaRepository.findOne({ where: { id: mappingLine.accountId } });
  }

  /**
   * Refactored: Delegates responsibility directly to SupplierLedgerService.
   */
  public async resolveSupplierLedger(context: PostingContext): Promise<ChartOfAccount | null> {
    const supplierKey = context.supplier_key || context.supplier_id;
    const companyKey = context.company_key || context.company_id || 0;

    if (!supplierKey) {
      throw new BadRequestException('Dynamic account configuration requires a valid supplier identifier in context.');
    }

    const accountId = await this.supplierLedgerService.ensureSupplierLedger(
      Number(supplierKey),
      Number(companyKey),
    );

    return this.coaRepository.findOne({ where: { id: accountId } });
  }

  /**
   * Refactored: Delegates responsibility directly to CustomerLedgerService.
   */
  public async resolveCustomerLedger(context: PostingContext): Promise<ChartOfAccount | null> {
    const clientId = context.client_id || context.customer_id;
    const companyKey = context.company_key || context.company_id || '0';

    if (!clientId) {
      throw new BadRequestException('Dynamic account configuration requires a valid client/customer identifier in context.');
    }

    const accountId = await this.customerLedgerService.ensureCustomerLedger(
      Number(clientId),
      String(companyKey),
    );

    return this.coaRepository.findOne({ where: { id: accountId } });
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
      throw new BadRequestException('Posting operation aborted: Target Chart of Account does not exist.');
    }
    if (!account.is_active) {
      throw new BadRequestException(`Posting operation aborted: Account [${account.code}] '${account.name}' is inactive.`);
    }
    if (!account.allow_posting) {
      throw new BadRequestException(`Posting operation aborted: Direct journals are forbidden on control account [${account.code}].`);
    }
    if (account.is_group) {
      throw new BadRequestException(`Posting operation aborted: Account [${account.code}] is a summary group node.`);
    }
  }

  private async resolveFallbackByContextField(context: PostingContext, fieldKey: string): Promise<ChartOfAccount | null> {
    const targetAccountId = context[fieldKey];
    if (!targetAccountId) {
      this.logger.debug(`Dynamic path requested parameter field '${fieldKey}' but it was omitted from context.`);
      return null;
    }
    return this.coaRepository.findOne({ where: { id: Number(targetAccountId) } });
  }
}