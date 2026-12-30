import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CashierService } from '../../cashier/services/cashier.service';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';
import { CashBookRow, DailyCashReportRepository } from '../repositories/daily-cash-report.repository';
import { SOURCE_LABEL, type CashSourceType } from '../../cashier/dto/cash-voucher.dto';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: process.env.APP_TIMEZONE || process.env.CASHIER_TIMEZONE || 'Africa/Bujumbura',
  year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
type Mode = 'CASH' | 'WALLET' | 'BANK';
const modeOf = (r: CashBookRow): Mode => {
  const code = String(r.pm_code ?? '').trim().toUpperCase();
  const name = String(r.pm_name ?? '').trim().toUpperCase();
  const category = String(r.pm_category ?? '').trim().toUpperCase();
  const t = `${code} ${name} ${category}`.toLowerCase();

  if (/wallet|mplus|m-plus|ibb/.test(t)) return 'WALLET';
  if (!code && !name && !category) return 'CASH';
  if (category === 'CASH' || code === 'CASH' || /\bcash\b/.test(t)) return 'CASH';
  return 'BANK';
};

interface DeptAgg { departmentId: number; department: string; cashInHand: number; mplus: number; creditNote: number; creditSaleAmount?: number }
const DEPARTMENT_DISPLAY_ORDER = [
  'Human Pharmaceuticals',
  'Biomedical',
  'Unassigned / On Account',
  'Veterinary & Agro Chemicals',
];
const departmentSort = (a: { department: string }, b: { department: string }) => {
  const ai = DEPARTMENT_DISPLAY_ORDER.indexOf(a.department);
  const bi = DEPARTMENT_DISPLAY_ORDER.indexOf(b.department);
  if (ai >= 0 || bi >= 0) return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  return a.department.localeCompare(b.department);
};
@Injectable()
export class DailyCashReportService {
  constructor(
    private readonly repo: DailyCashReportRepository,
    private readonly cashierService: CashierService,
    @InjectDataSource() private readonly accountsDs: DataSource,
  ) {}

  private canViewAll(user: any): boolean {
    const roles: string[] = Array.isArray(user?.roles) ? user.roles : [];
    return roles.some((role) => /ADMIN|ACCOUNT|FINANCE|SUPER/i.test(String(role)));
  }

  private async assertReportAccess(report: any, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    if (!this.canViewAll(user) && Number(report.cashier_key) !== actor.id) {
      throw new ForbiddenException('You can only view your own Daily Cash Reports.');
    }
    return actor;
  }

  async listHandoverReports(q: DailyCashReportQueryDto, user: any) {
    const actor = await this.cashierService.resolveActor(user);
    if (!q.companyKey) throw new ForbiddenException('Company is required to view Daily Cash Reports.');
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where: string[] = ['r.company_key = ?'];
    const params: any[] = [q.companyKey];
    if (q.fromDate) { where.push('r.report_date >= ?'); params.push(q.fromDate); }
    if (q.toDate) { where.push('r.report_date <= ?'); params.push(q.toDate); }
    if (q.status) { where.push('r.status = ?'); params.push(q.status); }
    if (this.canViewAll(user)) {
      if (q.cashierKey) { where.push('r.cashier_key = ?'); params.push(q.cashierKey); }
    } else {
      where.push('r.cashier_key = ?'); params.push(actor.id);
    }
    const whereSql = where.join(' AND ');
    const countRows = await this.accountsDs.query(
      `SELECT COUNT(*) AS total FROM daily_cash_reports r WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRows?.[0]?.total ?? 0);
    const rows = await this.accountsDs.query(
      `SELECT r.id, r.report_no AS reportNo, r.handover_id AS handoverId,
              r.company_key AS companyKey, r.report_date AS reportDate,
              r.cashier_key AS cashierKey, r.cashier_name AS cashierName,
              r.handed_over_to_name AS handedOverToName,
              r.opening_cash AS openingCash, r.cash_received AS cashReceived,
              r.cash_paid AS cashPaid, r.actual_cash AS actualCash,
              r.handover_amount AS handoverAmount, r.cash_difference AS cashDifference,
              r.currency_code AS currencyCode, r.status, r.generated_at AS generatedAt,
              h.handover_no AS handoverNo
       FROM daily_cash_reports r
       JOIN cash_handovers h ON h.id = r.handover_id
       WHERE ${whereSql}
       ORDER BY r.report_date DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );
    return { success: true, data: rows, total, page, limit };
  }

