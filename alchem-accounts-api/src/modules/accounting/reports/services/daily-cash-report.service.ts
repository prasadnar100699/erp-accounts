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
    // Current business day only. Cashier cash_transactions are the source of truth;
    // voucher/journal creation is deliberately not part of this report's dependency chain.
    const from = today();
    const to = from;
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
    const paid = eligible(outs);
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

    const deptIds = [...new Set([...cashSales.keys(), ...creditSales.keys()])].filter((i) => i > 0);
    const names = await this.repo.departmentNames(deptIds);
    const finishDepartments = (m: Map<number, DeptAgg>) => {
      const rows = [...m.values()].map((b) => ({
        ...b,
        department: b.departmentId ? names.get(b.departmentId) || `Department #${b.departmentId}` : 'Unassigned / On Account',
        cashInHand: r2(b.cashInHand), mplus: r2(b.mplus), creditNote: r2(b.creditNote),
        creditSaleAmount: r2(b.creditSaleAmount ?? 0),
      })).sort((a, b) => a.department.localeCompare(b.department));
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

    const otherRows = received.filter((r) => r.source_type !== 'CASH_SALES_INVOICE');
    const otherGroups = groupByType(otherRows);
    const otherCashTotal = r2(otherGroups.reduce((sum, g) => sum + g.cash, 0));
    const otherMPlusTotal = r2(otherGroups.reduce((sum, g) => sum + g.ibbMPlus, 0));
    const otherReceivedTotal = r2(otherCashTotal + otherMPlusTotal);

    const expenseGroups = groupByType(paid).map((g) => ({
      ...g,
      label: g.type,
    }));
    const totalExpenses = r2(expenseGroups.reduce((sum, g) => sum + g.total, 0));
    const totalCashReceived = r2(cashSalesReceiptTotals.cash + otherCashTotal);
    const totalIbbMPlusReceived = r2(cashSalesReceiptTotals.ibbMPlus + otherMPlusTotal);
    const totalCashCollected = r2(opening + cashSalesReceiptTotals.cash + otherCashTotal);
    const cashAfterExpenses = r2(totalCashCollected - Number(expenseGroups.reduce((sum, g) => sum + g.cash, 0)));

    return {
      success: true,
      data: {
        range: { fromDate: from, toDate: to },
        cashSales: finishDepartments(cashSales),
        creditSales: finishDepartments(creditSales),
        cashSalesReceipts: { totals: finishMode(cashSalesReceiptTotals) },
        otherCashReceived: {
          groups: otherGroups,
          total: otherReceivedTotal,
          cashTotal: otherCashTotal,
          ibbMPlusTotal: otherMPlusTotal,
          count: otherGroups.reduce((sum, g) => sum + g.count, 0),
        },
        expenses: {
          groups: expenseGroups,
          total: totalExpenses,
          cashTotal: r2(expenseGroups.reduce((sum, g) => sum + g.cash, 0)),
          ibbMPlusTotal: r2(expenseGroups.reduce((sum, g) => sum + g.ibbMPlus, 0)),
          count: expenseGroups.reduce((sum, g) => sum + g.count, 0),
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
