// src/modules/accounting/posting/services/supplier-ledger.service.ts
import { EntityManager } from 'typeorm';
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

// Accounts Domain Entities (Default Database)
import { ChartOfAccount } from '../../entities/coa.entity'; // Updated to export match name directly
import { SupplierCoaMapping } from '../../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';

// Inventory Domain Entities (Named 'inventory' Database Connection)
import { SupplierMaster as Supplier } from '../../integration/entities/supplier-master.entity';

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
    companyKey: number,
    queryRunner?: QueryRunner,
  ): Promise<number> {
    this.logger.log(
      `Executing supplier ledger assurance pipeline for Supplier Key: ${supplierKey}, Company: ${companyKey}`,
    );

    const manager: EntityManager = queryRunner ? queryRunner.manager : this.defaultDataSource.manager;

    // Step 1: High-performance bypass check outside of active transaction lock contexts
    const existingLedgerId = await this.findExistingLedger(supplierKey, companyKey, manager);
    if (existingLedgerId) {
      const accountExists = await manager
        .getRepository(ChartOfAccount)
        .findOne({ where: { id: existingLedgerId } });

      if (accountExists && !accountExists.is_group) {
        return existingLedgerId;
      }

      if (!accountExists) {
        this.logger.warn(`Detected orphaned ledger ID ${existingLedgerId} for supplier ${supplierKey}. Cleaning up...`);
        await this.cleanupOrphanedMapping(supplierKey, companyKey);
      }
    }

    // === Path A: Caller already has an open transaction — join it, do NOT open a second connection ===
    if (queryRunner) {
      const supplier = await this.validateInventorySupplier(supplierKey);
      const parentGroup = await this.findAccountsPayableParent(queryRunner);
      const ledgerCode = this.buildLedgerCode(supplierKey);

      const coaAccount = await this.createLedger(queryRunner, ledgerCode, supplier, parentGroup.id);
      await this.createSupplierMapping(queryRunner, supplierKey, coaAccount.id, companyKey);
      await this.createSupplierAccount(queryRunner, supplierKey, companyKey);

      this.logger.log(
        `Successfully completed ledger initialization (joined caller transaction) for Supplier Key: ${supplierKey}. Ledger ID: ${coaAccount.id}`,
      );

      return coaAccount.id;
    }

    // === Path B: No transaction supplied — open our own isolated one (original standalone behavior) ===
    const ownQueryRunner: QueryRunner = this.defaultDataSource.createQueryRunner();
    await ownQueryRunner.connect();
    await ownQueryRunner.startTransaction();

    try {
      const supplier = await this.validateInventorySupplier(supplierKey);
      const parentGroup = await this.findAccountsPayableParent(ownQueryRunner);
      const ledgerCode = this.buildLedgerCode(supplierKey);

      const coaAccount = await this.createLedger(
        ownQueryRunner,
        ledgerCode,
        supplier,
        parentGroup.id,
      );

      await this.createSupplierMapping(
        ownQueryRunner,
        supplierKey,
        coaAccount.id,
        companyKey,
      );

      await this.createSupplierAccount(ownQueryRunner, supplierKey, companyKey);

      await ownQueryRunner.commitTransaction();
      this.logger.log(`Successfully completed ledger initialization for Supplier Key: ${supplierKey}. Ledger ID: ${coaAccount.id}`);

      return coaAccount.id;
    } catch (error) {
      this.logger.error(
        `Failed executing transactional ledger assurance for Supplier Key: ${supplierKey}. Initiating rollback.`,
        error.stack,
      );
      await ownQueryRunner.rollbackTransaction();

      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(`Ledger synchronization engine failed: ${error.message}`);
    } finally {
      await ownQueryRunner.release();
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
    companyKey: number,
    manager?: EntityManager,
  ): Promise<number | null> {
    const mappingRepository = (manager ?? this.defaultDataSource.manager).getRepository(SupplierCoaMapping);

    const mapping = await mappingRepository.findOne({
      where: {
        supplierKey: supplierKey,
      },
      select: {
        coaAccountId: true,
      },
    });

    return mapping ? mapping.coaAccountId : null;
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
  public buildLedgerCode(supplierKey: number): string {
    const groupPrefix = '2100';
    
    // Enforce standardized mathematical segment scaling formatting via zero-fill operations
    const normalizedKey = String(supplierKey).padStart(4, '0');
    const computedCode = `${groupPrefix}-${normalizedKey}`;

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
      currency: supplier.supplier_currency || 'USD',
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
    companyKey: number,
  ): Promise<void> {
    const mappingRepository = queryRunner.manager.getRepository(SupplierCoaMapping);

    const checkMapping = await mappingRepository.findOne({
      where: {
        supplierKey: supplierKey,
      },
    });

    if (checkMapping) {
      if (checkMapping.coaAccountId !== coaAccountId) {
        throw new ConflictException(
          `Inconsistent Mapping Matrix: Supplier ${supplierKey} is already linked to alternative Ledger: ${checkMapping.coaAccountId}`,
        );
      }
      return;
    }

    const newMapping = mappingRepository.create({
      supplierKey: supplierKey,
      coaAccountId: coaAccountId,
      companyKey: String(companyKey),
    });

    await mappingRepository.save(newMapping);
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
    companyKey: number,
  ): Promise<void> {
    const apAccountRepository = queryRunner.manager.getRepository(ApSupplierAccount);

    const existingAccount = await apAccountRepository.findOne({
      where: {
        supplierKey: supplierKey,
        companyKey: String(companyKey) as any,
      },
    });

    if (existingAccount) {
      this.logger.debug(`Supplier sub-ledger balancing account already exists for Key: ${supplierKey}`);
      return;
    }

    const newApAccount = apAccountRepository.create({
      supplierKey: supplierKey,
      companyKey: String(companyKey),
      outstanding_amount: 0.0000,
      advance_amount: 0.0000,
      on_account_amount: 0.0000,
      unallocated_amount: 0.0000,
    } as any);

    await apAccountRepository.save(newApAccount);
  }


  /**
   * Cleans up orphaned supplier_coa_mapping entries that point to deleted/missing COA records.
   */
  public async cleanupOrphanedMapping(supplierKey: number, companyKey: number): Promise<void> {
    this.logger.warn(`Cleaning up orphaned mapping for supplier_key=${supplierKey}`);

    await this.defaultDataSource.manager.query(
      `DELETE FROM supplier_coa_mapping 
      WHERE supplier_key = ?`,
      [supplierKey]
    );

    // Also clean up any stale AP supplier account if needed
    await this.defaultDataSource.manager.query(
      `DELETE FROM ap_supplier_account 
      WHERE supplier_key = ? AND company_key = ?`,
      [supplierKey, String(companyKey)]
    );
  }
}