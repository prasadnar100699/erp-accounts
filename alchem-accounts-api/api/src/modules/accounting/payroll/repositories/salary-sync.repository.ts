// salary-sync.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PayrollTransaction } from '../../entities/payroll-transactions.entity';

const SALARY_COLUMNS = `
  s.salary_id, s.employee_id, s.employee_code, s.employee_name,
  s.company_key, s.salary_month, s.salary_year,

  -- attendance
  s.present_days, s.week_off_days, s.holiday_days, s.paid_leave_days,
  s.absent_days, s.payable_days,

  -- earnings (full + payable)
  s.base_salary, s.transport_allowance, s.family_allowance, s.housing_allowance,
  s.payable_base_salary, s.payable_transport_allowance,
  s.payable_family_allowance, s.payable_housing_allowance,
  s.overtime_amount, s.leave_compensation,
  s.gross_salary,

  -- deductions
  s.pension, s.employee_social_security, s.employer_social_security,
  s.taxable_salary, s.ipr_tax, s.loan_recovery, s.monthly_recovery_amount,
  s.scholarship_recovery, s.total_deductions,

  -- final payable
  s.net_salary, s.rounded_salary,

  -- payment (cash_payment kept for HRMS amount resolution only)
  s.payment_mode, s.bank_transfer, s.cash_payment,
  s.bcb_amount, s.bancob_amount, s.ibb_amount,

  s.status, s.date_of_creation, s.update_date
`;

@Injectable()
export class SalarySyncRepository {
  private readonly logger = new Logger(SalarySyncRepository.name);
  private readonly hrmsDb = process.env.HRMS_DB_NAME || 'alchem_hrms';
  private readonly userDb = process.env.USER_DB_NAME || 'alchem_user_service';

  constructor(
    @InjectDataSource('hrms') private readonly hrmsDs: DataSource,
    @InjectDataSource() private readonly accountsDs: DataSource,
  ) {}

  async getPendingQueue(companyKey?: number): Promise<any[]> {
    let sql = `
      SELECT ${SALARY_COLUMNS}
      FROM \`${this.hrmsDb}\`.salary s
      WHERE IFNULL(s.is_delete, 0) = 0
        AND IFNULL(s.is_active, 1) = 1
        AND s.status IN ('APPROVED', 'GENERATED')
        AND IFNULL(s.gross_salary, 0) > 0
        AND COALESCE(s.rounded_salary, s.net_salary, 0) > 0
    `;
    const params: any[] = [];

    if (companyKey) {
      sql += ` AND s.company_key = ?`;
      params.push(companyKey);
    }

    sql += ` ORDER BY s.salary_year DESC, s.salary_month DESC, s.salary_id DESC`;

    const rows = await this.hrmsDs.query(sql, params);

    const pendingRows: any[] = [];
    for (const row of rows) {
      const state = await this.getSyncState(row.salary_id);
      if (!state.accounting_posted) {
        pendingRows.push({ ...row, ...state });
      }
    }
    return pendingRows;
  }

  async getPendingCount(companyKey?: number): Promise<number> {
    const salaryRows = await this.getPendingQueue(companyKey);
    return salaryRows.length;
  }

  async getById(salaryId: number, companyKey?: number): Promise<any | null> {
    let sql = `SELECT ${SALARY_COLUMNS} FROM \`${this.hrmsDb}\`.salary s WHERE s.salary_id = ?`;
    const params: any[] = [salaryId];
    if (companyKey) {
      sql += ` AND s.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` LIMIT 1`;

    const rows = await this.hrmsDs.query(sql, params);
    if (!rows?.[0]) return null;
    return { ...rows[0], ...(await this.getSyncState(salaryId)) };
  }

  async getEmployeeBank(userKey: number): Promise<any | null> {
    const rows = await this.hrmsDs.query(
      `SELECT ebd.account_number, ebd.ifsc_number, ebd.branch_name
       FROM \`${this.userDb}\`.employee_bank_details ebd
       WHERE ebd.user_key = ? LIMIT 1`,
      [userKey],
    );
    return rows?.[0] ?? null;
  }

