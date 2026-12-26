import { Injectable, NotFoundException } from '@nestjs/common';
import { SupplierLedgerRepository } from '../repositories/supplier-ledger.repository';
import { CurrenciesService } from '../../currency/services/currencies.service';

const n = (v: any): number => Number(v ?? 0) || 0;
const dateIso = (v: any): string | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const upper = (v: any, fallback = '') => String(v ?? fallback).trim().toUpperCase();

@Injectable()
export class SupplierLedgerService {
  constructor(
    private readonly repository: SupplierLedgerRepository,
    private readonly currenciesService: CurrenciesService,
  ) {}

  async getLedger(supplierKey: number, companyKey?: number) {
    const supplier = await this.repository.getSupplier(supplierKey);
    if (!supplier) throw new NotFoundException(`Supplier ${supplierKey} was not found`);

    const [invoiceRows, paymentRows, fxStates, fxRows, currencies] = await Promise.all([
      this.repository.getInvoices(supplierKey, companyKey),
      this.repository.getPayments(supplierKey, companyKey),
      this.repository.getInvoiceFxStates(supplierKey, companyKey),
      this.repository.getFxRevaluations(supplierKey, companyKey),
      this.currenciesService.getCurrencies(),
    ]);

    const currencyMap = new Map<string, string>();
    for (const c of currencies as any[]) {
      currencyMap.set(String(c.currency_key), upper(c.currency_code));
      currencyMap.set(upper(c.currency_code), upper(c.currency_code));
    }
    const stateMap = new Map<number, any>();
    for (const s of fxStates) stateMap.set(Number(s.source_invoice_id), s);

    const transactions: any[] = [];
    for (const r of invoiceRows) {
      const state = stateMap.get(Number(r.payment_waiting_id));
      const currency = upper(state?.currency_code || currencyMap.get(String(r.currency_key)) || currencyMap.get(String(r.supplier_currency)) || r.supplier_currency || 'BIF');
      const amount = n(state?.total_amount ?? r.total_amount ?? r.amount_need_to_pay);
      const rate = n(state?.invoice_fx_rate ?? state?.exchange_rate) || (currency === 'BIF' ? 1 : null);
      const localAmount = rate == null ? null : Math.round(amount * rate * 100) / 100;
      transactions.push({
        key: `invoice-${r.payment_waiting_id}`, sourceId: Number(r.payment_waiting_id), type: 'Invoice',
        date: dateIso(r.invoice_date), docNo: r.invoice_number || `PWL-${r.payment_waiting_id}`,
        invoiceNo: r.invoice_number, proforma: r.proforma_invoice_number || '',
        particulars: r.remark || 'Purchase invoice', mode: '', bank: '', reference: r.bank_reference_no || '',
        ovpRef: '', ovpDate: dateIso(r.sent_to_bank_date), status: upper(r.approval_status || r.payment_status),
        currency, debit: 0, credit: amount, balance: 0, rate,
        localCurrency: 'BIF', localAmount, posting: state?.status || '', counted: true,
        invoiceFxRate: rate, outstandingAmount: n(state?.outstanding_amount ?? r.amount_need_to_pay),
        partialPaidAmount: n(r.partial_paid_amount), paymentDate: dateIso(r.payment_date),
        category: r.category, againstType: r.against_type, departmentKey: r.department_key,
        approvalStatus: r.approval_status, sendForApproval: r.send_for_approval,
        canHold: r.can_hold, fxBookValue: state?.book_value != null ? n(state.book_value) : localAmount,
        realizedFxTotal: n(state?.realized_fx_total), lastRevaluatedRate: state?.last_revaluated_rate != null ? n(state.last_revaluated_rate) : null,
        lastRevaluatedAt: dateIso(state?.last_revaluated_at),
      });
    }

    for (const p of paymentRows) {
      const state = p.source_payment_waiting_id != null ? stateMap.get(Number(p.source_payment_waiting_id)) : null;
      const currency = upper(p.currency || state?.currency_code || supplier.supplier_currency || 'BIF');
      const localCurrency = upper(p.local_currency || 'BIF');
      const rate = currency === localCurrency ? 1 : (n(p.payment_fx_rate) || n(state?.payment_fx_rate) || n(state?.invoice_fx_rate) || n(state?.exchange_rate) || null);
      const amount = n(p.amount_need_to_pay ?? p.total_amount);
      const localAmount = p.local_amount != null ? n(p.local_amount) : rate == null ? null : Math.round(amount * rate * 100) / 100;
      const status = upper(p.payment_status);
      transactions.push({
        key: `payment-${p.id}`, sourceId: Number(p.id), type: 'Payment',
        date: dateIso(p.confirmed_at || p.created_at || p.updated_at || p.invoice_date),
        docNo: p.receipt_no || `PV-${String(p.id).padStart(6, '0')}`, invoiceNo: p.invoice_number || '', proforma: '',
        particulars: p.remark || `Payment against ${p.invoice_number || 'supplier account'}`,
        mode: p.payment_mode || '', bank: p.bank_name || '',
        reference: p.bank_reference || p.cheque_number || p.dd_number || p.upi_transaction_id || '',
        ovpRef: '', ovpDate: '', status, currency, debit: status === 'PAID' ? amount : 0,
        credit: 0, balance: 0, rate, localCurrency, localAmount, posting: '',
        counted: status === 'PAID', paymentStatus: status, paymentId: Number(p.id),
        sourcePaymentWaitingId: p.source_payment_waiting_id != null ? Number(p.source_payment_waiting_id) : null,
        invoiceFxRate: state?.invoice_fx_rate != null ? n(state.invoice_fx_rate) : null,
        confirmedAt: dateIso(p.confirmed_at), createdBy: p.created_by_name || null,
      });
    }

    // FX revaluation is shown as its own transaction. It changes the local
    // book value, not the foreign-currency payable, so debit/credit stay zero.
    for (const fx of fxRows) {
      const state = stateMap.get(Number(fx.source_invoice_id));
      const currency = upper(state?.currency_code || supplier.supplier_currency || 'BIF');
      transactions.push({
        key: `fx-${fx.id}`, sourceId: Number(fx.id), type: 'FX',
        date: dateIso(fx.revaluation_date || fx.created_at), docNo: `FX-REVAL-${fx.run_id}-${fx.id}`,
        invoiceNo: state?.invoice_number || '', proforma: '',
        particulars: `FX revaluation (${n(fx.old_rate)} → ${n(fx.new_rate)})`, mode: '', bank: '', reference: '',
        ovpRef: '', ovpDate: '', status: upper(fx.run_status), currency,
        debit: 0, credit: 0, balance: 0, rate: n(fx.new_rate),
        localCurrency: 'BIF', localAmount: n(fx.variance), posting: 'POSTED', counted: true,
        fxOldRate: n(fx.old_rate), fxNewRate: n(fx.new_rate), fxForeignAmount: n(fx.foreign_amount),
        fxVariance: n(fx.variance), fxRunId: Number(fx.run_id),
      });
    }

    transactions.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || a.key.localeCompare(b.key));

