import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class FixedAssetsHrmsService {
  private readonly logger = new Logger(FixedAssetsHrmsService.name);
  private readonly dbName: string;

  constructor(
    @InjectDataSource('hrms') private readonly hrms: DataSource,
    config: ConfigService,
  ) {
    // Database name comes from trusted server configuration, never from request input.
    this.dbName = config.get<string>('HRMS_DB_NAME') || 'alchem_hrms';
    if (!/^[A-Za-z0-9_]+$/.test(this.dbName)) {
      throw new Error('Invalid HRMS_DB_NAME configuration');
    }
  }

  private table(name: string) { return `\`${this.dbName}\`.\`${name}\``; }
  private async safeRows(label: string, sql: string, params: any[] = []) {
    try { return await this.hrms.query(sql, params); }
    catch (error: any) {
      this.logger.error(`HRMS asset query failed (${label}): ${error?.message ?? error}`);
      throw error;
    }
  }

  async getSummary(companyKey: number) {
    const [assigned, catalogue, requisitions, returns, dispositions] = await Promise.all([
      this.safeRows('assigned summary', `
        SELECT COUNT(*) total,
          SUM(CASE WHEN IFNULL(is_active,1)=1 AND IFNULL(is_delete,0)=0 AND released_on IS NULL THEN 1 ELSE 0 END) assigned_count,
          SUM(CASE WHEN released_on IS NOT NULL THEN 1 ELSE 0 END) released_count,
          SUM(CASE WHEN IFNULL(is_delete,0)=0 AND warranty_date IS NOT NULL AND warranty_date < CURDATE() THEN 1 ELSE 0 END) warranty_expired
        FROM ${this.table('assign_asset_master')} WHERE company_key = ?`, [companyKey]),
      this.safeRows('catalogue summary', `
        SELECT COUNT(*) category_count FROM ${this.table('asset_category')}
        WHERE company_key = ? AND IFNULL(is_active,1)=1 AND IFNULL(is_delete,0)=0`, [companyKey]),
      this.safeRows('requisition summary', `
        SELECT COUNT(*) requisition_count,
          SUM(CASE WHEN hr_received_date IS NULL THEN 1 ELSE 0 END) pending_requisitions
        FROM ${this.table('asset_requisition_master')}
        WHERE company_key = ? AND IFNULL(is_delete,0)=0`, [companyKey]),
      this.safeRows('return summary', `
        SELECT COUNT(*) return_count FROM ${this.table('asset_return_item')} ri
        INNER JOIN ${this.table('asset_return_request')} rr ON rr.request_id=ri.request_id
        WHERE rr.company_key = ? AND IFNULL(rr.is_delete,0)=0`, [companyKey]),
      this.safeRows('disposition summary', `
        SELECT COUNT(*) disposition_count FROM ${this.table('asset_disposition')}
        WHERE company_key = ?`, [companyKey]),
    ]);
    return {
      source: 'HRMS',
      company_key: companyKey,
      assigned: assigned?.[0] ?? {},
      catalogue: catalogue?.[0] ?? {},
      requisitions: requisitions?.[0] ?? {},
      returns: returns?.[0] ?? {},
      dispositions: dispositions?.[0] ?? {},
    };
  }

  async getAssignedAssets(companyKey: number, filters: {search?: string; status?: string} = {}) {
    let sql = `
      SELECT a.assign_asset_id, a.asset_id, a.asset_name, a.brand_model, a.category,
        a.asset_condition, a.company_key, a.date_of_creation, a.employee,
        a.purchase_date, a.serial_no, a.update_date, a.user_id, a.user_key,
        a.warranty_date, a.work_type, a.candidate_name, a.released_on,
        (a.is_active + 0) AS is_active, (a.is_delete + 0) AS is_delete
      FROM ${this.table('assign_asset_master')} a
      WHERE a.company_key = ? AND IFNULL(a.is_delete,0)=0`;
    const params: any[] = [companyKey];
    if (filters.search?.trim()) {
      const q = `%${filters.search.trim()}%`;
      sql += ` AND (a.asset_name LIKE ? OR a.brand_model LIKE ? OR a.category LIKE ?
        OR a.employee LIKE ? OR a.candidate_name LIKE ? OR a.serial_no LIKE ?)`;
      params.push(q,q,q,q,q,q);
    }
    if (filters.status === 'assigned') sql += ` AND a.released_on IS NULL AND IFNULL(a.is_active,1)=1`;
    if (filters.status === 'released') sql += ` AND a.released_on IS NOT NULL`;
    if (filters.status === 'inactive') sql += ` AND IFNULL(a.is_active,1)=0`;
    sql += ` ORDER BY a.update_date DESC, a.date_of_creation DESC, a.assign_asset_id DESC`;
    return this.safeRows('assigned assets', sql, params);
  }

  getCategories(companyKey: number) {
    return this.safeRows('categories', `
      SELECT id, category_name, company_key, (is_active + 0) AS is_active
      FROM ${this.table('asset_category')}
      WHERE company_key = ? AND IFNULL(is_delete,0)=0
      ORDER BY category_name`, [companyKey]);
  }

  getAssetNames(companyKey: number) {
    return this.safeRows('asset names', `
      SELECT n.id, n.asset_name, n.category_id, c.category_name, n.company_key, (n.is_active + 0) AS is_active
      FROM ${this.table('asset_name')} n
      LEFT JOIN ${this.table('asset_category')} c ON c.id=n.category_id
      WHERE n.company_key = ? AND IFNULL(n.is_delete,0)=0
      ORDER BY c.category_name, n.asset_name`, [companyKey]);
  }

  getRequisitions(companyKey: number, search?: string) {
    let sql = `
      SELECT asset_requisition_id, additional_remark, company_key, company_name,
        computer_system, date_of_creation, department, designation, employee_name,
        hod_date, hod_name, hr_received_by, hr_received_date, joining_date,
        official_email_required, preferred_email, sim_required, user_id,
        visiting_card_required, visiting_contact, visiting_department,
        visiting_designation, visiting_email, visiting_name, department_key
      FROM ${this.table('asset_requisition_master')}
      WHERE company_key = ? AND IFNULL(is_delete,0)=0`;
    const params: any[] = [companyKey];
    if (search?.trim()) {
      const q = `%${search.trim()}%`;
      sql += ` AND (employee_name LIKE ? OR department LIKE ? OR designation LIKE ? OR computer_system LIKE ?)`;
      params.push(q,q,q,q);
    }
    sql += ` ORDER BY date_of_creation DESC, asset_requisition_id DESC`;
    return this.safeRows('requisitions', sql, params);
  }

  getReturns(companyKey: number) {
    return this.safeRows('returns', `
      SELECT rr.request_id, rr.date_of_creation, rr.received_date, rr.approval_status,
        rr.approver_remarks, rr.approver_user_id, rr.actioned_at, rr.employee_user_key,
        ri.item_id, ri.asset_id, ri.assign_asset_id, ri.condition,
        ri.return_condition, ri.return_reason, ri.return_remarks, ri.damage_amount
      FROM ${this.table('asset_return_request')} rr
      LEFT JOIN ${this.table('asset_return_item')} ri ON ri.request_id=rr.request_id
      WHERE rr.company_key = ? AND IFNULL(rr.is_delete,0)=0
      ORDER BY rr.date_of_creation DESC, rr.request_id DESC`, [companyKey]);
  }

  getDispositions(companyKey: number) {
    return this.safeRows('dispositions', `
      SELECT d.disposition_id, d.asset_id, d.assign_asset_id, d.company_key,
        d.decided_by, d.decided_on, d.decision, d.expected_back_date,
        d.remarks, d.repair_cost, d.ticket_no, d.vendor,
        a.asset_name, a.brand_model, a.serial_no, a.employee, a.category
      FROM ${this.table('asset_disposition')} d
      LEFT JOIN ${this.table('assign_asset_master')} a
        ON a.assign_asset_id=d.assign_asset_id AND a.company_key=d.company_key
      WHERE d.company_key = ?
      ORDER BY d.decided_on DESC, d.disposition_id DESC`, [companyKey]);
  }
}