  private payrollTx() {
    return this.accountsDs.getRepository(PayrollTransaction);
  }

  private async getSyncState(salaryId: number): Promise<Record<string, any>> {
    const tx = await this.payrollTx().findOne({ where: { salary_id: salaryId } });

    if (!tx) {
      return {
        accounting_posted: false,
        journal_entry_id: null,
        payment_status: null,
        payment_journal_entry_id: null,
        payroll_status: 'PENDING',
        bank_paid: false,
        bank_payment_status: null,
        cash_paid: false,
        cash_payment_status: null,
      };
    }

    const bankPaid = !!tx.bank_journal_entry_id;
    const cashPaid = !!(tx as any).cash_journal_entry_id;
    const hasCash = Number(tx.cash_amount || 0) > 0;
    const hasBank = Number(tx.bank_amount || 0) > 0;

    // Fully paid when every required leg is done
    const fullyPaid =
      tx.status === 'PAID' ||
      (bankPaid && (!hasCash || cashPaid)) ||
      (cashPaid && (!hasBank || bankPaid));

    return {
      accounting_posted: !!tx.accrual_journal_entry_id,
      journal_entry_id: tx.accrual_journal_entry_id
        ? Number(tx.accrual_journal_entry_id)
        : null,

      payment_status: fullyPaid ? 'PAID' : bankPaid || cashPaid ? 'PARTIAL' : null,
      bank_payment_status: bankPaid ? 'PAID' : null,
      cash_payment_status: cashPaid ? 'PAID' : null,

      payment_journal_entry_id: bankPaid
        ? Number(tx.bank_journal_entry_id)
        : cashPaid
          ? Number((tx as any).cash_journal_entry_id)
          : null,

      payroll_status: tx.status,
      bank_paid: bankPaid,
      cash_paid: cashPaid,

      bank_voucher_no: tx.bank_voucher_no ?? null,
      bank_paid_at: tx.bank_paid_at ?? null,
      bank_journal_entry_id: tx.bank_journal_entry_id
        ? Number(tx.bank_journal_entry_id)
        : null,
      bank_paid_by: tx.bank_paid_by ?? null,

      cash_voucher_no: (tx as any).cash_voucher_no ?? null,
      cash_paid_at: (tx as any).cash_paid_at ?? null,
      cash_journal_entry_id: (tx as any).cash_journal_entry_id
        ? Number((tx as any).cash_journal_entry_id)
        : null,
      cash_paid_by: (tx as any).cash_paid_by ?? null,
    };
  }

  async markAccrualPosted(
    salaryRow: any,
    journalEntryId: number,
    voucherNo?: string,
    accruedBy?: string,
  ): Promise<void> {
    const repo = this.payrollTx();
    const existing = await repo.findOne({
      where: { salary_id: salaryRow.salary_id },
    });

    const data: Partial<PayrollTransaction> = {
      salary_id: Number(salaryRow.salary_id),
      employee_id: Number(salaryRow.employee_id),
      employee_code: String(salaryRow.employee_code),
      employee_name: String(salaryRow.employee_name),
      company_key: Number(salaryRow.company_key || 1),
      salary_month: Number(salaryRow.salary_month),
      salary_year: Number(salaryRow.salary_year),
      gross_amount: Number(salaryRow.gross_salary || 0),
      net_amount: Number(salaryRow.rounded_salary ?? salaryRow.net_salary ?? 0),
      bank_amount: this.resolveBankAmountFromRow(salaryRow),
      // keep cash_amount from HRMS for historical/audit only (no cash pay flow)
      cash_amount: Number(salaryRow.cash_payment || 0),
      employer_ss_amount: Number(salaryRow.employer_social_security || 0),
      employee_ss_amount: Number(salaryRow.employee_social_security || 0),
      tax_amount: Number(salaryRow.ipr_tax || 0),
      pension_amount: Number(salaryRow.pension || 0),
      loan_recovery_amount: Number(salaryRow.loan_recovery || 0),
      payment_mode: salaryRow.payment_mode ?? null,
      status: 'ACCRUED',
      accrual_journal_entry_id: journalEntryId,
      accrual_voucher_no: voucherNo ?? null,
      accrued_at: new Date(),
      accrued_by: accruedBy ?? null,
      currency: 'BIF',
    };

    if (existing) {
      await repo.update({ id: existing.id }, data);
    } else {
      await repo.save(repo.create(data));
    }

    await this.hrmsDs.query(
      `UPDATE \`${this.hrmsDb}\`.salary
      SET accounting_posted = 1,
          accounting_posted_at = NOW(),
          journal_entry_id = ?,
          update_date = CURDATE()
      WHERE salary_id = ?`,
      [journalEntryId, salaryRow.salary_id],
    );
  }