    const currencyTotals: Record<string, any> = {};
    for (const row of transactions) {
      const c = row.currency;
      currencyTotals[c] ||= { currency: c, opening: 0, billed: 0, paid: 0, pending: 0, outstanding: 0, localBookValue: 0, realizedFx: 0, revaluationVariance: 0 };
      const t = currencyTotals[c];
      if (row.type === 'Invoice') { t.billed += row.credit; t.outstanding += row.outstandingAmount; t.realizedFx += row.realizedFxTotal; }
      if (row.type === 'Payment' && row.counted) t.paid += row.debit;
      if (row.type === 'Payment' && !row.counted && !/REJECT|CANCEL|VOID/.test(row.status)) t.pending += n(row.localAmount != null && row.rate ? row.localAmount / row.rate : row.debit);
      if (row.type === 'FX') t.revaluationVariance += row.localAmount;
      if (row.localAmount != null && row.type === 'Invoice') t.localBookValue += row.localAmount;
    }
    for (const t of Object.values(currencyTotals)) t.outstanding = Math.max(0, t.billed - t.paid);

    return {
      supplier: { id: Number(supplier.supplier_key), name: supplier.supplier_name, category: supplier.supplier_category, defaultCurrency: currencyMap.get(String(supplier.supplier_currency)) || upper(supplier.supplier_currency) },
      companyKey: companyKey ?? null,
      transactionCount: transactions.length,
      transactions,
      currencySummary: Object.values(currencyTotals),
      fxSummary: {
        revaluationCount: fxRows.length,
        realizedFxTotal: fxStates.reduce((sum: number, s: any) => sum + n(s.realized_fx_total), 0),
        revaluationVariance: fxRows.reduce((sum: number, r: any) => sum + n(r.variance), 0),
      },
      calculation: {
        foreignOutstanding: 'Invoice credits less confirmed PAID payment debits, calculated separately for each currency.',
        fxTreatment: 'FX revaluation rows are displayed separately and affect local book value only; they do not change the supplier-currency quantity outstanding.',
        ratePriority: 'Payment snapshot ap_payments.payment_fx_rate, then ap_invoice_state payment_fx_rate, invoice_fx_rate, exchange_rate.',
      },
    };
  }
}
