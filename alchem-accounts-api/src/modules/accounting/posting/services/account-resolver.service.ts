import { Injectable, BadRequestException, ConflictException, Logger, InternalServerErrorException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';   // ← add QueryRunner here
import { ChartOfAccount } from '../../entities/coa.entity';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { SupplierLedgerService } from './supplier-ledger.service';
import { CustomerLedgerService } from './customer-ledger.service';
import { ARBankRepository } from '../../ar/repositories/ar-bank.repository';
import { EmployeeLedgerService } from './employee-ledger.service';
@Injectable()
export class AccountResolverService {
  private readonly logger = new Logger(AccountResolverService.name);

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly customerLedgerService: CustomerLedgerService,
    private readonly bankRepository: ARBankRepository,
    private readonly employeeLedgerService: EmployeeLedgerService,
  ) {}

  public async resolveCustomerOrCash(
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {

    const isSalesInvoice =
      context.reference_type === 'SALES_INVOICE' ||
      context.event_code === 'SALES_INVOICE';

    // inside resolveCustomerOrCash()

    const normalizedInvoiceType = String(context.invoice_type || '').toUpperCase().trim();

    if (isSalesInvoice) {
      // Cash Invoice: debit Cash-in-Hand directly. Client ledger is never touched.
      if (normalizedInvoiceType.includes('CASH')) {
        const cash = await this.resolveCashAccount(context);
        if (!cash) {
          throw new BadRequestException(
            'Cash Invoice posting failed: Cash-in-Hand account could not be resolved.',
          );
        }
        return cash;
      }

      // Credit / any other type → customer ledger (strict, no silent fallback)
      return this.resolveCustomerLedger(context, queryRunner);
    }

    // Non-sales-invoice callers keep the original resilient behavior.
    try {
      return await this.resolveCustomerLedger(context, queryRunner);
    } catch (e) {
      this.logger.warn(`Customer ledger failed. Falling back to Cash account. ${e.message}`);
      const cash = await this.resolveCashAccount(context);
      if (!cash) {
        throw new BadRequestException('Cash account could not be resolved.');
      }
      return cash;
    }
  }

  public async resolveAccount(
    mappingLine: AccountingEventMappingLine,
    context: PostingContext,
    queryRunner: QueryRunner,   // ← add this param
    options: { readOnly?: boolean } = {},
  ): Promise<ChartOfAccount> {
    let account: ChartOfAccount | null = null;

    if (!mappingLine.isDynamic && mappingLine.accountId) {
      account = await this.resolveStaticAccount(mappingLine);
    } else if (mappingLine.isDynamic && mappingLine.dynamicSource) {
      const rawSource = mappingLine.dynamicSource?.toString().toUpperCase().trim();

      switch (rawSource) {
        case 'SUPPLIER_LEDGER':
        case 'SUPPLIER':
          account = await this.resolveSupplierLedger(context, queryRunner);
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

        // Add more explicit fallbacks
        case 'CUSTOMER':
        case 'DEBTOR':
          try {
            account = await this.resolveCustomerLedger(context, queryRunner);
          } catch (e) {
            this.logger.warn(`Customer resolution failed for seq ${mappingLine.sequence}, falling back to cash: ${e.message}`);
            account = await this.resolveCashAccount(context);
          }
          break;

        case 'EMPLOYEE_LEDGER':
          account = options.readOnly
            ? await this.employeeLedgerService.resolveEmployeeLedgerForPreview(
                context,
                queryRunner,
              )
            : await this.employeeLedgerService.resolveEmployeeLedger(
                context,
                queryRunner,
              );
          break;

        case 'CASH_OR_BANK_LEDGER':
          account =
            context.payment_mode === 'CASH'
              ? await this.resolveCashAccount(context)
              : await this.resolveBankAccount(context);
          break;

        default:
          this.logger.warn(`Unknown dynamic source '${rawSource}' for seq ${mappingLine.sequence}. Falling back to cash account.`);
          account = await this.resolveCashAccount(context);
          break;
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
  public async resolveSupplierLedger(
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {

    const supplierKey = context.supplier_key || context.supplier_id;

    if (!supplierKey) {
      throw new BadRequestException(
        'Supplier identifier required for supplier_ledger',
      );
    }

    const supplierKeyNum = Number(supplierKey);

    let accountId: number;

    // Resolve ledger
    if (context.reference_type === 'AGENT_INVOICE') {

      accountId =
        await this.supplierLedgerService.ensureSupportingAccountLedger(
          supplierKeyNum,
          queryRunner,
        );

    } else {

      accountId =
        await this.supplierLedgerService.ensureSupplierLedger(
          supplierKeyNum,
          queryRunner,
          context.company_id ?? context.company_key,
        );

    }

    let account = await queryRunner.manager.findOne(
      ChartOfAccount,
      {
        where: {
          id: accountId,
        },
      },
    );

    // Mapping points to an invalid/group account
    if (!account || account.is_group) {

      this.logger.warn(
        `Supplier ledger resolved to invalid account. Recreating mapping.`,
      );

      await this.supplierLedgerService.cleanupOrphanedMapping(
        supplierKeyNum,
      );

      if (context.reference_type === 'AGENT_INVOICE') {

        accountId =
          await this.supplierLedgerService.ensureSupportingAccountLedger(
            supplierKeyNum,
            queryRunner,
          );

      } else {

        accountId =
          await this.supplierLedgerService.ensureSupplierLedger(
            supplierKeyNum,
            queryRunner,
            context.company_id ?? context.company_key,
          );

      }

      account = await queryRunner.manager.findOne(
        ChartOfAccount,
        {
          where: {
            id: accountId,
          },
        },
      );
    }

    if (!account || account.is_group) {
      throw new BadRequestException(
        `Supplier ledger for key ${supplierKeyNum} resolved to an invalid posting account.`,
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
      queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {

      const clientId =
          context.client_id || context.customer_id;

      const companyKey =
          context.company_key || context.company_id || '0';

      if (!clientId) {
          throw new BadRequestException(
              'Dynamic account configuration requires a valid customer.'
          );
      }

      // Sales invoice posting is interactive: never auto-create a customer COA
      // from the posting engine. The caller must create it through the COA modal.
      const isSalesInvoice =
          String(context.reference_type || '').toUpperCase() === 'SALES_INVOICE' ||
          String(context.event_code || '').toUpperCase() === 'SALES_INVOICE';

      if (isSalesInvoice) {
          const existingLedgerId = await this.customerLedgerService.findExistingLedger(
              Number(clientId),
              String(companyKey),
              queryRunner,
          );

          if (!existingLedgerId) {
              const customer = await this.customerLedgerService.loadCustomer(Number(clientId));
              const parentGroup = await this.customerLedgerService.findAccountsReceivableParent(queryRunner);
              throw new ConflictException({
                  code: 'MISSING_CUSTOMER_LEDGER',
                  message: 'Customer ledger is not created. Create the customer COA before posting this sales invoice.',
                  customerLedgerSetup: {
                      clientId: Number(clientId),
                      customerName: String((customer as any).clientName ?? (customer as any).client_name ?? `Customer ${clientId}`),
                      companyKey: String(companyKey),
                      coaCode: this.customerLedgerService.buildLedgerCode(Number(clientId), String(companyKey)),
                      parentId: Number(parentGroup.id),
                  },
              });
          }

          const existingAccount = await queryRunner.manager.findOne(ChartOfAccount, {
              where: { id: existingLedgerId },
          });
          if (!existingAccount) {
              throw new BadRequestException('Mapped customer COA account does not exist.');
          }
          return existingAccount;
      }

      const accountId =
          await this.customerLedgerService.ensureCustomerLedger(
              Number(clientId),
              String(companyKey),
              queryRunner,
          );

      const account =
          await queryRunner.manager.findOne(
              ChartOfAccount,
              {
                  where: {
                      id: accountId,
                  },
              },
          );

      if (!account) {
          throw new BadRequestException(
              `Customer ledger not found`
          );
      }

      return account;
  }

  public async resolveCashAccount(context: PostingContext): Promise<ChartOfAccount | null> {
    // Optional caller override (still not a hardcoded value in our code)
    if (context.cash_account_id) {
      return this.coaRepository.findOne({
        where: { id: Number(context.cash_account_id) },
      });
    }

    // Resolve the system default cash ledger by flags only
    const cash = await this.coaRepository.findOne({
      where: {
        is_default_control: true,   // system-marked default
        allow_posting: true,
        is_group: false,
        is_active: true,
        account_type: 'ASSET',
        normal_balance: 'DEBIT',
      },
    });

    if (cash) {
      return cash;
    }

    // Fallback: any active postable asset marked as default control
    return this.coaRepository
      .createQueryBuilder('coa')
      .where('coa.is_default_control = 1')
      .andWhere('coa.allow_posting = 1')
      .andWhere('coa.is_group = 0')
      .andWhere('coa.is_active = 1')
      .andWhere('coa.account_type = :type', { type: 'ASSET' })
      .getOne();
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
      throw new BadRequestException('Target Chart of Account does not exist.');
    }
    if (!account.is_active) {
      throw new BadRequestException(`Account [${account.code}] '${account.name}' is inactive.`);
    }
    if (account.is_group) {
      throw new BadRequestException(`Account [${account.code}] '${account.name}' is a summary group node.`);
    }
    if (!account.allow_posting) {
      throw new BadRequestException(`Direct journals are forbidden on control/group account [${account.code}].`);
    }
  }

  private async resolveFallbackByContextField(
    context: PostingContext,
    fieldKey: string,
  ): Promise<ChartOfAccount | null> {
    const targetAccountId = context[fieldKey];
    
    if (targetAccountId) {
      return this.coaRepository.findOne({ where: { id: Number(targetAccountId) } });
    }

    // Default fallback for cash when field is missing
    if (fieldKey === 'cash_account_id') {
      this.logger.debug('cash_account_id missing in context → using default Cash-in-Hand (ID 5)');
      return this.coaRepository.findOne({ where: { id: 5 } });
    }

    this.logger.debug(`Dynamic path requested parameter field '${fieldKey}' but it was omitted from context.`);
    return null;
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