  async getHandoverReport(id: number, user: any) {
    const rows = await this.accountsDs.query(
      `SELECT r.*, h.handover_no, h.handover_date, h.qty_100, h.qty_500,
              h.qty_1000, h.qty_2000, h.qty_5000, h.qty_10000,
              h.remarks AS handover_remarks, h.status AS handover_status,
              h.cancel_reason, h.cancelled_at
       FROM daily_cash_reports r
       JOIN cash_handovers h ON h.id = r.handover_id
       WHERE r.id = ? LIMIT 1`,
      [id],
    );
    const report = rows?.[0];
    if (!report) throw new NotFoundException('Daily Cash Report not found.');
    await this.assertReportAccess(report, user);
    const lines = await this.accountsDs.query(
      `SELECT id, cash_transaction_id AS cashTransactionId,
              transaction_direction AS direction, source_type AS sourceType,
              source_id AS sourceId, source_ref AS sourceRef,
              transaction_date AS transactionDate, amount, currency_code AS currencyCode,
              narration, receiver_name AS receiverName,
              payment_mode_name AS paymentModeName
       FROM daily_cash_report_lines WHERE report_id = ?
       ORDER BY transaction_date, id`,
      [id],
    );
    return { success: true, data: { ...report, lines } };
  }

  async getReport(q: DailyCashReportQueryDto) {
    if (!q.companyKey) throw new ForbiddenException('Company is required to view Daily Cash Reports.');
    // Use the requested report range (falling back to the current business day).
    // Cashier cash_transactions remain the source for ordinary cashier flows.
    // Employee claims/advances are replaced below with their dedicated, posted
    // employee_expense_payments + journal records to avoid stale/duplicate rows.
    const from = q.fromDate || today();
    const to = q.toDate || from;
    if (from > to) {
      throw new ForbiddenException('From Date cannot be later than To Date.');
    }
    const warnings: string[] = [];
    const [ins, outs, opening] = await Promise.all([
      this.repo.cashBook('IN', from, to, q.companyKey),
      this.repo.cashBook('OUT', from, to, q.companyKey),
      this.repo.openingCash(from, q.companyKey),
    ]);

    const eligible = (rows: CashBookRow[]) => rows.filter((r) => {
      const mode = modeOf(r);
      return mode === 'CASH' || mode === 'WALLET';
    });
    const received = eligible(ins);

    // Do not use the generic cash_transactions employee rows for the current
    // report: the dedicated payment table and its posted journal are authoritative.
    // This replacement also prevents counting the same employee payment twice.
    const cashBookPaid = eligible(outs).filter(
      (r) => r.source_type !== 'EMPLOYEE_CLAIM' && r.source_type !== 'EMPLOYEE_ADVANCE',
    );
    let allEmployeePaymentRows: CashBookRow[] = [];
    try {
      allEmployeePaymentRows = await this.repo.employeeExpensePayments(from, to, q.companyKey);
    } catch {
      warnings.push(
        'Employee expense payments could not be loaded from posted Accounts payment records. ' +
        'Check employee_expense_payments and posted journal mappings; employee_expense_accounting is optional metadata.',
      );
    }
    // Cashier's "Mark as Paid" flow writes a cash_transactions row directly
    // (without creating a duplicate GL payment voucher). Include those employee
    // rows as a fallback when no dedicated posted employee payment row exists.
    // The source key prevents counting the same claim/advance twice.
    const employeeCashBookRows = outs.filter(
      (r) => r.source_type === 'EMPLOYEE_CLAIM' || r.source_type === 'EMPLOYEE_ADVANCE',
    );
    const dedicatedEmployeeKeys = new Set(
      allEmployeePaymentRows.map((r) => `${r.source_type}:${Number(r.source_id)}`),
    );
    for (const row of employeeCashBookRows) {
      const key = `${row.source_type}:${Number(row.source_id)}`;
      if (!dedicatedEmployeeKeys.has(key)) {
        allEmployeePaymentRows.push(row);
        dedicatedEmployeeKeys.add(key);
      }
    }

    const employeePaymentRows = eligible(allEmployeePaymentRows);
    const unbalancedEmployeeJournals = allEmployeePaymentRows.filter((r) => r.journal_balanced === false);
    if (unbalancedEmployeeJournals.length) {
      warnings.push(
        `${unbalancedEmployeeJournals.length} employee expense payment journal(s) are unbalanced. ` +
        'Their matching cash/bank credit is included, but the journal requires Accounts review.',
      );
    }
    const saleRows = received.filter((r) => r.source_type === 'CASH_SALES_INVOICE');
    const arRows = received.filter((r) => r.source_type === 'AR_RECEIPT');

    const newModeTotals = () => ({ cash: 0, ibbMPlus: 0, total: 0, count: 0 });
    const addMode = (target: ReturnType<typeof newModeTotals>, row: CashBookRow) => {
      const amount = Number(row.amount ?? 0);
      const mode = modeOf(row);
      if (mode === 'CASH') target.cash += amount;
      else if (mode === 'WALLET') target.ibbMPlus += amount;
      else return;
      target.total += amount;
      target.count += 1;
    };
    const finishMode = (target: ReturnType<typeof newModeTotals>) => ({
      cash: r2(target.cash), ibbMPlus: r2(target.ibbMPlus),
      total: r2(target.total), count: target.count,
    });

    // Cash Sales receipts are a compact payment-mode summary, never transaction rows.
    const cashSalesReceiptTotals = newModeTotals();
    saleRows.forEach((r) => addMode(cashSalesReceiptTotals, r));

    // Department-wise Cash Client totals are sourced from Cashier transactions.
    const invDept = await this.repo.invoiceDepartments(saleRows.map((r) => Number(r.source_id)));
    const cashSales = new Map<number, DeptAgg>();
    const creditSales = new Map<number, DeptAgg>();
    const bucket = (m: Map<number, DeptAgg>, id: number): DeptAgg => {
      let b = m.get(id);
      if (!b) {
        b = { departmentId: id, department: '', cashInHand: 0, mplus: 0, creditNote: 0, creditSaleAmount: 0 };
        m.set(id, b);
      }
      return b;
    };
    for (const r of saleRows) {
      const dept = bucket(cashSales, invDept.get(Number(r.source_id)) ?? 0);
      if (modeOf(r) === 'CASH') dept.cashInHand += Number(r.amount);
      if (modeOf(r) === 'WALLET') dept.mplus += Number(r.amount);
    }

    // Credit-client collections are also sourced from Cashier cash_transactions.
    // Allocate each actual AR receipt across its invoice departments; any unallocated
    // balance remains under Unassigned / On Account.
    let creditAllocations: Awaited<ReturnType<DailyCashReportRepository['receiptAllocations']>> = [];
    let creditInvoiceDepartments = new Map<string, number | null>();
    try {
      creditAllocations = await this.repo.receiptAllocations(arRows.map((r) => Number(r.source_id)));
      const invoiceNos = Array.from(
        new Set<string>(creditAllocations.map((a) => String(a.invoice_no))),
      );
      creditInvoiceDepartments = await this.repo.departmentsByInvoiceNo(invoiceNos);
    } catch {
      warnings.push('Credit receipt allocations could not be loaded. Unallocated credit-client receipts will be grouped under Unassigned / On Account.');
    }
    const allocationsByReceipt = new Map<number, typeof creditAllocations>();
    for (const allocation of creditAllocations) {
      const key = Number(allocation.receipt_id);
      allocationsByReceipt.set(key, [...(allocationsByReceipt.get(key) ?? []), allocation]);
    }
    for (const receipt of arRows) {
      const receiptId = Number(receipt.source_id);
      const allocations = allocationsByReceipt.get(receiptId) ?? [];
      const allocationTotal = allocations.reduce((sum, a) => sum + Number(a.amount ?? 0), 0);
      if (!allocationTotal) {
        const dept = bucket(creditSales, 0);
        if (modeOf(receipt) === 'CASH') dept.cashInHand += Number(receipt.amount);
        if (modeOf(receipt) === 'WALLET') dept.mplus += Number(receipt.amount);
        continue;
      }
      for (const allocation of allocations) {
        const deptId = creditInvoiceDepartments.get(allocation.invoice_no) ?? 0;
        const allocatedAmount = Number(receipt.amount) * Number(allocation.amount) / allocationTotal;
        const dept = bucket(creditSales, deptId);
        if (modeOf(receipt) === 'CASH') dept.cashInHand += allocatedAmount;
        if (modeOf(receipt) === 'WALLET') dept.mplus += allocatedAmount;
      }
    }

    let creditNoteRows: Awaited<ReturnType<DailyCashReportRepository['creditNotes']>> = [];
    try {
      creditNoteRows = await this.repo.creditNotes(from, to, q.companyKey);
      for (const note of creditNoteRows) {
        const target = note.isCash ? cashSales : creditSales;
        bucket(target, Number(note.departmentId ?? 0)).creditNote += Number(note.amount ?? 0);
      }
    } catch {
      warnings.push('Credit Note amounts could not be loaded for department-wise sales totals.');
    }

    // Seed every configured department so zero-activity departments remain visible.
    let names = new Map<number, string>();
    try {
      names = await this.repo.allDepartmentNames();
    } catch {
      const deptIds = [...new Set([...cashSales.keys(), ...creditSales.keys()])].filter((i) => i > 0);
      names = await this.repo.departmentNames(deptIds);
      warnings.push('The complete department list could not be loaded; only departments found in transactions are shown.');
    }
    for (const id of names.keys()) {
      bucket(cashSales, id);
      bucket(creditSales, id);
    }
    const finishDepartments = (m: Map<number, DeptAgg>) => {
      const rows = [...m.values()].map((b) => ({
        ...b,
        department: b.departmentId ? names.get(b.departmentId) || `Department #${b.departmentId}` : 'Unassigned / On Account',
        cashInHand: r2(b.cashInHand), mplus: r2(b.mplus), creditNote: r2(b.creditNote),
        creditSaleAmount: r2(b.creditSaleAmount ?? 0),
      })).sort(departmentSort);
      const totals = rows.reduce((sum, row) => ({
        cashInHand: sum.cashInHand + row.cashInHand,
        mplus: sum.mplus + row.mplus,
        creditNote: sum.creditNote + row.creditNote,
        creditSaleAmount: sum.creditSaleAmount + Number(row.creditSaleAmount ?? 0),
      }), { cashInHand: 0, mplus: 0, creditNote: 0, creditSaleAmount: 0 });
      return { rows, totals: {
        ...totals,
        creditSaleAmount: r2(totals.creditSaleAmount),
        totalSaleCash: r2(totals.cashInHand - totals.creditNote),
        totalReceived: r2(totals.cashInHand + totals.mplus),
      } };
    };

    // Group all other receipts by module/type and payment mode. No individual
    // references, names, descriptions or voucher numbers are exposed.
    const groupByType = (rows: CashBookRow[]) => {
      const map = new Map<string, { key: string; type: string; cash: number; ibbMPlus: number; total: number; count: number }>();
      for (const row of rows) {
        const sourceType = row.source_type || 'OTHER';
        const key = SOURCE_LABEL[sourceType as CashSourceType] ? sourceType : 'OTHER';
        let group = map.get(key);
        if (!group) {
          group = { key, type: SOURCE_LABEL[key as CashSourceType] ?? 'Other', cash: 0, ibbMPlus: 0, total: 0, count: 0 };
          map.set(key, group);
        }
        const amount = Number(row.amount ?? 0);
        if (modeOf(row) === 'CASH') group.cash += amount;
        else if (modeOf(row) === 'WALLET') group.ibbMPlus += amount;
        else continue;
        group.total += amount;
        group.count += 1;
      }
      return [...map.values()].map((g) => ({ ...g, cash: r2(g.cash), ibbMPlus: r2(g.ibbMPlus), total: r2(g.total) }))
        .sort((a, b) => a.type.localeCompare(b.type));
    };

    // AR_RECEIPT rows have already been classified into creditSales above.
    // Exclude them here to prevent the same receipt appearing in both sections
    // and being added twice to the cash summary.
    const otherRows = received.filter(
      (r) => r.source_type !== 'CASH_SALES_INVOICE' && r.source_type !== 'AR_RECEIPT',
    );
    const otherGroups = groupByType(otherRows);

    // The dedicated Other Cash Received cashier workflow is authoritative for
    // miscellaneous receipts. It is intentionally read independently of
    // cash_transactions so a later voucher posting cannot double-count it.
    const dedicatedOtherReceipts: any[] = await this.accountsDs.query(
      `SELECT id, receipt_no, receipt_date, received_from, category, purpose,
              amount, currency_code, payment_mode, bank_name, instrument_no,
              description, narration, status, voucher_type, voucher_id
       FROM other_cash_received
       WHERE company_key = ? AND receipt_date BETWEEN ? AND ?
         AND is_submitted_to_accounts = 1
          AND UPPER(COALESCE(status, '')) <> 'CANCELLED'
       ORDER BY receipt_date, id`,
      [q.companyKey, from, to],
    ).catch(() => []);

    const dedicatedOtherGroup = {
      key: 'OTHER_CASH_RECEIVED', type: 'Other Cash Received',
      cash: 0, ibbMPlus: 0, total: 0, count: 0,
    };
    const dedicatedOtherModes = dedicatedOtherReceipts.map((r) => {
      const paymentText = `${r.payment_mode ?? ''} ${r.bank_name ?? ''}`.toUpperCase();
      const mode: Mode | 'OTHER' = paymentText.includes('CASH')
        ? 'CASH'
        : /IBB|M\+|MPLUS|M-PLUS/.test(paymentText) ? 'WALLET' : 'OTHER';
      const amount = Number(r.amount ?? 0);
      if (mode === 'CASH') dedicatedOtherGroup.cash += amount;
      if (mode === 'WALLET') dedicatedOtherGroup.ibbMPlus += amount;
      if (mode !== 'OTHER') {
        dedicatedOtherGroup.total += amount;
        dedicatedOtherGroup.count += 1;
      }
      return { row: r, mode, amount };
    });
    dedicatedOtherGroup.cash = r2(dedicatedOtherGroup.cash);
    dedicatedOtherGroup.ibbMPlus = r2(dedicatedOtherGroup.ibbMPlus);
    dedicatedOtherGroup.total = r2(dedicatedOtherGroup.total);
    if (dedicatedOtherGroup.count) otherGroups.push(dedicatedOtherGroup);

    const otherCashTotal = r2(
      otherGroups.reduce((sum, g) => sum + g.cash, 0),
    );
    const otherMPlusTotal = r2(
      otherGroups.reduce((sum, g) => sum + g.ibbMPlus, 0),
    );
    const otherReceivedTotal = r2(otherCashTotal + otherMPlusTotal);

    const expenseGroups = groupByType(cashBookPaid).map((g) => ({
      ...g,
      label: g.type,
    }));

    // Employee claims and advances are summarized by Expense Master name,
    // rather than appearing as one generic "Employee Claim/Advance" row.
    const employeeClaimRows = employeePaymentRows.filter((r) => r.source_type === 'EMPLOYEE_CLAIM');
    const employeeAdvanceRows = employeePaymentRows.filter((r) => r.source_type === 'EMPLOYEE_ADVANCE');
    const [claimLines, advanceLines] = await Promise.all([
      this.repo.hrmsExpenseMasterBreakdown('CLAIM', [...new Set(employeeClaimRows.map((r) => Number(r.source_id)))]),
      this.repo.hrmsExpenseMasterBreakdown('ADVANCE', [...new Set(employeeAdvanceRows.map((r) => Number(r.source_id)))]),
    ]);
    const lineMap = new Map<string, Array<(typeof claimLines)[number]>>();
    for (const [kind, lines] of [['CLAIM', claimLines], ['ADVANCE', advanceLines]] as const) {
      for (const line of lines) {
        const key = `${kind}:${line.sourceId}`;
        lineMap.set(key, [...(lineMap.get(key) ?? []), line]);
      }
    }
    const byExpenseMaster = new Map<string, {
      key: string; type: string; expenseMasterId: number; cash: number; ibbMPlus: number; total: number; count: number;
    }>();
    const addEmployeeExpense = (row: CashBookRow) => {
      const kind = row.source_type === 'EMPLOYEE_CLAIM' ? 'CLAIM' : 'ADVANCE';
      const lines = lineMap.get(`${kind}:${row.source_id}`) ?? [];
      const weightTotal = lines.reduce((sum, line) => sum + Math.max(0, line.lineAmount), 0);
      if (!lines.length || weightTotal <= 0) {
        const name = 'Unclassified Expense';
        const key = 'expense-master:unclassified';
        const group = byExpenseMaster.get(key) ?? {
          key, type: name, expenseMasterId: 0, cash: 0, ibbMPlus: 0, total: 0, count: 0,
        };
        const amount = Number(row.amount ?? 0);
        if (modeOf(row) === 'CASH') group.cash += amount;
        else if (modeOf(row) === 'WALLET') group.ibbMPlus += amount;
        else return;
        group.total += amount; group.count += 1; byExpenseMaster.set(key, group);
        return;
      }
      for (const line of lines) {
        const key = `expense-master:${line.expenseMasterId || line.expenseName.toLowerCase()}`;
        const group = byExpenseMaster.get(key) ?? {
          key, type: line.expenseName, expenseMasterId: line.expenseMasterId,
          cash: 0, ibbMPlus: 0, total: 0, count: 0,
        };
        const allocated = Number(row.amount ?? 0) * Math.max(0, line.lineAmount) / weightTotal;
        if (modeOf(row) === 'CASH') group.cash += allocated;
        else if (modeOf(row) === 'WALLET') group.ibbMPlus += allocated;
        else continue;
        group.total += allocated;
        group.count += 1;
        byExpenseMaster.set(key, group);
      }
    };
    [...employeeClaimRows, ...employeeAdvanceRows].forEach(addEmployeeExpense);
    const employeeExpenseGroups = [...byExpenseMaster.values()]
      .map((g) => ({ ...g, cash: r2(g.cash), ibbMPlus: r2(g.ibbMPlus), total: r2(g.total), label: g.type }))
      .sort((a, b) => a.type.localeCompare(b.type));
    const dailyExpenseGroups = [...expenseGroups, ...employeeExpenseGroups]
      .sort((a, b) => a.type.localeCompare(b.type));
    const totalExpenses = r2(dailyExpenseGroups.reduce((sum, g) => sum + g.total, 0));
    const cashSalesResult = finishDepartments(cashSales);
    const creditSalesResult = finishDepartments(creditSales);
    // Full transaction register: include Cash, IBB M Plus, bank and other modes.
    // Summary sections above intentionally retain their existing Cash / IBB M Plus rules.
    const allTransactionRows = [
      ...ins,
      ...outs.filter((r) => r.source_type !== 'EMPLOYEE_CLAIM' && r.source_type !== 'EMPLOYEE_ADVANCE'),
      ...allEmployeePaymentRows,
    ].sort((a, b) => new Date(a.payment_date).getTime() - new Date(b.payment_date).getTime() || Number(a.id) - Number(b.id));
    const allSalesInvoices = await this.repo.salesInvoiceRegister(from, to, q.companyKey);
    const salesDepartmentIds: number[] = Array.from(
      new Set<number>(
        allSalesInvoices
          .map((r: any): number => Number(r.departmentId))
          .filter((v: number): v is number => Number.isFinite(v) && v > 0),
      ),
    );
    const salesDepartmentNames = await this.repo.departmentNames(salesDepartmentIds);
    const invoiceCollections = await this.repo.invoiceCollections(
      allSalesInvoices.map((r: any) => Number(r.invoiceId)),
      allSalesInvoices.map((r: any) => String(r.invoiceNo)),
      to,
      q.companyKey,
    );
    const receivedByInvoice = new Map<number, number>();
    for (const invoice of allSalesInvoices) {
      const amount = invoiceCollections.get(Number(invoice.invoiceId))
        ?? (invoiceCollections as any).get(String(invoice.invoiceNo))
        ?? 0;
      receivedByInvoice.set(Number(invoice.invoiceId), Number(amount));
    }
    const salesInvoiceRegister = allSalesInvoices.map((r: any) => {
      const receivedAmount = r2(receivedByInvoice.get(Number(r.invoiceId)) ?? 0);
      const netAmount = r2(Number(r.netAmount ?? 0));
      return {
        ...r,
        department: names.get(Number(r.departmentId)) || (r.departmentId ? `Department #${r.departmentId}` : 'Unassigned / On Account'),
        clientType: String(r.clientType || '').toUpperCase() === 'CASH' ? 'Cash' : 'Credit',
        grossAmount: r2(Number(r.grossAmount ?? 0)),
        discountAmount: r2(Number(r.discountAmount ?? 0)),
        taxAmount: r2(Number(r.taxAmount ?? 0)),
        netAmount,
        receivedAmount,
        outstandingAmount: r2(Math.max(0, netAmount - receivedAmount)),
        paymentStatus: receivedAmount >= netAmount && netAmount > 0 ? 'PAID' : receivedAmount > 0 ? 'PARTIAL' : 'UNPAID',
      };
    });
    // Credit-sale value is invoice creation activity, while cashInHand / mplus
    // above represent actual receipts. Keep these measures separate.
    for (const invoice of salesInvoiceRegister) {
      if (invoice.clientType !== 'Credit') continue;
      const deptId = Number(invoice.departmentId ?? 0);
      const deptName = deptId
        ? salesDepartmentNames.get(deptId) || `Department #${deptId}`
        : 'Unassigned / On Account';
      let dept = creditSalesResult.rows.find((row: any) => Number(row.departmentId) === deptId);
      if (!dept) {
        dept = {
          departmentId: deptId,
          department: deptName,
          cashInHand: 0,
          mplus: 0,
          creditNote: 0,
          creditSaleAmount: 0,
        };
        creditSalesResult.rows.push(dept);
      }
      dept.creditSaleAmount = r2(Number(dept.creditSaleAmount ?? 0) + Number(invoice.netAmount ?? 0));
      creditSalesResult.totals.creditSaleAmount = r2(
        Number(creditSalesResult.totals.creditSaleAmount ?? 0) + Number(invoice.netAmount ?? 0),
      );
    }
    creditSalesResult.rows.sort((a: any, b: any) => String(a.department).localeCompare(String(b.department)));

    const salesDepartmentMap = new Map<string, any>();
    for (const [departmentId, departmentName] of names.entries()) {
      const department = departmentName || `Department #${departmentId}`;
      salesDepartmentMap.set(department, {
        department, cashSales: 0, creditSales: 0, creditNoteAmount: 0, totalSales: 0,
        received: 0, outstanding: 0, invoiceCount: 0,
      });
    }
    // Unassigned / On Account is a valid reporting bucket for receipts that
    // have no department mapping. It is not returned by the department master,
    // so seed it explicitly to keep all four report departments visible even
    // when there are no sales invoices assigned to this bucket in the period.
    if (!salesDepartmentMap.has('Unassigned / On Account')) {
      salesDepartmentMap.set('Unassigned / On Account', {
        department: 'Unassigned / On Account', cashSales: 0, creditSales: 0,
        creditNoteAmount: 0, totalSales: 0, received: 0, outstanding: 0,
        invoiceCount: 0,
      });
    }
    for (const row of salesInvoiceRegister) {
      const key = row.department;
      const group = salesDepartmentMap.get(key) ?? {
        department: key, cashSales: 0, creditSales: 0, creditNoteAmount: 0, totalSales: 0,
        received: 0, outstanding: 0, invoiceCount: 0,
      };
      if (row.clientType === 'Cash') group.cashSales += row.netAmount;
      else group.creditSales += row.netAmount;
      group.totalSales += row.netAmount;
      group.received += row.receivedAmount;
      group.outstanding += row.outstandingAmount;
      group.invoiceCount += 1;
      salesDepartmentMap.set(key, group);
    }
    for (const note of creditNoteRows) {
      const deptName = note.departmentId ? names.get(Number(note.departmentId)) || `Department #${note.departmentId}` : 'Unassigned / On Account';
      const group = salesDepartmentMap.get(deptName) ?? {
        department: deptName, cashSales: 0, creditSales: 0, creditNoteAmount: 0, totalSales: 0,
        received: 0, outstanding: 0, invoiceCount: 0,
      };
      group.creditNoteAmount += Number(note.amount ?? 0);
      group.totalSales = Math.max(0, group.totalSales - Number(note.amount ?? 0));
      salesDepartmentMap.set(deptName, group);
    }
    const salesDepartmentSummary = [...salesDepartmentMap.values()].map((g) => ({
      ...g,
      cashSales: r2(g.cashSales), creditSales: r2(g.creditSales), creditNoteAmount: r2(g.creditNoteAmount), totalSales: r2(g.totalSales),
      received: r2(g.received), outstanding: r2(g.outstanding),
    })).sort(departmentSort);

    const claimIds = employeePaymentRows.filter((r) => r.source_type === 'EMPLOYEE_CLAIM').map((r) => Number(r.source_id));
    const advanceIds = employeePaymentRows.filter((r) => r.source_type === 'EMPLOYEE_ADVANCE').map((r) => Number(r.source_id));
    const [claimDetails, advanceDetails] = await Promise.all([
      this.repo.hrmsExpenseDetails('CLAIM', [...new Set(claimIds)]).catch(() => []),
      this.repo.hrmsExpenseDetails('ADVANCE', [...new Set(advanceIds)]).catch(() => []),
    ]);
    const hrmsDetailMap = new Map<string, any>();
    for (const row of claimDetails) hrmsDetailMap.set(`EMPLOYEE_CLAIM:${Number(row.id)}`, row);
    for (const row of advanceDetails) hrmsDetailMap.set(`EMPLOYEE_ADVANCE:${Number(row.id)}`, row);
    const stiTransactions = allTransactionRows
      .filter((r) => r.source_type === 'STI_EXPENSE')
      .map((r) => ({ source_id: Number(r.source_id), source_ref: r.source_ref }));
    const purchaseIds = allTransactionRows.filter((r) => r.source_type === 'PURCHASE_EXPENSE').map((r) => Number(r.source_id));
    const [stiDetailMap, purchaseBillIds] = await Promise.all([
      this.repo.stiExpenseDetailsForTransactions(stiTransactions)
        .catch(() => new Map<number, { groupNo: string | null; invoices: any[] }>()),
      this.repo.expensesWithBills([...new Set(purchaseIds)]).catch(() => new Set<number>()),
    ]);

    const linkedJournalMap = await this.repo.linkedTransactionJournalIds(
      allTransactionRows.map((r) => ({ id: Number(r.id), source_type: r.source_type, source_id: Number(r.source_id) })),
    );
    for (const row of allTransactionRows) {
      if (!Number(row.journal_entry_id) && linkedJournalMap.has(Number(row.id))) {
        row.journal_entry_id = linkedJournalMap.get(Number(row.id))!;
      }
    }
    const linkedJournalIds = [...new Set(allTransactionRows.map((r) => Number(r.journal_entry_id)).filter((v) => v > 0))];
    let journalDetails: Awaited<ReturnType<DailyCashReportRepository['journalLineDetails']>> = [];
    try { journalDetails = await this.repo.journalLineDetails(linkedJournalIds); }
    catch { warnings.push('Some linked journal lines could not be loaded for transaction drill-down.'); }
    const journalLinesById = new Map<number, typeof journalDetails>();
    for (const line of journalDetails) {
      journalLinesById.set(line.journalId, [...(journalLinesById.get(line.journalId) ?? []), line]);
    }

    const detailedTransactions = allTransactionRows.map((r) => {
      const mode = modeOf(r);
      const source = String(r.source_type || 'OTHER');
      return {
        id: `${source}:${r.id}`,
        transactionId: r.id,
        transactionDate: r.payment_date,
        direction: r.direction,
        module: SOURCE_LABEL[source as CashSourceType] ?? source.replace(/_/g, ' '),
        sourceType: source,
        reference: r.source_ref || String(r.source_id ?? ''),
        sourceId: r.source_id,
        payeeOrParty: r.receiver_name || '—',
        paymentMode: mode === 'CASH' ? 'Cash' : mode === 'WALLET' ? 'IBB M Plus' : (r.pm_name || r.pm_code || 'Bank / Other'),
        amount: r2(Number(r.amount ?? 0)),
        currencyCode: r.currency_code || 'BIF',
        narration: r.narration || '—',
        ledgerCode: r.ledger_account_code || null,
        ledgerName: r.ledger_account_name || null,
        journalEntryId: r.journal_entry_id || null,
        accountingLines: journalLinesById.get(Number(r.journal_entry_id)) ?? [],
        journalBalanced: r.journal_balanced == null ? null : r.journal_balanced === true || Number(r.journal_balanced) === 1,
        expenseDescription: hrmsDetailMap.get(`${source}:${Number(r.source_id)}`)?.expense_description || null,
        expenseNames: hrmsDetailMap.get(`${source}:${Number(r.source_id)}`)?.expense_name || null,
        approvedBy: hrmsDetailMap.get(`${source}:${Number(r.source_id)}`)?.approved_by || null,
        hasBill: source === 'PURCHASE_EXPENSE' ? purchaseBillIds.has(Number(r.source_id)) : null,
        ...(source === 'STI_EXPENSE' ? (() => {
          const sti = stiDetailMap.get(Number(r.source_id));
          const firstInvoice = sti?.invoices?.[0] ?? {};
          return {
            stiGroupNo: sti?.groupNo ?? null,
            stiInvoices: sti?.invoices ?? [],
            // Retain first-invoice aliases for older consumers while the PDF
            // and updated clients render the complete stiInvoices collection.
            ...firstInvoice,
          };
        })() : {}),
      };
    });

    // Include individual cashier-entered miscellaneous receipts in the
    // report's detail register (the PDF's OTHER CASH RECEIVED rows).
    for (const { row, mode, amount } of dedicatedOtherModes) {
      detailedTransactions.push({
        id: `OTHER_CASH_RECEIVED:${row.id}`,
        transactionId: row.id,
        transactionDate: row.receipt_date,
        direction: 'IN',
        module: 'Other Cash Received',
        sourceType: 'OTHER_CASH_RECEIVED',
        reference: row.receipt_no,
        sourceId: row.id,
        payeeOrParty: row.received_from || '—',
        paymentMode: mode === 'CASH' ? 'Cash' : mode === 'WALLET' ? 'IBB M Plus' : (row.payment_mode || 'Other'),
        amount: r2(amount),
        currencyCode: row.currency_code || 'BIF',
        narration: row.narration || row.purpose || row.description || '—',
        ledgerCode: null,
        ledgerName: null,
        journalEntryId: row.voucher_id || null,
        accountingLines: [],
        journalBalanced: null,
        accountingStatus: row.status,
        voucherNumber: row.voucher_id ? `${row.voucher_type || 'VOUCHER'} #${row.voucher_id}` : null,
        remarks: row.description || null,
      } as any);
    }

    const totalCashReceived = r2(
      cashSalesReceiptTotals.cash + creditSalesResult.totals.cashInHand + otherCashTotal,
    );
    const totalIbbMPlusReceived = r2(
      cashSalesReceiptTotals.ibbMPlus + creditSalesResult.totals.mplus + otherMPlusTotal,
    );
    const totalCashCollected = r2(opening + totalCashReceived);
    const cashAfterExpenses = r2(
      totalCashCollected - Number(dailyExpenseGroups.reduce((sum, g) => sum + g.cash, 0)),
    );

    return {
      success: true,
      data: {
        range: { fromDate: from, toDate: to },
        cashSales: cashSalesResult,
        creditSales: creditSalesResult,
        salesDepartmentSummary,
        salesInvoiceCreationSummary: {
          totalCreatedToday: salesInvoiceRegister.filter((row: any) =>
            String(row.invoiceDate ?? '').slice(0, 10) === today(),
          ).length,
          totalCreatedInSelectedPeriod: salesInvoiceRegister.length,
          byApprovalStatus: salesInvoiceRegister.reduce((acc: Record<string, number>, row: any) => {
            const status = String(row.approvalStatus || 'NOT SET').trim().toUpperCase();
            acc[status] = (acc[status] ?? 0) + 1;
            return acc;
          }, {}),
          cashClientInvoices: salesInvoiceRegister.filter((row: any) => row.clientType === 'Cash').length,
          creditClientInvoices: salesInvoiceRegister.filter((row: any) => row.clientType === 'Credit').length,
        },
        salesInvoiceRegister: {
          rows: salesInvoiceRegister,
          totals: salesInvoiceRegister.reduce((sum: any, row: any) => ({
            grossAmount: sum.grossAmount + row.grossAmount,
            discountAmount: sum.discountAmount + row.discountAmount,
            taxAmount: sum.taxAmount + row.taxAmount,
            netAmount: sum.netAmount + row.netAmount,
            receivedAmount: sum.receivedAmount + row.receivedAmount,
            outstandingAmount: sum.outstandingAmount + row.outstandingAmount,
            count: sum.count + 1,
          }), { grossAmount: 0, discountAmount: 0, taxAmount: 0, netAmount: 0, receivedAmount: 0, outstandingAmount: 0, count: 0 }),
        },
        detailedTransactions,

        cashSalesReceipts: { totals: finishMode(cashSalesReceiptTotals) },
        otherCashReceived: {
          groups: otherGroups,
          total: otherReceivedTotal,
          cashTotal: otherCashTotal,
          ibbMPlusTotal: otherMPlusTotal,
          count: otherGroups.reduce((sum, g) => sum + g.count, 0),
        },
        expenses: {
          groups: dailyExpenseGroups,
          total: totalExpenses,
          cashTotal: r2(dailyExpenseGroups.reduce((sum, g) => sum + g.cash, 0)),
          ibbMPlusTotal: r2(dailyExpenseGroups.reduce((sum, g) => sum + g.ibbMPlus, 0)),
          count: dailyExpenseGroups.reduce((sum, g) => sum + g.count, 0),
        },
        cashSummary: {
          openingCashBalance: r2(opening),
          netTotalSalesCash: r2(cashSalesReceiptTotals.cash),
          otherCashReceived: otherCashTotal,
          totalCashCollected,
          totalIbbMPlusReceived,
          totalExpenses,
          cashAfterExpenses,
        },
        warnings,
      },
    };
  }
}
