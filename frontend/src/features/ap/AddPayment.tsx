// frontend/src/features/ap/AddPayment.tsx
import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../lib/api';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { AppRoute } from '@/types/types';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';

interface SupplierPayment {
  id: number;
  ref: string;
  supplier_name: string;
  currency: string;
  requested_payment_amount: number;
  total_invoice_amount?: number;
  remaining_amount: number;
  remaining_after_request?: number;
  status: string;
  requested_at?: string;
  approved_at?: string;
  sanctioned_amount?: number;
  items: Array<{ invoice_number: string; invoice_total: number; allocated_amount: number }>;
}

const AddPayment: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [payment, setPayment] = useState<SupplierPayment | null>(null);

  // invoice detail cache keyed by invoice_number
  const [invoiceMap, setInvoiceMap] = useState<Record<string, any | null>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Tabs
  const [tab, setTab] = useState<'invoices' | 'supplier' | 'charges' | 'audit'>('invoices');

  // Form
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(todayYmd);
  const [method, setMethod] = useState<string>('Bank');
  const [bankAccount, setBankAccount] = useState<string>('');
  const [utr, setUtr] = useState<string>('');
  const [chequeNo, setChequeNo] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  // Auto-narration
  const [narration, setNarration] = useState<string>('');

  // Currency code mapping
  function getValidCurrencyCode(code: string | undefined) {
    if (!code) return 'INR';
    const map: Record<string, string> = { EURO: 'EUR', RUPEES: 'INR', DOLLAR: 'BIF' };
    return map[code.toUpperCase()] || code.toUpperCase();
  }
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    const fetchPayment = async () => {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        try {
          const res = await api.get(`/ap/supplier-payment/${id}`);
          setPayment(res.data);
        } catch (err) {
          // fallback
          const res = await api.get('/ap/supplier-payment-history');
          const found = res.data.find((p: any) => String(p.id) === String(id));
          if (!found) throw new Error('Payment not found');
          setPayment(found);
        }
      } catch (err: any) {
        console.error(err);
        setError(err?.message || 'Failed to load payment');
      } finally {
        setLoading(false);
      }
    };

    fetchPayment();
  }, [id]);

  useEffect(() => {
    if (!payment) return;
    const sanctioned = (payment as any).sanctioned_amount ?? (payment.status === 'approved' ? payment.requested_payment_amount : 0);
    setAmount(String(sanctioned || payment.remaining_amount || payment.requested_payment_amount || ''));
    setDate(todayYmd());
    // Auto-fetch default bank account (simulate API or use payment data)
    if (payment && payment.items && payment.items.length > 0) {
      // Example: use first item's bank if available, else fallback
      const defaultBank = (payment as any).default_bank_account || (payment as any).bank_account || '';
      setBankAccount(defaultBank);
    }
    // Auto-generate narration
    setNarration(`Being amount paid towards ${payment.supplier_name}`);
  }, [payment]);

  // Memoized totals
  const totals = useMemo(() => {
    if (!payment) return { approved: 0, alreadyPaid: 0, remaining: 0, invoiceCount: 0 };
    // robust requested amount: prefer explicit requested_payment_amount, fallback to sum of invoice totals
    const requested = Number(payment.requested_payment_amount ?? payment.total_invoice_amount ?? (payment.items?.reduce((s, it) => s + Number(it.invoice_total || 0), 0) ?? 0));
    const approved = Number((payment as any).sanctioned_amount ?? (payment.status === 'approved' ? requested : 0));
    const remaining = Number(payment.remaining_amount ?? Math.max(0, requested - (payment.items?.reduce((s, it) => s + Number(it.allocated_amount || 0), 0) ?? 0)));
    // alreadyPaid = approved - remaining (what's been allocated/approved and not yet remaining)
    const alreadyPaid = Math.max(0, approved - remaining);
    const invoiceCount = payment.items?.length ?? 0;
    return { approved, alreadyPaid, remaining, invoiceCount };
  }, [payment]);

  const payingNow = useMemo(() => Number(amount || 0), [amount]);
  const remainingAfter = useMemo(() => {
    // Use DB value if available, otherwise calculate
    if (payment?.remaining_after_request !== undefined) {
      return Number(payment.remaining_after_request);
    }
    return totals.remaining - payingNow;
  }, [payment?.remaining_after_request, totals.remaining, payingNow]);

  const validate = useCallback(() => {
    const errors: Record<string, string> = {};
    const amt = Number(amount || 0);
    if (!amount || amt <= 0) errors.amount = 'Enter a positive amount';
    else if (amt > totals.remaining) errors.amount = 'Amount exceeds remaining balance';
    if (method === 'Cheque' && !chequeNo) errors.chequeNo = 'Enter cheque number';
    if (method === 'Bank' && !bankAccount) errors.bankAccount = 'Enter bank account';
    if (!narration) errors.narration = 'Narration required';
    return errors;
  }, [amount, method, chequeNo, bankAccount, totals.remaining, narration]);

  const errors = useMemo(() => validate(), [validate]);
  const canSubmit = useMemo(() => Object.keys(errors).length === 0, [errors]);

  const toggleExpand = async (invoiceNumber: string) => {
    setExpanded((prev) => ({ ...prev, [invoiceNumber]: !prev[invoiceNumber] }));
    if (!invoiceMap[invoiceNumber]) {
      try {
        const res = await api.get(`/invoice/by-number/${encodeURIComponent(invoiceNumber)}`);
        setInvoiceMap((m) => ({ ...m, [invoiceNumber]: res.data }));
      } catch (err) {
        setInvoiceMap((m) => ({ ...m, [invoiceNumber]: null }));
      }
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!payment) return;
    setSubmitError(null);
    const v = validate();
    if (Object.keys(v).length > 0) {
      setSubmitError('Fix validation errors before submitting');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        supplier_payment_id: payment.id,
        amount: Number(amount),
        payment_date: date || undefined,
        method,
        bank_account: bankAccount || undefined,
        utr: utr || undefined,
        cheque_no: chequeNo || undefined,
        notes: notes || undefined,
        narration: narration || undefined,
      };
      await api.post('/ap/payments', payload);
      navigate(AppRoute.SUPPLIER_PAYMENTS);
    } catch (err: any) {
      console.error(err);
      const msg = err?.response?.data?.detail || err?.message || 'Failed to submit';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center p-3">
      <LoadingSpinner size="large" />
    </div>
  );

  if (error || !payment) return (
    <div className="p-3">
      <div className="text-sm text-red-600">{error || 'Payment not found'}</div>
    </div>
  );

  return (
    <div className="p-3 text-sm">
      {/* Header bar compact */}
      <div className="flex items-center gap-3 p-2 bg-white dark:bg-slate-900 rounded-lg shadow-sm">
        <div className="font-mono font-bold">{payment.ref}</div>
        <div className="text-slate-600">—</div>
        <div className="font-semibold truncate">{payment.supplier_name}</div>
        <div className="ml-auto flex items-center gap-3">
          <div className={`px-2 py-0.5 rounded-full text-xs font-semibold ${payment.status === 'approved' ? 'bg-green-100 text-green-700' : payment.status === 'paid' ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-700'}`}>{payment.status.charAt(0).toUpperCase() + payment.status.slice(1)}</div>
          <div className="text-xs text-slate-500">Approved</div>
          <div className="font-mono font-bold">{formatCurrency(Number((payment as any).sanctioned_amount ?? (payment.status === 'approved' ? payment.requested_payment_amount : 0)), { currencyCode: payment.currency })}</div>
          <div className="text-xs text-slate-500">Remaining</div>
          <div className={`font-mono font-bold ${totals.remaining <= 0 ? 'text-red-600' : ''}`}>{formatCurrency(Number(totals.remaining), { currencyCode: payment.currency })}</div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        {/* Left: invoices + form */}
        <div className="space-y-3">
          {/* Tabs compact */}
          <div className="flex items-center gap-2">
            {['invoices','supplier','charges','audit'].map((t) => (
              <button key={t} onClick={() => setTab(t as any)} className={`text-sm px-3 py-1 rounded ${tab === t ? 'bg-blue-50 text-blue-700' : 'bg-white text-slate-700'} shadow-sm`}>{t.charAt(0).toUpperCase() + t.slice(1)}</button>
            ))}
          </div>

          {tab === 'invoices' && (
            <div className="bg-white dark:bg-slate-900 rounded-lg shadow-sm p-3">
              <div className="grid grid-cols-7 gap-2 text-xs font-semibold border-b pb-2 mb-2">
                <div>Invoice No</div>
                <div>Date</div>
                <div className="text-right">Total</div>
                <div className="text-right">Approved</div>
                <div className="text-right">Paid</div>
                <div className="text-right">Remaining</div>
                <div></div>
              </div>
              <div className="space-y-2">
                {payment.items.map((it) => {
                  const rem = Number(it.invoice_total) - Number(it.allocated_amount || 0);
                  const inv = invoiceMap[it.invoice_number];
                  const isOpen = Boolean(expanded[it.invoice_number]);
                  return (
                    <div key={it.invoice_number} className="border rounded-lg p-2">
                      <div className="grid grid-cols-7 gap-2 items-center">
                        <div className="font-semibold truncate">{it.invoice_number}</div>
                        <div className="text-xs text-slate-500">—</div>
                        <div className="text-right font-mono text-xs">{formatCurrency(Number(it.invoice_total), { currencyCode: payment.currency })}</div>
                        <div className="text-right font-mono text-xs">{formatCurrency(Number(it.allocated_amount || 0), { currencyCode: payment.currency })}</div>
                        <div className="text-right font-mono text-xs">0.00</div>
                        <div className={`text-right font-mono text-xs ${rem <= 0 ? 'text-red-600' : ''}`}>{formatCurrency(Number(rem), { currencyCode: payment.currency })}</div>
                        <button onClick={() => toggleExpand(it.invoice_number)} className="text-xs px-2 py-0.5 rounded bg-slate-50 whitespace-nowrap">{isOpen ? 'Hide' : 'Details'}</button>
                      </div>
                      {isOpen && (
                        <div className="mt-2 bg-slate-50 dark:bg-slate-800 rounded p-2 text-xs">
                          {inv === undefined && <div className="py-2"><LoadingSpinner size="small" /></div>}
                          {inv === null && <div className="text-red-600 py-2">Failed to load invoice</div>}
                          {inv && (
                            <div>
                              <div className="grid grid-cols-3 gap-2 mb-2">
                                <div>Gross: {formatCurrency(Number(inv.amounts?.gross_amount ?? inv.gross_amount ?? 0), { currencyCode: payment.currency })}</div>
                                <div>Tax: {formatCurrency(Number(inv.amounts?.tax_amount ?? inv.tax_amount ?? 0), { currencyCode: payment.currency })}</div>
                                <div>Net: {formatCurrency(Number(inv.amounts?.total_amount ?? inv.net_amount ?? 0), { currencyCode: payment.currency })}</div>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                  <thead className="text-left bg-white">
                                    <tr>
                                      <th className="p-1">#</th>
                                      <th className="p-1">Product</th>
                                      <th className="p-1 text-right">Qty</th>
                                      <th className="p-1 text-right">Unit</th>
                                      <th className="p-1 text-right">Net</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(inv.products || []).map((prod: any, idx: number) => (
                                      <tr key={idx} className="border-t">
                                        <td className="p-1">{idx + 1}</td>
                                        <td className="p-1">{prod.product_name}</td>
                                        <td className="p-1 text-right">{prod.quantity}</td>
                                        <td className="p-1 text-right">{formatCurrency(Number(prod.unit_price ?? prod.price ?? 0), { currencyCode: payment.currency })}</td>
                                        <td className="p-1 text-right">{formatCurrency(Number(prod.net_amount ?? 0), { currencyCode: payment.currency })}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'supplier' && (
            <div className="bg-white dark:bg-slate-900 rounded-lg shadow-sm p-3">
              <div className="text-sm font-semibold">Supplier</div>
              <div className="mt-2 text-xs">
                <div className="font-semibold">{payment.supplier_name}</div>
                <div>Contact / Code: —</div>
              </div>
            </div>
          )}

          {/* Payment Form compact */}
          <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-lg shadow-sm p-3">
            {submitError && <div className="text-xs text-red-600 mb-2">{submitError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-500">Approved Amount (Read-only)</label>
                <input value={amount} type="number" step="0.01" readOnly disabled className="mt-1 w-full p-2 rounded border text-sm bg-slate-100 dark:bg-slate-800 cursor-not-allowed opacity-75" />
                {errors.amount && <div className="text-xs text-red-600 mt-1">{errors.amount}</div>}
              </div>
              <div>
                <label className="text-xs text-slate-500">Date</label>
                <input value={date} onChange={(e) => setDate(e.target.value)} type="date" className="mt-1 w-full p-2 rounded border text-sm" />
              </div>

              <div>
                <label className="text-xs text-slate-500">Method</label>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 w-full p-2 rounded border text-sm">
                  <option>Bank</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                  <option>Online</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-500">Bank Account</label>
                <input value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} className="mt-1 w-full p-2 rounded border text-sm" />
                {errors.bankAccount && <div className="text-xs text-red-600 mt-1">{errors.bankAccount}</div>}
              </div>

              {method === 'Online' && (
                <div>
                  <label className="text-xs text-slate-500">UTR / Txn ID</label>
                  <input value={utr} onChange={(e) => setUtr(e.target.value)} className="mt-1 w-full p-2 rounded border text-sm" />
                </div>
              )}

              {method === 'Cheque' && (
                <div>
                  <label className="text-xs text-slate-500">Cheque No</label>
                  <input value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} className="mt-1 w-full p-2 rounded border text-sm" />
                  {errors.chequeNo && <div className="text-xs text-red-600 mt-1">{errors.chequeNo}</div>}
                </div>
              )}

              <div className="col-span-2">
                <label className="text-xs text-slate-500">Narration</label>
                <textarea value={narration} onChange={(e) => setNarration(e.target.value)} rows={2} className="mt-1 w-full p-2 rounded border text-sm" />
                {errors.narration && <div className="text-xs text-red-600 mt-1">{errors.narration}</div>}
              </div>
              <div className="col-span-2">
                <label className="text-xs text-slate-500">Notes</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 w-full p-2 rounded border text-sm" />
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* Sticky footer actions */}
      <div className="fixed left-0 right-0 bottom-0 bg-white dark:bg-slate-900 border-t p-2 shadow-sm">
        <div className="max-w-7xl mx-auto flex justify-end gap-2">
          <button onClick={() => navigate(AppRoute.SUPPLIER_PAYMENTS)} className="px-3 py-2 rounded text-sm border">Cancel</button>
          <button onClick={() => {/* TODO: save draft endpoint if available */}} className="px-3 py-2 rounded text-sm border">Save Draft</button>
          <button disabled={!canSubmit || submitting} onClick={handleSubmit} className="px-3 py-2 rounded text-sm bg-blue-600 text-white disabled:opacity-60">{submitting ? <LoadingSpinner size="small" /> : 'Submit Payment'}</button>
        </div>
      </div>
    </div>
  );
};

export default AddPayment;
