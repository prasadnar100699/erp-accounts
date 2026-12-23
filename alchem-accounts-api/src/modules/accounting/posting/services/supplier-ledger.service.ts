// src/modules/accounting/posting/services/supplier-ledger.service.ts
import { EntityManager } from 'typeorm';
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

// Accounts Domain Entities (Default Database)
import { ChartOfAccount } from '../../entities/coa.entity'; // Updated to export match name directly
import { SupplierCoaMapping } from '../../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';

// Inventory Domain Entities (Named 'inventory' Database Connection)
import { SupplierMaster as Supplier } from '../../integration/entities/supplier-master.entity';
import { SupportingAccounts } from '../../integration/entities/supporting-accounts.entity';

import { CompanyService } from '../../company/company.service';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { PartyCoaMappingService } from '../../party-ledger/services/party-coa-mapping.service';

/**
 * @class SupplierLedgerService
 * @description Enterprise orchestration service responsible for the idempotent provisioning
 * and resolution of Supplier Payable Ledgers within the Chart of Accounts (COA).
 */
@Injectable()
export class SupplierLedgerService {
  private readonly logger = new Logger(SupplierLedgerService.name);

  constructor(
    @InjectDataSource()
    private readonly defaultDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
    private readonly companyService: CompanyService,
    private readonly currenciesService: CurrenciesService,
    private readonly partyMapping: PartyCoaMappingService,
  ) {}

  /**
   * @method ensureSupplierLedger
   * @description Public entry point to resolve or construct a supplier ledger context.
   * Utilizes an isolated database transaction spanning all structural sub-mutations.
   * @param supplierKey Unique identity identifier of the vendor registry
   * @param companyKey Corporate scoping boundary for multi-tenant segment mapping
   * @returns Promise<number> Resolved primary key identifier of the ledger (coaAccountId)
   */
  public async ensureSupplierLedger(
    supplierKey: number,
    queryRunner?: QueryRunner,
    companyKey?: number | string,
  ): Promise<number> {

    this.logger.log(
      `Executing supplier ledger assurance pipeline for Supplier Key: ${supplierKey}`,
    );

    if (companyKey === undefined || companyKey === null || String(companyKey).trim() === '') {
      throw new BadRequestException('Company key is required to resolve a supplier ledger.');
    }

    const manager =
      queryRunner
        ? queryRunner.manager
        : this.defaultDataSource.manager;

    // Step 1 : Check existing mapping
    const existingLedgerId =
      await this.findExistingLedger(
        supplierKey,
        manager,
        String(companyKey),
        queryRunner,
      );

    if (existingLedgerId) {

      const account =
        await manager.getRepository(ChartOfAccount).findOne({
          where: {
            id: existingLedgerId,
          },
        });

      if (account && !account.is_group) {
        return existingLedgerId;
      }

      if (!account) {

        this.logger.warn(
          `Detected orphaned mapping for supplier ${supplierKey}`,
        );

        await this.cleanupOrphanedMapping(
          supplierKey,
        );

      }

    }

    // Use caller transaction
    if (queryRunner) {

      const supplier =
        await this.validateInventorySupplier(
          supplierKey,
        );

      const parent =
        await this.findAccountsPayableParent(
          queryRunner,
        );

      const ledgerCode =
        this.buildLedgerCode(
          supplierKey,
          String(companyKey),
        );

      const coa =
        await this.createLedger(
          queryRunner,
          ledgerCode,
          supplier,
          parent.id,
          companyKey,
        );

      await this.createSupplierMapping(
        queryRunner,
        supplierKey,
        coa.id,
        String(companyKey),
      );
      await this.partyMapping.link(queryRunner, String(companyKey), 'SUPPLIER', supplierKey, coa.id);

      await this.createSupplierAccount(
        queryRunner,
        supplierKey,
      );

      return coa.id;

    }

    // Standalone transaction

    const qr =
      this.defaultDataSource.createQueryRunner();

    await qr.connect();
    await qr.startTransaction();

    try {

      const supplier =
        await this.validateInventorySupplier(
          supplierKey,
        );

      const parent =
        await this.findAccountsPayableParent(
          qr,
        );

      const ledgerCode =
        this.buildLedgerCode(
          supplierKey,
          String(companyKey),
        );

      const coa =
        await this.createLedger(
          qr,
          ledgerCode,
          supplier,
          parent.id,
          companyKey,
        );

      await this.createSupplierMapping(
        qr,
        supplierKey,
        coa.id,
        String(companyKey),
      );
      await this.partyMapping.link(qr, String(companyKey), 'SUPPLIER', supplierKey, coa.id);

      await this.createSupplierAccount(
        qr,
        supplierKey,
      );

      await qr.commitTransaction();

      return coa.id;

    } catch (e) {

      await qr.rollbackTransaction();

      throw e;

    } finally {

      await qr.release();

    }

  }

