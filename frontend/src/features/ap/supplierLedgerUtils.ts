// frontend/src/features/ap/supplierLedger.ts
import dayjs from 'dayjs';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import { fetchPurchaseInvoices } from './api/purchaseInvoicesApi';

export interface Entry {
  key: string; date: string; type: 'Invoice' | 'Payment'; docNo: string; invoiceNo: string; proforma: string;
  particulars: string; mode: string; bank: string; reference: string; ovpRef: string; ovpDate: string;
  status: string; currency: string; debit: number; credit: number; balance: number;
  rate: number | null; localCurrency: string; localAmount: number | null;
  posting: string; counted: boolean; // counted = affects the balance
}

const ymd = (v: any) => (v && dayjs(v).isValid() ? dayjs(v).format('YYYY-MM-DD') : '');
export const dmy = (v: string) => (v ? dayjs(v).format('DD/MM/YYYY') : '');
const words = (v: any) => String(v ?? '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export async function loadLedger(supplierId: number, supplierName: string, companyKey?: number): Promise<Entry[]> {
  const [inv, pay] = await Promise.all([
    fetchPurchaseInvoices({ companyKey, supplierIds: [supplierId], category: 'all', postingStatus: null,
      paymentStatuses: [], search: '', dateRange: null, page: 1, pageSize: 5000 }),
    api.get('/ap/supplier-payments'),
  ]);
  if (inv.total > inv.rows.length) throw new Error('Too many invoices to build a complete ledger.');

  // One credit per invoice: several payment requests can share the same invoice.
  const invoices = new Map<string, Entry>();
  for (const r of inv.rows) {
    const id = `${r.invoiceNumber}|${r.currency}`;
    if (invoices.has(id)) continue;
    invoices.set(id, {
      key: `i-${r.id}`, date: ymd(r.invoiceDate), type: 'Invoice', docNo: r.invoiceNumber, invoiceNo: r.invoiceNumber,
      proforma: r.proformaInvoiceNumber ?? '', particulars: r.remark || 'Purchase invoice', mode: '',
      bank: r.bankName ?? '', reference: '', ovpRef: '', ovpDate: '', status: words(r.paymentStatus),
      currency: r.currency, debit: 0, credit: r.commercialInvoiceAmount || r.totalAmount, balance: 0,
      rate: null, localCurrency: '', localAmount: null, posting: words(r.postingStatus), counted: true,
    });
  }

  // The payment list has no supplier id: match by name, then confirm with the detail call.
  const mine = (pay.data || []).filter((p: any) => p.supplier_name === supplierName);
  const payments: Entry[] = [];
  for (let i = 0; i < mine.length; i += 6) {
    const batch = mine.slice(i, i + 6);
    const details = await Promise.all(batch.map((p: any) => api.get(`/ap/supplier-payments/${p.id}`)));
    details.forEach(({ data: d }, n) => {
      if (Number(d.supplierKey) !== supplierId) return;
      const p = batch[n];
      const status = String(d.paymentStatus ?? '').toUpperCase();
      payments.push({
        key: `p-${p.id}`, date: ymd(d.confirmedAt || d.paymentDate), type: 'Payment',
        docNo: d.voucherNumber ?? `#${p.id}`, invoiceNo: d.invoiceNumber ?? '', proforma: '',
        particulars: d.rejectionReason ? `Rejected: ${d.rejectionReason}` : d.remark || `Payment against ${d.invoiceNumber}`,
        mode: words(d.paymentMode), bank: d.bank?.bankName ?? p.bank_name ?? '',
        reference: d.paymentDetails?.bankReference || d.paymentDetails?.chequeNumber || d.paymentDetails?.upiTransactionId || '',
        ovpRef: d.ovpReferenceNo ?? '', ovpDate: ymd(d.ovpSentDate), status: words(status),
        currency: d.currency, debit: Number(d.amount || 0), credit: 0, balance: 0,
        rate: d.exchangeRate ?? null, localCurrency: d.localCurrency ?? '', localAmount: d.localAmount ?? null,
        posting: '', counted: status === 'PAID',
      });
    });
  }
  return [...invoices.values(), ...payments];
}

/** Running balance per currency; rows before `from` become the opening balance. Positive = payable. */
export function buildSections(all: Entry[], from: string, to: string, showPending: boolean) {
  const rejected = (e: Entry) => /reject|cancel|void/i.test(e.status);
  return [...new Set(all.map((e) => e.currency))].sort().map((currency) => {
    let balance = 0, opening = 0, debit = 0, credit = 0, pending = 0;
    const rows: Entry[] = [];
    all.filter((e) => e.currency === currency)
      .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type))
      .forEach((e) => {
        if (to && e.date > to) return;
        if (e.counted) balance += e.credit - e.debit;
        if (from && e.date < from) { opening = balance; return; }
        if (e.counted) { debit += e.debit; credit += e.credit; }
        else if (!rejected(e)) pending += e.debit;
        if (e.counted || showPending) rows.push({ ...e, balance });
      });
    return { currency, rows, opening, debit, credit, pending, closing: balance };
  }).filter((s) => s.rows.length || s.opening);
}
export type Section = ReturnType<typeof buildSections>[number];

export const money = (n: number, ccy: string) => formatCurrency(n, { currencyCode: ccy });
export const balanceText = (n: number, ccy: string) =>
  `${money(Math.abs(n), ccy)} ${n > 0.005 ? 'Cr' : n < -0.005 ? 'Dr' : ''}`.trim();

