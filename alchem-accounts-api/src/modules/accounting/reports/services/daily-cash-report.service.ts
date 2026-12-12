import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CashierService } from '../../cashier/services/cashier.service';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { CashBookRow, DailyCashReportRepository } from '../repositories/daily-cash-report.repository';
import { SOURCE_LABEL, type CashSourceType } from '../../cashier/dto/cash-voucher.dto';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const today = () => {
  const d = new Date(); const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const ymd = (v: Date | string) => {
  if (v instanceof Date) { const p = (x: number) => String(x).padStart(2, '0'); return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`; }
  return String(v).slice(0, 10);
};

type Mode = 'CASH' | 'WALLET' | 'BANK';
const modeOf = (r: CashBookRow): Mode => {
  const t = `${r.pm_code ?? ''} ${r.pm_name ?? ''} ${r.pm_category ?? ''}`.toLowerCase();
  if (/wallet|mplus|m-plus|ibb/.test(t)) return 'WALLET';
  const cat = String(r.pm_category ?? '').trim().toUpperCase();
  if (!r.pm_code && !r.pm_category) return 'CASH';
  if (cat === 'CASH' || String(r.pm_code ?? '').toUpperCase() === 'CASH') return 'CASH';
  return 'BANK';
};

interface DeptAgg { departmentId: number; department: string; cashInHand: number; mplus: number; creditNote: number; creditSaleAmount?: number }
const EXPENSE_GROUPS: { key: string; label: string; types: string[] }[] = [
  { key: 'HRMS', label: 'HRMS Expenses', types: ['EMPLOYEE_ADVANCE', 'EMPLOYEE_CLAIM'] },
  { key: 'STI', label: 'STI', types: ['SI_EXPENSE'] },
  { key: 'PURCHASE', label: 'Purchase', types: ['PURCHASE_EXPENSE', 'DMC'] },
];

@Injectable()
export class DailyCashReportService {
  constructor(
    private readonly repo: DailyCashReportRepository,
    private readonly cashTxRepo: CashTransactionRepository,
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
              narration, receiver_name AS receiverName, voucher_number AS voucherNumber,
              payment_mode_name AS paymentModeName
       FROM daily_cash_report_lines WHERE report_id = ?
       ORDER BY transaction_date, id`,
      [id],
    );
    return { success: true, data: { ...report, lines } };
  }

  async getReport(q: DailyCashReportQueryDto) {
    const from = q.fromDate ?? today();
    const to = q.toDate ?? from;
    const warnings: string[] = [];
    const [ins, outs, opening] = await Promise.all([
      this.repo.cashBook('IN', from, to, q.companyKey),
      this.repo.cashBook('OUT', from, to, q.companyKey),
      this.repo.openingCash(from, q.companyKey),
    ]);
    const saleRows = ins.filter((r) => r.source_type === 'CASH_SALES_INVOICE');
    // Dedicated Cash Sales receipt report: only actual receipts posted by the Cash Sales
    // cashier flow are included. Credit-client AR receipts and other cash receipts are excluded.
    const cashSalesReceiptRows = saleRows.flatMap((r) => {
      const mode = modeOf(r);
      if (mode !== 'CASH' && mode !== 'WALLET') return [];
      return [{
        id: Number(r.id),
        date: ymd(r.payment_date),
        invoiceNo: r.source_ref ?? '',
        receiptNo: r.voucher_number ?? '',
        receivedFrom: r.receiver_name ?? '',
        paymentMode: mode === 'WALLET' ? 'IBB M Plus' as const : 'Cash' as const,
        amount: r2(Number(r.amount)),
        currencyCode: r.currency_code ?? 'BIF',
      }];
    });

    const cashSalesReceiptTotals = cashSalesReceiptRows.reduce(
      (totals, row) => {
        totals.total += row.amount;
        totals.count += 1;
        if (row.paymentMode === 'Cash') {
          totals.cash += row.amount;
          totals.cashCount += 1;
        } else {
          totals.ibbMPlus += row.amount;
          totals.ibbMPlusCount += 1;
        }
        return totals;
      },
      { cash: 0, ibbMPlus: 0, total: 0, count: 0, cashCount: 0, ibbMPlusCount: 0 },
    );
    cashSalesReceiptTotals.cash = r2(cashSalesReceiptTotals.cash);
    cashSalesReceiptTotals.ibbMPlus = r2(cashSalesReceiptTotals.ibbMPlus);
    cashSalesReceiptTotals.total = r2(cashSalesReceiptTotals.total);

    const arRows = ins.filter((r) => r.source_type === 'AR_RECEIPT');
    // AR receipts are actual collections and belong in Other Cash Received, not in Credit Sale.
    const otherRows = ins.filter((r) => r.source_type !== 'CASH_SALES_INVOICE');
    const invDept = await this.repo.invoiceDepartments(saleRows.map((r) => Number(r.source_id)));
    const creditInvoices = await this.repo.creditClientSales(from, to, q.companyKey);
    const cashSales = new Map<number, DeptAgg>();
    const creditSales = new Map<number, DeptAgg>();
    const bucket = (m: Map<number, DeptAgg>, id: number): DeptAgg => {
      let b = m.get(id);
      if (!b) { b = { departmentId: id, department: '', cashInHand: 0, mplus: 0, creditNote: 0, creditSaleAmount: 0 }; m.set(id, b); }
      return b;
    };
    const add = (m: Map<number, DeptAgg>, dept: number, mode: Mode, amount: number) => {
      const b = bucket(m, dept);
      if (mode === 'CASH') b.cashInHand += amount;
      else if (mode === 'WALLET') b.mplus += amount;
    };
    for (const r of saleRows) add(cashSales, invDept.get(Number(r.source_id)) ?? 0, modeOf(r), Number(r.amount));
    for (const invoice of creditInvoices) {
      const deptId = invoice.department_id != null ? Number(invoice.department_id) : 0;
      const row = bucket(creditSales, deptId);
      row.creditSaleAmount = Number(row.creditSaleAmount ?? 0) + Number(invoice.invoice_total ?? invoice.sale_amount ?? 0);
    }
    try {
      for (const c of await this.repo.creditNotes(from, to, q.companyKey)) {
        bucket(c.isCash ? cashSales : creditSales, c.departmentId).creditNote += c.amount;
      }
    } catch {
      warnings.push('Credit notes could not be loaded. Check SALES_RETURN_TABLE / columns in DailyCashReportRepository.creditNotes().');
    }
    const deptIds = [...new Set([...cashSales.keys(), ...creditSales.keys()])].filter((i) => i > 0);
    const names = await this.repo.departmentNames(deptIds);
    const finish = (m: Map<number, DeptAgg>) => {
      const rows = [...m.values()].map((b) => ({ ...b,
        department: b.departmentId ? names.get(b.departmentId) || `Department #${b.departmentId}` : 'Unassigned / On Account',
        cashInHand: r2(b.cashInHand), mplus: r2(b.mplus), creditNote: r2(b.creditNote), creditSaleAmount: r2(b.creditSaleAmount ?? 0),
      })).sort((a, b) => a.department.localeCompare(b.department));
      const t = rows.reduce((s, x) => ({ cashInHand: s.cashInHand + x.cashInHand,
        mplus: s.mplus + x.mplus, creditNote: s.creditNote + x.creditNote, creditSaleAmount: s.creditSaleAmount + Number(x.creditSaleAmount ?? 0),
      }), { cashInHand: 0, mplus: 0, creditNote: 0, creditSaleAmount: 0 });
      return { rows, totals: { ...t, creditSaleAmount: r2(t.creditSaleAmount), totalSaleCash: r2(t.cashInHand - t.creditNote) } };
    };
    const cashSection = finish(cashSales);
    const creditSection = finish(creditSales);
    const otherReceived = otherRows.map((r) => ({
      id: Number(r.id), date: ymd(r.payment_date), type: SOURCE_LABEL[r.source_type as CashSourceType] ?? r.source_type,
      reference: r.source_ref ?? '', receivedFrom: r.receiver_name ?? '', description: r.narration ?? '',
      mode: modeOf(r), amount: r2(Number(r.amount)),
    }));
    const otherCashTotal = r2(otherReceived.filter((o) => o.mode === 'CASH').reduce((s, o) => s + o.amount, 0));
    const parties = await this.cashTxRepo.resolveParties(outs);
    const stiApprovers = await this.repo.stiApprovers(outs.filter((r) => r.source_type === 'SI_EXPENSE').map((r) => Number(r.source_id)));
    const billed = await this.repo.expensesWithBills(outs.filter((r) => r.source_type === 'PURCHASE_EXPENSE').map((r) => Number(r.source_id)));
    const advanceIds = outs.filter((r) => r.source_type === 'EMPLOYEE_ADVANCE').map((r) => Number(r.source_id));
    const claimIds = outs.filter((r) => r.source_type === 'EMPLOYEE_CLAIM').map((r) => Number(r.source_id));
    const [advanceDetails, claimDetails, advanceDocs, claimDocs] = await Promise.all([
      this.repo.hrmsExpenseDetails('ADVANCE', [...new Set(advanceIds)]),
      this.repo.hrmsExpenseDetails('CLAIM', [...new Set(claimIds)]),
      this.repo.hrmsExpenseAttachments('ADVANCE', [...new Set(advanceIds)]),
      this.repo.hrmsExpenseAttachments('CLAIM', [...new Set(claimIds)]),
    ]);
    const hrmsDetails = new Map<string, any>();
    for (const x of advanceDetails) hrmsDetails.set(`EMPLOYEE_ADVANCE-${Number(x.id)}`, x);
    for (const x of claimDetails) hrmsDetails.set(`EMPLOYEE_CLAIM-${Number(x.id)}`, x);
    const hrmsDocs = new Map<string, any[]>();
    for (const x of [...advanceDocs, ...claimDocs]) {
      const source = advanceIds.includes(Number(x.expense_id)) ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';
      const k = `${source}-${Number(x.expense_id)}`;
      hrmsDocs.set(k, [...(hrmsDocs.get(k) ?? []), { documentKey: Number(x.document_key), fileName: x.document_name }]);
    }
    const toExpense = (r: CashBookRow) => {
      const hrms = hrmsDetails.get(`${r.source_type}-${Number(r.source_id)}`);
      const attachments = hrmsDocs.get(`${r.source_type}-${Number(r.source_id)}`) ?? [];
      return ({
      id: Number(r.id), date: ymd(r.payment_date), type: SOURCE_LABEL[r.source_type as CashSourceType] ?? r.source_type,
      party: parties.get(`${r.source_type}-${r.source_id}`) || r.receiver_name || '', expenseName: hrms?.expense_name || '', description: hrms?.expense_description || r.narration || '',
      amount: r2(Number(r.amount)), approvedBy: r.source_type === 'SI_EXPENSE' ? stiApprovers.get(Number(r.source_id)) ?? '' : String(hrms?.approved_by ?? ''),
      receiptNo: r.voucher_number || `CT-${r.id}`, hasBill: (r.source_type === 'PURCHASE_EXPENSE' && billed.has(Number(r.source_id))) || attachments.length > 0, attachments,
    });
    };
    const known = new Set(EXPENSE_GROUPS.flatMap((g) => g.types));
    const groups = [
      ...EXPENSE_GROUPS.map((g) => ({ key: g.key, label: g.label, rows: outs.filter((r) => g.types.includes(r.source_type)).map(toExpense) })),
      { key: 'VOUCHERS', label: 'Through Vouchers', rows: outs.filter((r) => !known.has(r.source_type)).map(toExpense) },
    ].map((g) => ({ ...g, total: r2(g.rows.reduce((s, x) => s + x.amount, 0)) }));
    const allExp = groups.flatMap((g) => g.rows);
    const totalExpenses = r2(allExp.reduce((s, x) => s + x.amount, 0));
    const withBills = r2(allExp.filter((x) => x.hasBill).reduce((s, x) => s + x.amount, 0));
    const otherCash = otherCashTotal;
    const totalCollected = r2(opening + cashSection.totals.totalSaleCash + otherCash);
    const cashAfterExpenses = r2(totalCollected - totalExpenses);
    return { success: true, data: {
      range: { fromDate: from, toDate: to }, cashSales: cashSection, creditSales: creditSection,
      cashSalesReceipts: {
        rows: cashSalesReceiptRows,
        totals: cashSalesReceiptTotals,
      },
      otherCashReceived: { rows: otherReceived, total: otherCashTotal },
      expenses: { groups, total: totalExpenses, withBills, withoutBills: r2(totalExpenses - withBills) },
      cashSummary: { openingCashBalance: r2(opening), netTotalSalesCash: cashSection.totals.totalSaleCash,
        otherCashReceived: otherCash, totalCashCollected: totalCollected, totalExpenses,
        cashAfterExpenses }, warnings,
    } };
  }
}