  /**
   * @method findExistingLedger
   * @description Inspects the domain maps for an active relationship matching the query matrix.
   * @param supplierKey Foreign entity reference key
   * @param companyKey Multi-tenant isolation anchor (Passed as string to entity matching rules)
   * @param manager Optional EntityManager to read on — pass the caller's queryRunner.manager
   *                to keep this read on the same connection/transaction as the caller.
   * @returns Promise<number | null> The ledger identifier or null if unmapped
   */
  public async findExistingLedger(
    supplierKey: number,
    manager?: EntityManager,
    companyKey?: string,
    queryRunner?: QueryRunner,
  ): Promise<number | null> {

    const activeManager = manager ?? this.defaultDataSource.manager;
    if (companyKey) {
      const canonicalRows = await activeManager.query(
        `SELECT coa_account_id AS coaAccountId FROM party_coa_mapping
          WHERE company_key = ? AND party_type = 'SUPPLIER' AND party_id = ? AND is_active = 1 LIMIT 1`,
        [companyKey, supplierKey],
      );
      if (canonicalRows?.length) {
        const canonicalId = Number(canonicalRows[0].coaAccountId);
        const canonicalAccount = await activeManager.findOne(ChartOfAccount, { where: { id: canonicalId } });
        if (!canonicalAccount || canonicalAccount.is_group || !canonicalAccount.is_active || !canonicalAccount.allow_posting) {
          throw new ConflictException(`Supplier ${supplierKey} has an invalid mapped COA account ${canonicalId}. Reconcile before posting.`);
        }
        return canonicalId;
      }
    }

    const repo =
      (manager ?? this.defaultDataSource.manager)
        .getRepository(SupplierCoaMapping);

    const mapping =
      await repo.findOne({

        where: {
          supplierKey,
          ...(companyKey ? { companyKey } : {}),
        },

        select: {
          coaAccountId: true,
        },

      });

    if (mapping) {
      if (queryRunner && companyKey) {
        await this.partyMapping.link(queryRunner, companyKey, 'SUPPLIER', supplierKey, Number(mapping.coaAccountId));
      }
      return mapping.coaAccountId;
    }
    return null;

  }

  /**
   * @method validateInventorySupplier
   * @description Evaluates database registers outside the local domain to confirm vendor validity.
   * @param supplierKey Core relational mapping coordinate
   * @returns Promise<Supplier> Verified database record configuration context
   */
  private async validateInventorySupplier(supplierKey: number): Promise<Supplier> {
    const inventorySupplierRepository = this.inventoryDataSource.getRepository(Supplier);

    const supplier = await inventorySupplierRepository.findOne({
      where: { supplier_key: supplierKey },
    });

    if (!supplier) {
      throw new NotFoundException(`Supplier master registry item not found for key: ${supplierKey}`);
    }

    // Active status criteria evaluation: status context must reflect fully functional operations
    if (supplier.active_status !== 1 || supplier.is_delete === 1) {
      throw new ConflictException(
        `Supplier identity profile linked to key ${supplierKey} is either marked inactive or flag-deleted.`,
      );
    }

    return supplier;
  }

