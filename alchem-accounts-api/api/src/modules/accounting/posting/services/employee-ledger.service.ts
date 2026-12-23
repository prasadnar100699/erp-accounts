import {
  Injectable,
  Logger,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';
import { EmployeeCoaMapping } from '../../entities/employee-coa-mapping.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { CompanyService } from '../../company/company.service';

function isDuplicateEntry(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    code?: unknown;
    errno?: unknown;
    driverError?: { code?: unknown; errno?: unknown };
  };
  return (
    value.code === 'ER_DUP_ENTRY' ||
    Number(value.errno) === 1062 ||
    value.driverError?.code === 'ER_DUP_ENTRY' ||
    Number(value.driverError?.errno) === 1062
  );
}

@Injectable()
export class EmployeeLedgerService {
  private readonly logger = new Logger(EmployeeLedgerService.name);

  constructor(
    @InjectDataSource() private readonly defaultDataSource: DataSource,
    @InjectDataSource('hrms') private readonly hrmsDataSource: DataSource,
    private readonly companyService: CompanyService,
  ) {}

  public async resolveEmployeeLedger(
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {
    const employeeKey = Number(context.employee_key ?? context.supplier_key);
    if (!employeeKey) {
      throw new InternalServerErrorException(
        'employee_key required for EMPLOYEE_LEDGER',
      );
    }

    const mappingRepo = queryRunner.manager.getRepository(EmployeeCoaMapping);
    const coaRepo = queryRunner.manager.getRepository(ChartOfAccount);

    // 1. Existing mapping
    const mapping = await mappingRepo.findOne({ where: { employeeKey } });
    if (mapping) {
      const existingAccount = await coaRepo.findOne({
        where: { id: mapping.coaAccountId },
      });
      if (existingAccount && !existingAccount.is_group && existingAccount.allow_posting) {
        return existingAccount;
      }
      // Orphaned / invalid mapping → drop and recreate
      this.logger.warn(
        `Orphaned employee COA mapping for key ${employeeKey} — recreating`,
      );
      await mappingRepo.delete({ employeeKey });
    }

    // 2. Employee name from user DB
    const userDb = process.env.USER_DB_NAME || 'alchem_user_service';
    const employeeRows = await this.hrmsDataSource.query(
      `SELECT user_key, first_name, last_name
       FROM \`${userDb}\`.users
       WHERE user_key = ? LIMIT 1`,
      [employeeKey],
    );

    if (!employeeRows?.[0]) {
      throw new NotFoundException(`Employee ${employeeKey} not found`);
    }

    const empName = `${employeeRows[0].first_name || ''} ${
      employeeRows[0].last_name || ''
    }`.trim() || `Employee ${employeeKey}`;

    // 3. Parent control group from COA (no hardcoded code)
    const parent = await this.findSalaryPayableParent(queryRunner);

    // Child code derived from parent.code (e.g. 2250-0007), never a fixed prefix
    const code = this.buildLedgerCode(parent.code, employeeKey);

    // 4. Find or create leaf ledger under that parent
    let account = await coaRepo.findOne({ where: { code } });

    if (!account) {
      const currency =
        (context.currency as string) ||
        (await this.companyService.getDefaultCurrency());

      const newAccount = coaRepo.create({
        code,
        name: `Salary Payable - ${empName}`,
        description: 'Auto-created employee salary payable ledger',
        account_type: parent.account_type || 'LIABILITY',
        normal_balance: parent.normal_balance || 'CREDIT',
        allow_posting: true,
        is_group: false,
        is_locked: false,
        system_account: false,
        is_active: true,
        currency,
        parent_id: parent.id,
        is_default_control: false,
      } as Partial<ChartOfAccount>);

      try {
        account = await coaRepo.save(newAccount);
      } catch (error) {
        if (!isDuplicateEntry(error)) throw error;
        const concurrentAccount = await coaRepo.findOne({ where: { code } });
        if (!concurrentAccount) throw error;
        account = concurrentAccount;
      }
      this.logger.log(
        `Created employee ledger ${code} (${account.id}) under parent ${parent.code}`,
      );
    }

    // 5. Persist mapping
    try {
      await mappingRepo.save(
        mappingRepo.create({
          employeeKey,
          coaAccountId: account.id,
        }),
      );
    } catch (error) {
      if (!isDuplicateEntry(error)) throw error;
      const concurrentMapping = await mappingRepo.findOne({
        where: { employeeKey },
      });
      if (!concurrentMapping) throw error;
      const concurrentAccount = await coaRepo.findOne({
        where: { id: concurrentMapping.coaAccountId },
      });
      if (
        !concurrentAccount ||
        concurrentAccount.is_group ||
        !concurrentAccount.allow_posting
      ) {
        throw error;
      }
      return concurrentAccount;
    }

    return account;
  }

  public async resolveEmployeeLedgerForPreview(
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {
    const employeeKey = Number(context.employee_key ?? context.supplier_key);
    if (!employeeKey) {
      throw new InternalServerErrorException(
        'employee_key required for EMPLOYEE_LEDGER',
      );
    }

    const mappingRepo = queryRunner.manager.getRepository(EmployeeCoaMapping);
    const coaRepo = queryRunner.manager.getRepository(ChartOfAccount);
    const mapping = await mappingRepo.findOne({ where: { employeeKey } });

    if (mapping) {
      const mappedAccount = await coaRepo.findOne({
        where: { id: mapping.coaAccountId },
      });
      if (
        mappedAccount &&
        !mappedAccount.is_group &&
        mappedAccount.allow_posting
      ) {
        return mappedAccount;
      }
    }

    const parent = await this.findSalaryPayableParent(queryRunner);
    const code = this.buildLedgerCode(parent.code, employeeKey);
    const account = await coaRepo.findOne({ where: { code } });

    if (account && !account.is_group && account.allow_posting) {
      return account;
    }

    throw new NotFoundException(
      `Salary payable ledger for employee ${employeeKey} is not provisioned.`,
    );
  }

  /**
   * Resolves the Salary Payable control group from COA only.
   * Prefer name + is_group, then is_default_control under LIABILITY groups
   * whose name mentions salary payable — never a fixed account code.
   */
  private async findSalaryPayableParent(
    queryRunner: QueryRunner,
  ): Promise<ChartOfAccount> {
    const repo = queryRunner.manager.getRepository(ChartOfAccount);

    // Primary: exact control name from COA seed
    let parent = await repo.findOne({
      where: {
        name: 'Salary Payable (Employees)',
        is_group: true,
        is_active: true,
      },
    });

    if (parent) return parent;

    // Secondary: default-control group under liabilities (seed marks 2250 this way)
    parent = await repo.findOne({
      where: {
        is_group: true,
        is_default_control: true,
        is_active: true,
        account_type: 'LIABILITY',
      },
      // Prefer the one whose name indicates salary payable if several exist
    });

    if (parent && /salary\s*payable/i.test(parent.name || '')) {
      return parent;
    }

    // Tertiary: any active group whose name is Salary Payable…
    parent = await repo
      .createQueryBuilder('coa')
      .where('coa.is_group = 1')
      .andWhere('coa.is_active = 1')
      .andWhere('coa.allow_posting = 0')
      .andWhere('LOWER(coa.name) LIKE :name', {
        name: '%salary payable%',
      })
      .orderBy('coa.id', 'ASC')
      .getOne();

    if (parent) return parent;

    throw new InternalServerErrorException(
      'Salary Payable control group is missing from Chart of Accounts. ' +
        'Create a group named "Salary Payable (Employees)" (is_group=true) in COA.',
    );
  }

  /**
   * Child code = parent group code + padded employee key.
   * Example: parent 2250 + key 7 → "2250-0007"
   */
  private buildLedgerCode(parentCode: string, employeeKey: number): string {
    const prefix = (parentCode || '').trim();
    if (!prefix) {
      throw new InternalServerErrorException(
        'Salary Payable parent has no code; cannot build employee ledger code.',
      );
    }
    const normalizedKey = String(employeeKey).padStart(4, '0');
    return `${prefix}-${normalizedKey}`;
  }
}