import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const ALLOWED_TABLES = ['salary', 'payroll_master', 'salary_structure_master', 'payroll_deduction_master', 'allowance_master', 'employee_advance', 'employee_education_loan', 'payroll_close'];
const MONETARY_TYPES = new Set(['decimal', 'double', 'float', 'int', 'bigint', 'numeric']);
const MONEY_NAME = /(salary|allowance|amount|recovery|social_security|pension|tax|bonus|deduction|compensation|payment|gross|net|stipend|benefit|overtime|bcb|bancob|ibb)/i;
const NON_MONEY_NAME = /(^id$|_id$|_key$|_days$|^is_|^status$|^year$|^month$|^user_id$|^employee_id$|^company_key$|^salary_id$)/i;

@Injectable()
export class PayrollAccountingConfigService {
  private readonly hrmsDb = process.env.HRMS_DB_NAME || 'alchem_hrms';
  constructor(
    @InjectDataSource() private readonly accounts: DataSource,
    @InjectDataSource('hrms') private readonly hrms: DataSource,
  ) {}

  async discover(companyKey: number) {
    const tables = ALLOWED_TABLES.map(() => '?').join(',');
    const rows = await this.hrms.query(
      `SELECT TABLE_NAME AS source_table, COLUMN_NAME AS source_column, DATA_TYPE AS data_type, IS_NULLABLE AS is_nullable, COLUMN_KEY AS column_key
       FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (${tables}) ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [this.hrmsDb, ...ALLOWED_TABLES],
    );
    const registered = await this.accounts.query(
      `SELECT id, source_table, source_column, component_name, component_category, is_active, discovery_status
       FROM payroll_component_master WHERE company_key = ?`, [companyKey],
    );
    const bySource = new Map<string, Record<string, any>>(
      registered.map((r: any) => [
        `${r.source_table}.${r.source_column}`,
        r,
      ] as [string, Record<string, any>]),
    );
    return rows.map((r: any) => {
      const existing = bySource.get(`${r.source_table}.${r.source_column}`);
      return {
        ...r,
        numeric_candidate: MONETARY_TYPES.has(String(r.data_type).toLowerCase()) && MONEY_NAME.test(String(r.source_column)) && !NON_MONEY_NAME.test(String(r.source_column)) && String(r.column_key || '') !== 'PRI',
        registered: !!existing,
        component: existing || null,
        discovery_status: existing?.discovery_status || 'DISCOVERED',
      };
    });
  }

  async listComponents(companyKey: number) {
    return this.accounts.query(`SELECT * FROM payroll_component_master WHERE company_key = ? ORDER BY source_table, source_column`, [companyKey]);
  }

  async registerComponent(companyKey: number, actorId: number | null, dto: any) {
    const table = String(dto.source_table || 'salary');
    const column = String(dto.source_column || '');
    if (!ALLOWED_TABLES.includes(table) || !/^[a-zA-Z0-9_]+$/.test(column)) throw new BadRequestException('Unsupported HRMS source field');
    const exists = await this.hrms.query(`SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`, [this.hrmsDb, table, column]);
    if (!exists.length) throw new BadRequestException('The selected source field does not exist in HRMS');
    const sourceType = await this.hrms.query(`SELECT DATA_TYPE AS data_type, COLUMN_KEY AS column_key FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1`, [this.hrmsDb,table,column]);
    if (!sourceType.length || !MONETARY_TYPES.has(String(sourceType[0].data_type).toLowerCase()) || !MONEY_NAME.test(column) || NON_MONEY_NAME.test(column) || String(sourceType[0].column_key || '') === 'PRI') throw new BadRequestException('Only plausible monetary source fields can be registered as payroll components');
    const result = await this.accounts.query(
      `INSERT INTO payroll_component_master (company_key, component_code, component_name, source_table, source_column, component_category, calculation_type, employee_level, created_by, discovery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'REGISTERED')`,
      [companyKey, dto.component_code, dto.component_name, table, column, dto.component_category, dto.calculation_type || 'DIRECT', dto.employee_level ? 1 : 0, actorId],
    );
    return this.accounts.query(`SELECT * FROM payroll_component_master WHERE id = ?`, [result.insertId]).then((r) => r[0]);
  }

  async listMappings(companyKey: number) {
    return this.accounts.query(
      `SELECT m.*, COUNT(DISTINCT l.id) AS line_count FROM payroll_accounting_mapping m LEFT JOIN payroll_accounting_mapping_line l ON l.mapping_id=m.id AND l.is_active=1 WHERE m.company_key=? GROUP BY m.id ORDER BY m.mapping_version DESC`, [companyKey],
    );
  }

  async getMapping(companyKey: number, mappingId: number) {
    const rows = await this.accounts.query(`SELECT * FROM payroll_accounting_mapping WHERE id=? AND company_key=? LIMIT 1`, [mappingId, companyKey]);
    if (!rows.length) throw new NotFoundException('Payroll mapping not found');
    const lines = await this.accounts.query(
      `SELECT l.*, c.component_code, c.component_name, c.source_table, c.source_column, coa.code AS ledger_code, coa.name AS ledger_name
       FROM payroll_accounting_mapping_line l JOIN payroll_component_master c ON c.id=l.component_id
       LEFT JOIN chart_of_accounts coa ON coa.id=l.ledger_id WHERE l.mapping_id=? ORDER BY l.sequence_no, l.id`, [mappingId],
    );
    return { ...rows[0], lines };
  }

  async createMapping(companyKey: number, actorId: number | null, dto: any) {
    if (!dto.mapping_name || !dto.effective_from || !Array.isArray(dto.lines) || !dto.lines.length) throw new BadRequestException('Mapping name, effective date and at least one mapping line are required');
    const latest = await this.accounts.query(`SELECT COALESCE(MAX(mapping_version),0) AS version FROM payroll_accounting_mapping WHERE company_key=?`, [companyKey]);
    const version = Number(latest[0]?.version || 0) + 1;
    const runner = this.accounts.createQueryRunner();
    await runner.connect(); await runner.startTransaction();
    try {
      const result = await runner.query(`INSERT INTO payroll_accounting_mapping (company_key,mapping_name,mapping_version,effective_from,effective_to,status,created_by) VALUES (?,?,?,?,?,'DRAFT',?)`, [companyKey,dto.mapping_name,version,dto.effective_from,dto.effective_to || null,actorId]);
      const mappingId = Number(result.insertId);
      for (const line of dto.lines) {
        if (!Number.isInteger(Number(line.component_id)) || !Number.isInteger(Number(line.ledger_id)) || !['DEBIT','CREDIT'].includes(line.posting_side)) throw new BadRequestException('Every mapping line needs a component, ledger and posting side');
        const component = await runner.query(`SELECT id FROM payroll_component_master WHERE id=? AND company_key=? AND is_active=1 LIMIT 1`, [line.component_id, companyKey]);
        const ledger = await runner.query(`SELECT id FROM chart_of_accounts WHERE id=? AND is_active=1 AND allow_posting=1 AND is_group=0 LIMIT 1`, [line.ledger_id]);
        if (!component.length) throw new BadRequestException(`Component ${line.component_id} is not registered for this company`);
        if (!ledger.length) throw new BadRequestException(`Ledger ${line.ledger_id} is not an active posting ledger`);
        await runner.query(`INSERT INTO payroll_accounting_mapping_line (mapping_id,component_id,ledger_id,posting_side,amount_rule,percentage,formula_expression,employee_ledger_required,narration,sequence_no) VALUES (?,?,?,?,?,?,?,?,?,?)`, [mappingId,line.component_id,line.ledger_id,line.posting_side,line.amount_rule || 'DIRECT',line.percentage ?? null,line.formula_expression ?? null,line.employee_ledger_required ? 1 : 0,line.narration ?? null,line.sequence_no ?? 0]);
      }
      await runner.commitTransaction();
      return this.getMapping(companyKey, mappingId);
    } catch (error) { await runner.rollbackTransaction(); throw error; }
    finally { await runner.release(); }
  }

  async submitMapping(companyKey: number, mappingId: number, actorId: number | null) {
    const mapping = await this.getMapping(companyKey, mappingId);
    if (mapping.status !== 'DRAFT' && mapping.status !== 'REJECTED') throw new ConflictException('Only draft or rejected mappings can be submitted');
    if (!mapping.lines.length) throw new BadRequestException('Mapping has no active lines');
    if (!mapping.lines.some((line: any) => line.posting_side === 'DEBIT') || !mapping.lines.some((line: any) => line.posting_side === 'CREDIT')) throw new BadRequestException('Mapping must contain at least one debit line and one credit line');
    await this.accounts.query(`UPDATE payroll_accounting_mapping SET status='PENDING_APPROVAL' WHERE id=? AND company_key=?`, [mappingId,companyKey]);
    await this.accounts.query(`INSERT INTO payroll_accounting_mapping_approval (mapping_id,action,actor_user_id) VALUES (?,'SUBMITTED',?)`, [mappingId,actorId]);
    return this.getMapping(companyKey,mappingId);
  }

  async approveMapping(companyKey: number, mappingId: number, actorId: number | null, comments?: string) {
    const mapping = await this.getMapping(companyKey,mappingId);
    if (mapping.status !== 'PENDING_APPROVAL') throw new ConflictException('Mapping is not awaiting approval');
    if (mapping.created_by && actorId && Number(mapping.created_by) === Number(actorId)) throw new BadRequestException('Maker cannot approve their own mapping');
    const runner = this.accounts.createQueryRunner(); await runner.connect(); await runner.startTransaction();
    try {
      await runner.query(`UPDATE payroll_accounting_mapping SET status='SUPERSEDED', effective_to=DATE_SUB(?, INTERVAL 1 DAY) WHERE company_key=? AND status='APPROVED' AND effective_to IS NULL AND effective_from < ?`, [mapping.effective_from,companyKey,mapping.effective_from]);
      await runner.query(`UPDATE payroll_accounting_mapping SET status='APPROVED',approved_by=?,approved_at=NOW() WHERE id=? AND company_key=?`, [actorId,mappingId,companyKey]);
      await runner.query(`INSERT INTO payroll_accounting_mapping_approval (mapping_id,action,actor_user_id,comments) VALUES (?,'APPROVED',?,?)`, [mappingId,actorId,comments || null]);
      await runner.commitTransaction();
    } catch (error) { await runner.rollbackTransaction(); throw error; } finally { await runner.release(); }
    return this.getMapping(companyKey,mappingId);
  }

  async rejectMapping(companyKey: number, mappingId: number, actorId: number | null, comments: string) {
    if (!comments?.trim()) throw new BadRequestException('Rejection reason is required');
    const mapping = await this.getMapping(companyKey,mappingId);
    if (mapping.status !== 'PENDING_APPROVAL') throw new ConflictException('Mapping is not awaiting approval');
    if (mapping.created_by && actorId && Number(mapping.created_by) === Number(actorId)) throw new BadRequestException('Maker cannot reject their own mapping');
    await this.accounts.query(`UPDATE payroll_accounting_mapping SET status='REJECTED',rejection_reason=? WHERE id=? AND company_key=?`, [comments,mappingId,companyKey]);
    await this.accounts.query(`INSERT INTO payroll_accounting_mapping_approval (mapping_id,action,actor_user_id,comments) VALUES (?,'REJECTED',?,?)`, [mappingId,actorId,comments]);
    return this.getMapping(companyKey,mappingId);
  }

  async getLedgers() {
    return this.accounts.query(`SELECT id, code, name, account_type, allow_posting, is_group, is_active FROM chart_of_accounts WHERE is_active=1 AND allow_posting=1 AND is_group=0 ORDER BY code`);
  }

  async getApprovalHistory(companyKey: number, mappingId: number) {
    await this.getMapping(companyKey,mappingId);
    return this.accounts.query(`SELECT * FROM payroll_accounting_mapping_approval WHERE mapping_id=? ORDER BY acted_at DESC`, [mappingId]);
  }
}