  async markBankPaymentPosted(
    salaryId: number,
    journalEntryId: number,
    opts: { voucherNo?: string; paidBy?: string } = {},
  ): Promise<void> {
    const id = Number(salaryId);
    const repo = this.payrollTx();
    const tx = await repo.findOne({ where: { salary_id: id } });

    if (!tx) {
      await this.hrmsDs.query(
        `UPDATE \`${this.hrmsDb}\`.salary
        SET payment_journal_entry_id = ?,
            payment_status = 'PAID',
            update_date = CURDATE()
        WHERE salary_id = ?`,
        [journalEntryId, id],
      );
      throw new Error(
        `payroll_transactions missing for salary_id=${id} — HRMS payment_status set, but accounts row missing`,
      );
    }

    // If employee still has an unpaid cash leg → PARTIAL; otherwise fully PAID
    const cashAlreadyPaid = !!(tx as any).cash_journal_entry_id;
    const hasCash = Number(tx.cash_amount || 0) > 0;
    const status = !hasCash || cashAlreadyPaid ? 'PAID' : 'PARTIAL';
    const hrmsPaymentStatus = status;

    await repo.update(
      { id: tx.id },
      {
        bank_journal_entry_id: journalEntryId,
        bank_voucher_no: opts.voucherNo ?? null,
        bank_paid_at: new Date(),
        bank_paid_by: opts.paidBy ?? null,
        status,
      },
    );

    const updateResult = await this.hrmsDs.query(
      `UPDATE \`${this.hrmsDb}\`.salary
      SET payment_journal_entry_id = ?,
          payment_status = ?,
          update_date = CURDATE()
      WHERE salary_id = ?`,
      [journalEntryId, hrmsPaymentStatus, id],
    );

    const affected =
      Array.isArray(updateResult) && updateResult[1] != null
        ? Number(updateResult[1])
        : (updateResult as any)?.affectedRows;
    if (affected === 0) {
      this.logger.warn(
        `markBankPaymentPosted: HRMS salary row not found for salary_id=${id}`,
      );
    }
  }

