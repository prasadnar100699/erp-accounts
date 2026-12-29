import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const ALLOWED_HRMS_TABLES = [
  'salary',
  'payroll_master',
  'salary_structure_master',
  'payroll_deduction_master',
  'allowance_master',
  'employee_advance',
  'employee_education_loan',
  'payroll_close',
] as const;

const NUMERIC_TYPES = new Set([
  'tinyint', 'smallint', 'mediumint', 'int', 'integer', 'bigint',
  'decimal', 'numeric', 'float', 'double', 'real',
]);

@Injectable()
export class PayrollSourceDiscoveryService {
  private readonly schema = (process.env.HRMS_DB_NAME || 'alchem_hrms').replace(/[^a-zA-Z0-9_]/g, '');

  constructor(
    @InjectDataSource('hrms') private readonly hrms: DataSource,
    @InjectDataSource() private readonly accounts: DataSource,
  ) {}

  /**
   * Read-only metadata discovery. Numeric columns are candidates only:
   * they are never assumed to be salary components or posted automatically.
   */
  async discover(companyKey: number) {
    if (!Number.isInteger(companyKey) || companyKey <= 0) {
      throw new BadRequestException('A valid companyKey is required.');
    }

    const placeholders = ALLOWED_HRMS_TABLES.map(() => '?').join(',');
    const columns: any[] = await this.hrms.query(
      `SELECT TABLE_SCHEMA AS source_schema, TABLE_NAME AS source_table,
              COLUMN_NAME AS source_field, DATA_TYPE AS data_type,
              COLUMN_TYPE AS column_type, IS_NULLABLE AS is_nullable,
              ORDINAL_POSITION AS ordinal_position
         FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = ?
          AND TABLE_NAME IN (${placeholders})
        ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [this.schema, ...ALLOWED_HRMS_TABLES],
    );

    const known: any[] = await this.accounts.query(
      `SELECT source_table, source_field, status, component_name, component_type
         FROM payroll_source_field_registry
        WHERE company_key = ? AND source_schema = ?`,
      [companyKey, this.schema],
    );
    const knownByKey = new Map(
      known.map((r) => [`${r.source_table}.${r.source_field}`, r]),
    );

    const discovered = columns.map((column) => {
      const registered = knownByKey.get(`${column.source_table}.${column.source_field}`);
      const isNumericCandidate = NUMERIC_TYPES.has(String(column.data_type).toLowerCase());
      return {
        ...column,
        is_numeric_candidate: isNumericCandidate,
        // Existing metadata is preserved. Discovery never promotes a field.
        status: registered?.status || 'UNREGISTERED',
        component_name: registered?.component_name || null,
        component_type: registered?.component_type || null,
        requires_review: !registered || registered.status !== 'APPROVED',
        posting_enabled: registered?.status === 'APPROVED',
      };
    });

    return {
      company_key: companyKey,
      source_schema: this.schema,
      source_tables: [...ALLOWED_HRMS_TABLES],
      discovered_column_count: discovered.length,
      numeric_candidate_count: discovered.filter((c) => c.is_numeric_candidate).length,
      note: 'Numeric columns are discovery candidates only. Registration, ledger mapping and maker-checker approval are required before posting.',
      columns: discovered,
    };
  }
}