  /**
   * @method findAccountsPayableParent
   * @description Locates the authoritative account grouping root for integration schemas.
   * @param queryRunner Transacted processing frame instance
   * @returns Promise<ChartOfAccount> Evaluated control node definition
   */
  public async findAccountsPayableParent(queryRunner: QueryRunner): Promise<ChartOfAccount> {
    const coaRepository = queryRunner.manager.getRepository(ChartOfAccount);

    // Primary Execution Strategy: Match utilizing designated textual configuration mappings
    let parentGroup = await coaRepository.findOne({
      where: {
        name: 'Accounts Payable (Creditors)',
        is_group: true,
      },
    });

    // Contingency Fallback Vector: Match targeting explicit structural ledger code indexes
    if (!parentGroup) {
      this.logger.warn(`Primary grouping lookup failed. Executing fallback evaluation sequence on control node '2100'`);
      parentGroup = await coaRepository.findOne({
        where: {
          code: '2100',
          is_group: true,
        },
      });
    }

    if (!parentGroup) {
      throw new InternalServerErrorException(
        'Critical Infrastructure Error: Master Accounts Payable Control Grouping could not be located in the Chart of Accounts.',
      );
    }

    return parentGroup;
  }

  /**
   * @method buildLedgerCode
   * @description Formulates systematic ledger markers adhering to regulatory precision.
   * @param supplierKey Target system index values
   * @returns string Padded nomenclature token value matching standard ledger sizes
   */
  public buildLedgerCode(supplierKey: number, companyKey?: string): string {
    const groupPrefix = '2100';
    const normalizedKey = String(supplierKey).padStart(4, '0');
    const companySegment = String(companyKey ?? 'LEGACY').replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'DEFAULT';
    const computedCode = `${groupPrefix}-${companySegment}-${normalizedKey}`;

    this.logger.debug(`Derived analytical ledger ledger placement locator: ${computedCode}`);
    return computedCode;
  }

  /**
   * @method createLedger
   * @description Materializes structural record contexts inside the system domain tree.
   * @param queryRunner Current processing block query isolation frame
   * @param code Evaluated structure placement tracking metric
   * @param supplier Context payload defining operational labels
   * @param parentId Control hierarchy classification linking ID
   * @returns Promise<ChartOfAccount> Persisted ledger entity instance
   */
  public async createLedger(
    queryRunner: QueryRunner,
    code: string,
    supplier: Supplier,
    parentId: number,
    companyKey?: number | string,
  ): Promise<ChartOfAccount> {
    const coaRepository = queryRunner.manager.getRepository(ChartOfAccount);

    // Double-check allocation tracking maps to guard against duplicate entries
    const concurrentAccount = await coaRepository.findOne({
      where: { code },
    });

    if (concurrentAccount) {
      this.logger.warn(`Collision identified for ledger tracking metric [${code}]. Reallocating existing record instances.`);
      return concurrentAccount;
    }

    const newLedger = coaRepository.create({
      code,
      name: `Creditors - ${supplier.supplier_name}`,
      description: 'Auto-created payable ledger',
      account_type: 'LIABILITY',
      normal_balance: 'CREDIT',
      allow_posting: true,
      is_group: false,
      is_locked: false,
      system_account: false,
      is_active: true,
      currency: await this.companyService.getDefaultCurrency(companyKey),
      parent_id: parentId,
      is_default_control: false,
    });

    return coaRepository.save(newLedger);
  }

  /**
   * @method createSupplierMapping
   * @description Binds sub-ledger domain markers to financial records.
   * @param queryRunner Execution context manager instance
   * @param supplierKey Integration identifier
   * @param coaAccountId System ledger locator reference index
   * @param companyKey Multi-tenant configuration mapping coordinate
   */
  public async createSupplierMapping(
    queryRunner: QueryRunner,
    supplierKey: number,
    coaAccountId: number,
    companyKey?: string,
  ): Promise<void> {

    const repo =
      queryRunner.manager.getRepository(
        SupplierCoaMapping,
      );

    const existing =
      await repo.findOne({

        where: {
          supplierKey,
          ...(companyKey ? { companyKey } : {}),
        },

      });

    if (existing) {

      return;

    }

    const mapping =
      repo.create({

        supplierKey,
        companyKey: companyKey ?? '0',
        coaAccountId,

      });

    await repo.save(
      mapping,
    );

  }