  /** Periods that still have unposted salaries */
  async getPendingPeriods(companyKey?: number): Promise<any[]> {
    let sql = `
      SELECT
        s.salary_year, s.salary_month, COUNT(*) AS total_count
      FROM \`${this.hrmsDb}\`.salary s
      WHERE IFNULL(s.is_delete, 0) = 0
        AND IFNULL(s.is_active, 1) = 1
        AND s.status IN ('APPROVED', 'GENERATED')
        AND IFNULL(s.gross_salary, 0) > 0
        AND COALESCE(s.rounded_salary, s.net_salary, 0) > 0
    `;
    const params: any[] = [];
    if (companyKey) {
      sql += ` AND s.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` GROUP BY s.salary_year, s.salary_month ORDER BY s.salary_year DESC, s.salary_month DESC`;

    const rows = await this.hrmsDs.query(sql, params);

    const periods: any[] = [];
    for (const row of rows) {
      const salaries = await this.getPendingByPeriod(
        row.salary_month,
        row.salary_year,
        false,
        companyKey,
      );
      if (salaries.length === 0) continue;

      const payable = (r: any) => Number(r.rounded_salary || r.net_salary || 0);

      periods.push({
        salary_year: row.salary_year,
        salary_month: row.salary_month,
        pending_count: salaries.length,
        total_gross: salaries.reduce((s, r) => s + Number(r.gross_salary || 0), 0),
        total_net: salaries.reduce((s, r) => s + payable(r), 0),
        total_employer_ss: salaries.reduce(
          (s, r) => s + Number(r.employer_social_security || 0),
          0,
        ),
        total_employee_ss: salaries.reduce(
          (s, r) => s + Number(r.employee_social_security || 0),
          0,
        ),
        total_tax: salaries.reduce((s, r) => s + Number(r.ipr_tax || 0), 0),
        total_loan: salaries.reduce((s, r) => s + Number(r.loan_recovery || 0), 0),
        total_pension: salaries.reduce((s, r) => s + Number(r.pension || 0), 0),
      });
    }
    return periods;
  }

  async getPendingByPeriod(
    month: number,
    year: number,
    onlineOnly = false,
    companyKey?: number,
    search?: string,
    mode?: string,
    status?: string, // 'PENDING' | 'ACCRUED' | 'PAID' | 'ALL'
  ): Promise<any[]> {
    let sql = `
      SELECT ${SALARY_COLUMNS}
      FROM \`${this.hrmsDb}\`.salary s
      WHERE IFNULL(s.is_delete, 0) = 0
        AND IFNULL(s.is_active, 1) = 1
        AND s.status IN ('APPROVED', 'GENERATED')
        AND IFNULL(s.gross_salary, 0) > 0
        AND COALESCE(s.rounded_salary, s.net_salary, 0) > 0
        AND s.salary_month = ?
        AND s.salary_year = ?
    `;
    const params: any[] = [month, year];

    if (companyKey) {
      sql += ` AND s.company_key = ?`;
      params.push(companyKey);
    }
    if (onlineOnly) {
      sql += ` AND UPPER(IFNULL(s.payment_mode, '')) = 'ONLINE'`;
    }
    if (search) {
      sql += ` AND (s.employee_name LIKE ? OR s.employee_code LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }
    // Bank-only UI: only ONLINE / BANK mode filter (CASH / SPLIT dropped)
    if (mode) {
      const m = mode.toUpperCase();
      if (m === 'ONLINE' || m === 'BANK') {
        sql += ` AND (
          (IFNULL(s.cash_payment, 0) <= 0 AND UPPER(IFNULL(s.payment_mode, '')) <> 'CASH')
          OR IFNULL(s.bank_transfer, 0) > 0
        )`;
      }
    }

    sql += ` ORDER BY s.employee_name ASC`;

    const rows = await this.hrmsDs.query(sql, params);

    const withState: any[] = [];
    for (const row of rows) {
      const state = await this.getSyncState(row.salary_id);
      withState.push({ ...row, ...state });
    }

    const st = (status || 'PENDING').toUpperCase();
    if (st === 'PENDING') return withState.filter((r) => !r.accounting_posted);
    if (st === 'ACCRUED') {
      return withState.filter(
        (r) => r.accounting_posted && r.payment_status !== 'PAID',
      );
    }
    if (st === 'PAID') return withState.filter((r) => r.payment_status === 'PAID');
    return withState; // 'ALL'
  }

  /**
   * Bank / Online salary entries across ALL periods.
   * A row counts as bank when:
   *   - bank_transfer > 0, OR
   *   - payment_mode is ONLINE/BANK (or empty) and there is no cash-only leg
   */
  async getBankEntries(
    search?: string,
    status?: string,
    companyKey?: number,
  ): Promise<any[]> {
    let sql = `
      SELECT ${SALARY_COLUMNS}
      FROM \`${this.hrmsDb}\`.salary s
      WHERE IFNULL(s.is_delete, 0) = 0
        AND IFNULL(s.is_active, 1) = 1
        AND s.status IN ('APPROVED', 'GENERATED')
        AND IFNULL(s.gross_salary, 0) > 0
        AND COALESCE(s.rounded_salary, s.net_salary, 0) > 0
        AND (
          IFNULL(s.bank_transfer, 0) > 0
          OR (
            UPPER(IFNULL(s.payment_mode, '')) IN ('ONLINE', 'BANK', '')
            AND IFNULL(s.cash_payment, 0) <= 0
          )
        )
    `;
    const params: any[] = [];

    if (companyKey) {
      sql += ` AND s.company_key = ?`;
      params.push(companyKey);
    }
    if (search) {
      sql += ` AND (s.employee_name LIKE ? OR s.employee_code LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }

    sql += ` ORDER BY s.salary_year DESC, s.salary_month DESC, s.employee_name ASC`;

    const rows = await this.hrmsDs.query(sql, params);
    const withState: any[] = [];

    for (const row of rows) {
      const state = await this.getSyncState(row.salary_id);

      const bank = await this.getEmployeeBank(Number(row.employee_id));

      const coaRows = await this.accountsDs.query(
        `SELECT coa_account_id
         FROM employee_coa_mapping
         WHERE employee_key = ?
         LIMIT 1`,
        [Number(row.employee_id)],
      );
      const employeeCoaId = coaRows?.[0]?.coa_account_id
        ? Number(coaRows[0].coa_account_id)
        : null;

      const bankAmount = this.resolveBankAmountFromRow(row);

      withState.push({
        ...row,
        ...state,
        bank_amount: bankAmount,
        account_number: bank?.account_number ?? null,
        ifsc_number: bank?.ifsc_number ?? null,
        branch_name: bank?.branch_name ?? null,
        employee_coa_id: employeeCoaId,
      });
    }

    const st = (status || 'ALL').toUpperCase();

    if (st === 'PENDING') {
      return withState.filter((r) => !r.accounting_posted);
    }
    if (st === 'ACCRUED') {
      return withState.filter((r) => r.accounting_posted && !r.bank_paid);
    }
    if (st === 'PAID') {
      return withState.filter((r) => !!r.bank_paid);
    }
    return withState; // ALL
  }

  /**
   * Period-level bank summaries + grand totals.
   *
   * Also reports payment progress per leg so the UI can disable payment
   * buttons once a leg is fully paid:
   *   - cash_paid_amount / bank_paid_amount : amounts already posted
   *   - cash_ready                          : booked rows with cash still unpaid
   */
  async getBankPeriodsSummary(companyKey?: number): Promise<{
    periods: Array<Record<string, number>>;
    totals: Record<string, number>;
  }> {
    const rows = await this.getBankEntries(undefined, 'ALL', companyKey);

    const emptyAmounts = () => ({
      base_salary: 0,
      transport_allowance: 0,
      family_allowance: 0,
      housing_allowance: 0,
      payable_base_salary: 0,
      payable_transport_allowance: 0,
      payable_family_allowance: 0,
      payable_housing_allowance: 0,
      overtime_amount: 0,
      gross_salary: 0,
      pension: 0,
      employee_social_security: 0,
      employer_social_security: 0,
      taxable_salary: 0,
      ipr_tax: 0,
      monthly_recovery_amount: 0,
      net_salary: 0,
      rounded_salary: 0,
      cash_payment: 0,
      bank_transfer: 0,
      bank_amount: 0,
      cash_paid_amount: 0,
      bank_paid_amount: 0,
      cash_ready: 0,
      entries: 0,
      pending: 0,
      ready: 0,
      paid: 0,
      period_count: 0,
    });

    const map = new Map<string, any>();
    const totals: ReturnType<typeof emptyAmounts> & { period_count: number } = {
      ...emptyAmounts(),
      period_count: 0,
    };

    const add = (target: any, r: any) => {
      const n = (v: any) => Number(v || 0);
      target.base_salary += n(r.base_salary);
      target.transport_allowance += n(r.transport_allowance);
      target.family_allowance += n(r.family_allowance);
      target.housing_allowance += n(r.housing_allowance);
      target.payable_base_salary += n(r.payable_base_salary);
      target.payable_transport_allowance += n(r.payable_transport_allowance);
      target.payable_family_allowance += n(r.payable_family_allowance);
      target.payable_housing_allowance += n(r.payable_housing_allowance);
      target.overtime_amount += n(r.overtime_amount);
      target.gross_salary += n(r.gross_salary);
      target.pension += n(r.pension);
      target.employee_social_security += n(r.employee_social_security);
      target.employer_social_security += n(r.employer_social_security);
      target.taxable_salary += n(r.taxable_salary);
      target.ipr_tax += n(r.ipr_tax);
      target.monthly_recovery_amount += n(r.monthly_recovery_amount);
      target.net_salary += n(r.net_salary);
      target.rounded_salary += n(r.rounded_salary ?? r.net_salary);
      target.cash_payment += n(r.cash_payment);
      const bankTransfer = n(r.bank_transfer);
      const bankAmt = n(r.bank_amount ?? this.resolveBankAmountFromRow(r));
      target.bank_transfer += bankTransfer > 0 ? bankTransfer : bankAmt;
      target.bank_amount += bankAmt;
      target.entries += 1;

      // ── Per-leg payment progress ──
      if (r.cash_paid) target.cash_paid_amount += n(r.cash_payment);
      if (r.bank_paid) target.bank_paid_amount += bankAmt;
      if (
        r.accounting_posted &&
        !r.cash_paid &&
        r.payment_status !== 'PAID' &&
        n(r.cash_payment) > 0
      ) {
        target.cash_ready += 1;
      }

      if (r.bank_paid || r.payment_status === 'PAID') target.paid += 1;
      else if (r.accounting_posted) target.ready += 1;
      else target.pending += 1;
    };

    for (const r of rows) {
      const y = Number(r.salary_year);
      const m = Number(r.salary_month);
      const key = `${y}-${m}`;
      let p = map.get(key);
      if (!p) {
        p = {
          salary_year: y,
          salary_month: m,
          ...emptyAmounts(),
        };
        map.set(key, p);
      }
      add(p, r);
      add(totals, r);
    }

    const periods = Array.from(map.values()).sort(
      (a, b) => b.salary_year - a.salary_year || b.salary_month - a.salary_month,
    );
    totals.period_count = periods.length;

    return { periods, totals };
  }

  /**
   * Resolve bank leg amount from an HRMS salary row.
   * Prefer explicit bank_transfer; else full payable when ONLINE/BANK/empty and not cash-only.
   */
  private resolveBankAmountFromRow(row: any): number {
    const bank = Number(row.bank_transfer || 0);
    if (bank > 0) return bank;

    const cash = Number(row.cash_payment || 0);
    if (cash > 0) return 0;

    const mode = String(row.payment_mode || '').toUpperCase();
    const payable = Number(row.rounded_salary ?? row.net_salary ?? 0);

    if (
      payable > 0 &&
      (mode === 'ONLINE' || mode === 'BANK' || mode === '')
    ) {
      return payable;
    }

    return 0;
  }

  /** Cash leg amount from HRMS (explicit cash_payment only). */
  resolveCashAmountFromRow(row: any): number {
    return Math.max(0, Number(row.cash_payment || 0));
  }

  async markCashPaymentPosted(
    salaryId: number,
    journalEntryId: number,
    opts: { voucherNo?: string; paidBy?: string } = {},
  ): Promise<void> {
    const id = Number(salaryId);
    const repo = this.payrollTx();
    const tx = await repo.findOne({ where: { salary_id: id } });

    if (!tx) {
      throw new Error(
        `payroll_transactions missing for salary_id=${id} — accrue first`,
      );
    }

    // If bank already paid → fully PAID; else PARTIAL until bank is done
    const bankAlreadyPaid = !!tx.bank_journal_entry_id;
    const status = bankAlreadyPaid ? 'PAID' : 'PARTIAL';
    const hrmsPaymentStatus = bankAlreadyPaid ? 'PAID' : 'PARTIAL';

    await repo.update(
      { id: tx.id },
      {
        cash_journal_entry_id: journalEntryId,
        cash_voucher_no: opts.voucherNo ?? null,
        cash_paid_at: new Date(),
        cash_paid_by: opts.paidBy ?? null,
        status,
      } as any,
    );

    await this.hrmsDs.query(
      `UPDATE \`${this.hrmsDb}\`.salary
      SET payment_status = ?,
          update_date = CURDATE()
      WHERE salary_id = ?`,
      [hrmsPaymentStatus, id],
    );
  }
}