// reports/services/daily-cash-report.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { CashBookRow, DailyCashReportRepository } from '../repositories/daily-cash-report.repository';
import { SOURCE_LABEL, type CashSourceType } from '../../cashier/dto/cash-voucher.dto';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';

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

interface DeptAgg { departmentId: number; department: string; cashInHand: number; mplus: number; creditNote: number }

const EXPENSE_GROUPS: { key: string; label: string; types: string[] }[] = [
  { key: 'HRMS', label: 'HRMS Expenses', types: ['EMPLOYEE_ADVANCE', 'EMPLOYEE_CLAIM'] },
  { key: 'STI', label: 'STI', types: ['SI_EXPENSE'] },
  { key: 'PURCHASE', label: 'Purchase', types: ['PURCHASE_EXPENSE', 'DMC'] },
];

@Injectable()
export class DailyCashReportService {
  private readonly logger = new Logger(DailyCashReportService.name);

  constructor(
    private readonly repo: DailyCashReportRepository,
    private readonly cashTxRepo: CashTransactionRepository,
  ) {}

  async getReport(q: DailyCashReportQueryDto) {
    const from = q.fromDate ?? today();
    const to = q.toDate ?? from;
    const warnings: string[] = [];

    const [ins, outs, opening] = await Promise.all([
      this.repo.cashBook('IN', from, to, q.companyKey),
      this.repo.cashBook('OUT', from, to, q.companyKey),
      this.repo.openingCash(from, q.companyKey),
    ]);

    // ── Department resolution for receipts ──────────────────────────────
    const saleRows = ins.filter((r) => r.source_type === 'CASH_SALES_INVOICE');
    const arRows = ins.filter((r) => r.source_type === 'AR_RECEIPT');
    const otherRows = ins.filter((r) => r.source_type !== 'CASH_SALES_INVOICE' && r.source_type !== 'AR_RECEIPT');

    const invDept = await this.repo.invoiceDepartments(saleRows.map((r) => Number(r.source_id)));
    const allocs = await this.repo.receiptAllocations(arRows.map((r) => Number(r.source_id)));
    const noDept = await this.repo.departmentsByInvoiceNo(allocs.map((a) => a.invoice_no));

    const cashSales = new Map<number, DeptAgg>();
    const creditSales = new Map<number, DeptAgg>();
    const bucket = (m: Map<number, DeptAgg>, id: number): DeptAgg => {
      let b = m.get(id);
      if (!b) { b = { departmentId: id, department: '', cashInHand: 0, mplus: 0, creditNote: 0 }; m.set(id, b); }
      return b;
    };
    const add = (m: Map<number, DeptAgg>, dept: number, mode: Mode, amount: number) => {
      const b = bucket(m, dept);
      if (mode === 'CASH') b.cashInHand += amount;
      else if (mode === 'WALLET') b.mplus += amount;
    };

    for (const r of saleRows) {
      add(cashSales, invDept.get(Number(r.source_id)) ?? 0, modeOf(r), Number(r.amount));
    }
    for (const r of arRows) {
      const mine = allocs.filter((a) => a.receipt_id === Number(r.source_id));
      const amount = Number(r.amount);
      const allocated = mine.reduce((s, a) => s + a.amount, 0);
      for (const a of mine) add(creditSales, noDept.get(a.invoice_no) ?? 0, modeOf(r), Math.min(a.amount, amount));
      if (amount - allocated > 0.005) add(creditSales, 0, modeOf(r), amount - allocated); // on account / advance
    }

    // credit notes (best effort)
    try {
      for (const c of await this.repo.creditNotes(from, to, q.companyKey)) {
        bucket(c.isCash ? cashSales : creditSales, c.departmentId).creditNote += c.amount;
      }
    } catch (e) {
      this.logger.warn(`Credit notes unavailable: ${(e as Error).message}`);
      warnings.push('Credit notes could not be loaded. Check SALES_RETURN_TABLE / columns in DailyCashReportRepository.creditNotes().');
    }

    const deptIds = [...new Set([...cashSales.keys(), ...creditSales.keys()])].filter((i) => i > 0);
    const names = await this.repo.departmentNames(deptIds);
    const finish = (m: Map<number, DeptAgg>) => {
      const rows = [...m.values()].map((b) => ({
        ...b,
        department: b.departmentId ? names.get(b.departmentId) || `Department #${b.departmentId}` : 'Unassigned / On Account',
        cashInHand: r2(b.cashInHand), mplus: r2(b.mplus), creditNote: r2(b.creditNote),
      })).sort((a, b) => a.department.localeCompare(b.department));
      const t = rows.reduce((s, x) => ({
        cashInHand: s.cashInHand + x.cashInHand, mplus: s.mplus + x.mplus, creditNote: s.creditNote + x.creditNote,
      }), { cashInHand: 0, mplus: 0, creditNote: 0 });
      return {
        rows,
        totals: { ...t, totalSaleCash: r2(t.cashInHand - t.creditNote) },
      };
    };
    const cashSection = finish(cashSales);
    const creditSection = finish(creditSales);

    // ── Other cash received ─────────────────────────────────────────────
    const otherReceived = otherRows.map((r) => ({
      id: Number(r.id), date: ymd(r.payment_date), type: SOURCE_LABEL[r.source_type as CashSourceType] ?? r.source_type,
      reference: r.source_ref ?? '', receivedFrom: r.receiver_name ?? '', description: r.narration ?? '',
      mode: modeOf(r), amount: r2(Number(r.amount)),
    }));
    const otherCashTotal = r2(otherReceived.filter((o) => o.mode === 'CASH').reduce((s, o) => s + o.amount, 0));

    // ── Expenses ────────────────────────────────────────────────────────
    const parties = await this.cashTxRepo.resolveParties(outs);
    const stiApprovers = await this.repo.stiApprovers(outs.filter((r) => r.source_type === 'SI_EXPENSE').map((r) => Number(r.source_id)));
    const billed = await this.repo.expensesWithBills(outs.filter((r) => r.source_type === 'PURCHASE_EXPENSE').map((r) => Number(r.source_id)));

    const toExpense = (r: CashBookRow) => {
      const hasBill = r.source_type === 'PURCHASE_EXPENSE' && billed.has(Number(r.source_id));
      return {
        id: Number(r.id), date: ymd(r.payment_date),
        type: SOURCE_LABEL[r.source_type as CashSourceType] ?? r.source_type,
        party: parties.get(`${r.source_type}-${r.source_id}`) || r.receiver_name || '',
        description: r.narration ?? '', amount: r2(Number(r.amount)),
        approvedBy: r.source_type === 'SI_EXPENSE' ? stiApprovers.get(Number(r.source_id)) ?? '' : '',
        receiptNo: r.voucher_number || `CT-${r.id}`, hasBill,
      };
    };
    const known = new Set(EXPENSE_GROUPS.flatMap((g) => g.types));
    const groups = [
      ...EXPENSE_GROUPS.map((g) => ({ key: g.key, label: g.label, rows: outs.filter((r) => g.types.includes(r.source_type)).map(toExpense) })),
      { key: 'VOUCHERS', label: 'Through Vouchers', rows: outs.filter((r) => !known.has(r.source_type)).map(toExpense) },
    ].map((g) => ({ ...g, total: r2(g.rows.reduce((s, x) => s + x.amount, 0)) }));

    const allExp = groups.flatMap((g) => g.rows);
    const totalExpenses = r2(allExp.reduce((s, x) => s + x.amount, 0));
    const withBills = r2(allExp.filter((x) => x.hasBill).reduce((s, x) => s + x.amount, 0));

    // ── Cash balance summary (same lines as the petty-cash PDF) ─────────
    const otherCash = r2(otherCashTotal + creditSection.totals.cashInHand - creditSection.totals.creditNote);
    const totalCollected = r2(opening + cashSection.totals.totalSaleCash + otherCash);
    const cashAfterExpenses = r2(totalCollected - totalExpenses);

    return {
      success: true,
      data: {
        range: { fromDate: from, toDate: to },
        cashSales: cashSection,
        creditSales: creditSection,
        otherCashReceived: { rows: otherReceived, total: otherCashTotal },
        expenses: { groups, total: totalExpenses, withBills, withoutBills: r2(totalExpenses - withBills) },
        cashSummary: {
          openingCashBalance: r2(opening),
          netTotalSalesCash: cashSection.totals.totalSaleCash,
          otherCashReceived: otherCash,
          totalCashCollected: totalCollected,
          totalExpenses,
          cashAfterExpenses,
        },
        warnings,
      },
    };
  }
}