  /**
   * @method createSupplierAccount
   * @description Instantiates dynamic balance management dimensions tracking trade lines.
   * @param queryRunner Database isolation wrapper processing interface
   * @param supplierKey Relational mapping identity tracking block
   * @param companyKey Multi-tenant isolation anchor
   */
  public async createSupplierAccount(
    queryRunner: QueryRunner,
    supplierKey: number,
  ): Promise<void> {

    const repo =
      queryRunner.manager.getRepository(
        ApSupplierAccount,
      );

    const existing =
      await repo.findOne({

        where: {
          supplierKey,
        },

      });

    if (existing) {

      return;

    }

    const account =
      repo.create({

        supplierKey,

        outstanding_amount: 0,

        advance_amount: 0,

        on_account_amount: 0,

        unallocated_amount: 0,

      } as any);

    await repo.save(
      account,
    );

  }


  /**
   * Cleans up orphaned supplier_coa_mapping entries that point to deleted/missing COA records.
   */
  public async cleanupOrphanedMapping(
    supplierKey: number,
  ): Promise<void> {

    await this.defaultDataSource.manager.query(

      `
      DELETE
      FROM supplier_coa_mapping
      WHERE supplier_key = ?
      `,

      [
        supplierKey,
      ],

    );

    await this.defaultDataSource.manager.query(

      `
      DELETE
      FROM ap_supplier_account
      WHERE supplier_key = ?
      `,

      [
        supplierKey,
      ],

    );

  }

  private async validateSupportingAccount(
      supportingAccountKey: number,
  ): Promise<SupportingAccounts> {

      const repo =
          this.inventoryDataSource.getRepository(SupportingAccounts);

      const account = await repo.findOne({
          where: {
              supporting_accounts_key: supportingAccountKey,
          },
      });

      if (!account) {
          throw new NotFoundException(
              `Supporting Account ${supportingAccountKey} not found`,
          );
      }

      return account;
  }

  public async ensureSupportingAccountLedger(
      supportingAccountKey: number,
      queryRunner?: QueryRunner,
  ): Promise<number> {

      const manager =
          queryRunner
              ? queryRunner.manager
              : this.defaultDataSource.manager;

      const existing =
          await this.findExistingLedger(
              supportingAccountKey,
              manager,
          );

      if (existing) {
          return existing;
      }

      const qr =
          queryRunner ??
          this.defaultDataSource.createQueryRunner();

      if (!queryRunner) {
          await qr.connect();
          await qr.startTransaction();
      }

      try {

          const supportingAccount =
              await this.validateSupportingAccount(
                  supportingAccountKey,
              );

          const parent =
              await this.findAccountsPayableParent(qr);

          const code =
              this.buildLedgerCode(
                  supportingAccountKey,
              );

          const coaRepo =
              qr.manager.getRepository(ChartOfAccount);

          const ledger =
              await coaRepo.save(
                  coaRepo.create({
                      code,
                      name: `Creditors - ${supportingAccount.name}`,
                      description: 'Auto-created Agent Ledger',
                      account_type: 'LIABILITY',
                      normal_balance: 'CREDIT',
                      allow_posting: true,
                      is_group: false,
                      is_locked: false,
                      system_account: false,
                      is_active: true,
                      currency: 'BIF',
                      parent_id: parent.id,
                  }),
              );

          await this.createSupplierMapping(
              qr,
              supportingAccountKey,
              ledger.id,
          );

          await this.createSupplierAccount(
              qr,
              supportingAccountKey,
          );

          if (!queryRunner) {
              await qr.commitTransaction();
          }

          return ledger.id;

      } catch (e) {

          if (!queryRunner) {
              await qr.rollbackTransaction();
          }

          throw e;

      } finally {

          if (!queryRunner) {
              await qr.release();
          }

      }
  }

  /**
   * supplier_currency holds a currency KEY (possibly comma-separated), not a code.
   * Take the first entry, map it to a code, and fall back to the company currency.
   */
  private async resolveLedgerCurrency(
    raw?: string | number | null,
  ): Promise<string> {
    // supplier_currency is a currency KEY, possibly comma-separated ("2,5")
    const first = String(raw ?? '').split(',')[0].trim();

    if (first) {
      // Already a code such as "USD" / "BIF"
      if (/^[A-Za-z]{3}$/.test(first)) return first.toUpperCase();

      // Numeric key → code
      const key = Number(first);
      if (Number.isInteger(key) && key > 0) {
        const currency = await this.currenciesService.getCurrencyById(key);
        if (currency?.currency_code) {
          return String(currency.currency_code).toUpperCase();
        }
      }
    }

    return this.companyService.getDefaultCurrency();
  }
}