export interface Column {
  key: keyof Entry; title: string; width: number; num?: boolean;
  internal?: boolean; // never part of the supplier copy
  extra?: boolean; // hidden by default
}
export const COLUMNS: Column[] = [
  { key: 'date', title: 'Date', width: 92 },
  { key: 'type', title: 'Type', width: 80 },
  { key: 'docNo', title: 'Document no.', width: 140 },
  { key: 'invoiceNo', title: 'Invoice no.', width: 120 },
  { key: 'proforma', title: 'Proforma no.', width: 120, extra: true },
  { key: 'particulars', title: 'Particulars', width: 220 },
  { key: 'mode', title: 'Payment mode', width: 110, extra: true },
  { key: 'bank', title: 'Bank', width: 140, extra: true },
  { key: 'reference', title: 'Bank / cheque ref.', width: 130 },
  { key: 'ovpRef', title: 'OVP ref.', width: 110, extra: true },
  { key: 'ovpDate', title: 'Sent to bank', width: 100, extra: true },
  { key: 'status', title: 'Status', width: 120, internal: true },
  { key: 'posting', title: 'Posting', width: 90, internal: true, extra: true },
  { key: 'debit', title: 'Debit (paid)', width: 125, num: true },
  { key: 'credit', title: 'Credit (billed)', width: 125, num: true },
  { key: 'balance', title: 'Balance', width: 140, num: true },
  { key: 'rate', title: 'FX rate', width: 90, num: true, internal: true, extra: true },
  { key: 'localAmount', title: 'Local amount', width: 130, num: true, internal: true, extra: true },
];

export function cellText(e: Entry, c: Column): string {
  const v = e[c.key];
  if (c.key === 'date' || c.key === 'ovpDate') return dmy(v as string);
  if (c.key === 'balance') return balanceText(e.balance, e.currency);
  if (c.key === 'debit' || c.key === 'credit') return v ? money(v as number, e.currency) : '';
  if (c.key === 'localAmount') return v != null ? money(v as number, e.localCurrency) : '';
  return String(v ?? '');
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export interface PrintOptions { supplier: string; company: string; period: string; landscape: boolean; note: string; }

export function printHtml(sections: Section[], cols: Column[], o: PrintOptions) {
  const cell = (c: Column, text: string, tag = 'td') => `<${tag} class="${c.num ? 'n' : ''}">${esc(text)}</${tag}>`;
  const tables = sections.map((s) => `
  <h2>${esc(s.currency)} account</h2>
  <div class="sum">${[['Opening balance', balanceText(s.opening, s.currency)], ['Billed', money(s.credit, s.currency)],
    ['Paid', money(s.debit, s.currency)], ['Closing balance', balanceText(s.closing, s.currency)]]
    .map(([l, v]) => `<div><span>${l}</span><b>${esc(v)}</b></div>`).join('')}</div>
  <table><thead><tr>${cols.map((c) => cell(c, c.title, 'th')).join('')}</tr></thead>
  <tbody>${s.rows.map((r) => `<tr class="${r.counted ? '' : 'p'}">${cols.map((c) =>
    cell(c, cellText(r, c) + (!r.counted && c.key === 'particulars' ? ' (not yet settled)' : ''))).join('')}</tr>`).join('')}
  </tbody></table>`).join('');

  return `<!doctype html><meta charset="utf-8"><title>Ledger - ${esc(o.supplier)}</title><style>
  @page{size:A4 ${o.landscape ? 'landscape' : 'portrait'};margin:10mm}
  body{font:${cols.length > 9 ? 8 : 9.5}px Arial,sans-serif;color:#111;margin:0;-webkit-print-color-adjust:exact}
  header{display:flex;justify-content:space-between;border-bottom:2px solid #0f3d5e;padding-bottom:6px}
  h1{font-size:16px;margin:0;color:#0f3d5e} h2{font-size:11px;margin:12px 0 4px}
  .sum{display:flex;border:1px solid #bbb;margin-bottom:4px}.sum div{flex:1;padding:4px 8px;border-right:1px solid #ddd}
  .sum span{display:block;color:#555}.sum b{font-size:11px}
  table{width:100%;border-collapse:collapse} thead{display:table-header-group} tr{break-inside:avoid}
  th{background:#e8eef3;text-align:left} th,td{border:1px solid #bbb;padding:3px 4px;vertical-align:top;overflow-wrap:anywhere}
  .n{text-align:right;white-space:nowrap}.p td{color:#777;font-style:italic}
  footer{margin-top:16px;break-inside:avoid}.sign{display:flex;gap:40px;margin-top:36px}
  .sign div{flex:1;border-top:1px solid #333;padding-top:3px}
  </style>
  <header><div><h1>${esc(o.company)}</h1>13, Rue de la Victoire, B.P. 2491 Bujumbura, Burundi<br>NIF 4000008291</div>
  <div style="text-align:right"><h1>Supplier ledger</h1><b>${esc(o.supplier)}</b><br>${esc(o.period)}<br>Printed ${dayjs().format('DD/MM/YYYY')}</div></header>
  ${tables}
  <footer>${esc(o.note)}<br>Cr = amount payable to the supplier. Dr = advance held by the supplier.
  <div class="sign"><div>Prepared by</div><div>Authorised signatory</div><div>Supplier confirmation (stamp and date)</div></div></footer>`;
}

export function printLedger(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const w = frame.contentWindow!;
  w.document.write(html);
  w.document.close();
  w.onafterprint = () => frame.remove();
  setTimeout(() => { w.focus(); w.print(); }, 200);
}

export function exportCsv(sections: Section[], cols: Column[], name: string) {
  const q = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const lines = [['Currency', ...cols.map((c) => c.title)],
    ...sections.flatMap((s) => s.rows.map((r) => [s.currency, ...cols.map((c) => cellText(r, c))]))];
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.map((l) => l.map(q).join(',')).join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `ledger-${name.replace(/\W+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}