// frontend/src/features/ar/ReceivePaymentModalFinal.tsx

import { useState, useEffect, useMemo, useRef } from 'react';
import { X, ChevronDown, ChevronUp, AlertCircle, Search, Trash2, Loader2 } from 'lucide-react';
import { ARCustomer } from '../../types/ar.types';
import { formatCurrency } from '../../lib/ar-utils';
import api from '@/lib/api';
import toast from 'react-hot-toast';

type PaymentType = 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';

interface InvoiceOption {
  id: string;
  invoiceStateId?: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  outstanding: number;
}

interface PaymentMode {
  id: number;
  name: string;
  ledger_account_id?: number | null;
  ledger_account?: {
    id: number;
    code: string;
    name: string;
  } | null;
}

interface MappedBank {
  bank_id: number;
  bank_name: string;
  swift_code?: string;
  ledger_account_id: number;
  ledger_code?: string;
  ledger_name?: string;
}

interface Props {
  customer: ARCustomer | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ReceivePaymentModalFinal: React.FC<Props> = ({
  customer,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [paymentType, setPaymentType] = useState<PaymentType>('AGAINST_INVOICE');
  const [amountReceived, setAmountReceived] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState<string>('');
  const [bankName, setBankName] = useState('');
  const [bankId, setBankId] = useState<number | null>(null);
  const [selectedLedgerCode, setSelectedLedgerCode] = useState('');
  const [selectedLedgerName, setSelectedLedgerName] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [upiId, setUpiId] = useState('');
  const [remarks, setRemarks] = useState('');

  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [applied, setApplied] = useState<Record<string, number>>({});

  const [mappedBanks, setMappedBanks] = useState<MappedBank[]>([]);
  const [banksLoading, setBanksLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [modesLoading, setModesLoading] = useState(false);
  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPreview, setShowPreview] = useState(true);

  // Dropdown search & positioning
  const [dropdownSearch, setDropdownSearch] = useState('');
  const [showInvoiceDropdown, setShowInvoiceDropdown] = useState(false);
  const invoiceButtonRef = useRef<HTMLButtonElement | null>(null);
  const invoiceDropdownRef = useRef<HTMLDivElement | null>(null);
  const [invoiceDropdownStyle, setInvoiceDropdownStyle] = useState<React.CSSProperties | null>(null);

  // Payment mode classification helpers
  const modeLower = paymentMode.toLowerCase().trim();

  const isCash = modeLower === 'cash' || modeLower === 'by cash';
  const isCheque = modeLower.includes('cheque') || modeLower === 'check';
  const isDD = modeLower.includes('demand draft') || modeLower === 'dd';
  const isUPI = modeLower === 'upi' || modeLower.includes('upi');
  const isBankTransfer =
    modeLower === 'bank transfer' ||
    modeLower === 'neft' ||
    modeLower === 'rtgs' ||
    modeLower === 'imps' ||
    modeLower.includes('transfer');

  // ────────────────────────────────────────────────────────────────
  // Fetch payment modes + mapped banks once when modal opens
  // ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    const fetchPaymentModes = async () => {
      setModesLoading(true);
      try {
        const res = await api.get('/payment-modes');
        const modes: PaymentMode[] = res.data || [];
        setPaymentModes(modes);

        if (modes.length > 0 && !paymentMode) {
          setPaymentMode(modes[0].name);
        }
      } catch (err: any) {
        console.error('Failed to load payment modes:', err);
        toast.error('Failed to load payment modes. Please try again.');
      } finally {
        setModesLoading(false);
      }
    };

    const fetchMappedBanks = async () => {
      setBanksLoading(true);
      try {
        const res = await api.get('/ar/banks/mapped');
        const banksData: MappedBank[] = res.data || [];
        setMappedBanks(banksData);

        if (banksData.length > 0) {
          const first = banksData[0];
          setBankName(first.bank_name);
          setBankId(first.bank_id);
          setSelectedLedgerCode(first.ledger_code || '');
          setSelectedLedgerName(first.ledger_name || '');
        }
      } catch (err: any) {
        console.error('Failed to load mapped banks:', err);
        toast.error('Could not load available bank accounts.');
      } finally {
        setBanksLoading(false);
      }
    };

    fetchPaymentModes();
    fetchMappedBanks();
  }, [isOpen]);

  // ────────────────────────────────────────────────────────────────
  // When payment mode changes → decide debit source & bank visibility
  // ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!paymentMode || !paymentModes.length) {
      setSelectedLedgerCode('');
      setSelectedLedgerName('');
      setBankName('');
      setBankId(null);
      return;
    }

    const selectedMode = paymentModes.find((m) => m.name === paymentMode);
    if (!selectedMode) return;

    // Show bank dropdown for non-cash modes (ignore hasDirectLedger for these)
    const needsBankSelection = isUPI || isCheque || isDD || isBankTransfer;

    if (needsBankSelection) {
      // Always allow bank selection for these modes
      // Prefer selected bank ledger if chosen
      if (bankId && mappedBanks.length > 0) {
        const selectedBank = mappedBanks.find((b) => b.bank_id === bankId);
        if (selectedBank) {
          setSelectedLedgerCode(selectedBank.ledger_code || '');
          setSelectedLedgerName(selectedBank.ledger_name || '');
        }
      } else if (mappedBanks.length > 0 && !bankId) {
        // Auto-select first bank
        const first = mappedBanks[0];
        setBankName(first.bank_name);
        setBankId(first.bank_id);
        setSelectedLedgerCode(first.ledger_code || '');
        setSelectedLedgerName(first.ledger_name || '');
      }
    } else {
      // For modes like Cash or direct-ledger-only modes
      if (selectedMode.ledger_account) {
        setSelectedLedgerCode(selectedMode.ledger_account.code || 'N/A');
        setSelectedLedgerName(selectedMode.ledger_account.name || 'Direct Ledger');
      }
      setBankName('');
      setBankId(null);
    }
  }, [paymentMode, paymentModes, mappedBanks, bankId, isUPI, isCheque, isDD, isBankTransfer]);

  // ────────────────────────────────────────────────────────────────
  // Load invoices
  // ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen || !customer?.id) return;
    let mounted = true;

    const loadInvoices = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/ar/customers/${customer.id}`);
        const invs = (res.data?.invoices || [])
          .filter((i: any) => Number(i.outstanding_amount || 0) > 0)
          .map((i: any) => {
            const displayNo = i.invoice_no || i.sales_inv_no || 'N/A';
            const idValue = displayNo !== 'N/A' ? displayNo : String(i.sales_inv_id || i.source_invoice_id || '');

            return {
              id: idValue,
              invoiceStateId: String(i.invoice_state_id || ''),
              invoiceNo: displayNo,
              invoiceDate: i.invoice_date || 'N/A',
              dueDate: i.due_date || 'N/A',
              outstanding: Number(i.outstanding_amount || 0),
            };
          });

        if (mounted) {
          setInvoices(invs);
          setPaymentType(invs.length > 0 ? 'AGAINST_INVOICE' : 'ON_ACCOUNT');
        }
      } catch (err: any) {
        console.error('Failed to load invoices:', err);
        if (mounted) {
          const msg = err.response?.data?.detail || 'Failed to load customer invoices';
          toast.error(msg);
          setErrors({ load: msg });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadInvoices();
    return () => { mounted = false; };
  }, [isOpen, customer?.id]);

  // ────────────────────────────────────────────────────────────────
  // Invoice multi-select dropdown positioning (unchanged)
  // ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!showInvoiceDropdown) return;

    const updatePosition = () => {
      if (!invoiceButtonRef.current) return;
      const rect = invoiceButtonRef.current.getBoundingClientRect();
      setInvoiceDropdownStyle({
        position: 'fixed',
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
        zIndex: 80,
      });
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        invoiceButtonRef.current?.contains(target) ||
        invoiceDropdownRef.current?.contains(target)
      ) {
        return;
      }
      setShowInvoiceDropdown(false);
    };

    updatePosition();
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [showInvoiceDropdown]);

  // ────────────────────────────────────────────────────────────────
  // Invoice allocation logic (unchanged)
  // ────────────────────────────────────────────────────────────────
  const totalApplied = useMemo(
    () => selectedIds.reduce((sum, id) => sum + (applied[id] || 0), 0),
    [selectedIds, applied]
  );

  const unallocated = useMemo(
    () => Math.max(0, Number(amountReceived || 0) - totalApplied),
    [amountReceived, totalApplied]
  );

  const filteredInvoices = useMemo(() => {
    if (!dropdownSearch.trim()) return invoices;
    const term = dropdownSearch.toLowerCase();
    return invoices.filter(
      (inv) =>
        inv.invoiceNo.toLowerCase().includes(term) ||
        inv.dueDate.includes(term) ||
        formatCurrency(inv.outstanding).includes(term)
    );
  }, [invoices, dropdownSearch]);

  const allocateSequential = (ids: string[], totalAmount: number) => {
    const getTime = (s?: string) => (s ? new Date(s).getTime() : 0);

    const sorted = [...new Set(ids)].sort((a, b) => {
      const ai = invoices.find((i) => i.id === a);
      const bi = invoices.find((i) => i.id === b);
      return getTime(ai?.dueDate || ai?.invoiceDate) - getTime(bi?.dueDate || bi?.invoiceDate);
    });

    let remaining = totalAmount;
    const allocations: Record<string, number> = {};

    for (const id of sorted) {
      const inv = invoices.find((i) => i.id === id);
      if (!inv) continue;
      const allocAmt = Math.min(inv.outstanding, remaining);
      if (allocAmt > 0) {
        allocations[id] = allocAmt;
        remaining -= allocAmt;
      }
    }

    return { allocations, remaining };
  };

  const addSelectedInvoices = (idsToAdd: string[]) => {
    setSelectedIds((prev) => [...new Set([...prev, ...idsToAdd])]);

    if (Number(amountReceived) > 0) {
      const { allocations } = allocateSequential(selectedIds, Number(amountReceived));
      setApplied((prev) => ({ ...prev, ...allocations }));
    }

    setDropdownSearch('');
    setErrors((prev) => {
      const next = { ...prev };
      delete next.invoices;
      return next;
    });
  };

  const toggleInvoiceSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const updateAppliedAmount = (id: string, value: string) => {
    const num = Number(value);
    if (isNaN(num) || num < 0) return;

    const inv = invoices.find((i) => i.id === id);
    if (!inv) return;

    const capped = Math.min(num, inv.outstanding);
    const otherSum = selectedIds.reduce(
      (s, sid) => (sid === id ? s : s + (applied[sid] || 0)),
      0
    );
    const received = Number(amountReceived) || 0;

    const finalAmt = Math.max(0, Math.min(capped, received - otherSum));

    setApplied((prev) => ({ ...prev, [id]: finalAmt }));
  };

  useEffect(() => {
    const received = Number(amountReceived) || 0;
    if (received <= 0 || selectedIds.length === 0) {
      setApplied({});
      return;
    }

    const { allocations } = allocateSequential(selectedIds, received);
    setApplied((prev) => {
      if (JSON.stringify(prev) === JSON.stringify(allocations)) return prev;
      return allocations;
    });
  }, [amountReceived, selectedIds]);

  const clearInvoiceSelection = () => {
    setSelectedIds([]);
    setApplied({});
  };

  // ────────────────────────────────────────────────────────────────
  // Form Validation – require bank for non-cash modes
  // ────────────────────────────────────────────────────────────────
  const validateForm = () => {
    const errs: Record<string, string> = {};
    const amt = Number(amountReceived) || 0;

    if (!paymentDate) errs.date = 'Date is required';
    if (amt <= 0) errs.amount = 'Amount must be greater than 0';
    if (!paymentMode) errs.mode = 'Payment mode is required';

    // Require bank/reference for non-cash modes
    if (!isCash && (isUPI || isCheque || isDD || isBankTransfer)) {
      if (!referenceNo.trim()) {
        errs.reference = isCheque
          ? 'Cheque number is required'
          : isDD
          ? 'DD number is required'
          : isUPI
          ? 'UPI Transaction ID is required'
          : 'UTR / Reference number is required';
      }

      if (!bankName.trim()) {
        errs.bank = 'Bank account is required for this payment mode';
      }

      if (isCheque && !chequeDate) {
        errs.chequeDate = 'Cheque date is required';
      }

      if (isUPI && !upiId.trim()) {
        errs.upi = 'UPI ID is required';
      }
    }

    if (paymentType === 'AGAINST_INVOICE') {
      if (selectedIds.length === 0) errs.invoices = 'Select at least one invoice';
      let sum = 0;
      selectedIds.forEach((id) => {
        const val = applied[id] || 0;
        sum += val;
        if (val > (invoices.find((i) => i.id === id)?.outstanding || 0)) {
          errs[`app_${id}`] = 'Amount exceeds invoice outstanding';
        }
      });
      if (sum <= 0 && selectedIds.length > 0) errs.invoices = 'Total applied amount must be greater than 0';
      if (sum > amt) errs.amount = 'Applied amount exceeds received amount';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ────────────────────────────────────────────────────────────────
  // Submit receipt – send bank_id always when selected
  // ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm() || !customer) return;

    const normalizedMode = paymentMode
      .toUpperCase()
      .replace(/^BY\s+/i, '')
      .replace(/\s+/g, '');

    const payload: any = {
      client_id: customer.id,
      company_key: 'ABC',
      receipt_date: paymentDate,
      receipt_amount: Number(amountReceived),
      receipt_mode: normalizedMode || 'BANK',
      bank_reference: referenceNo.trim() || undefined,
      bank_id: bankId || undefined, // send if any bank selected
      payment_type: paymentType,
      invoice_ids: paymentType === 'AGAINST_INVOICE' ? selectedIds : undefined,
      created_by: 'prasad@example.com',
      remarks: remarks.trim() || undefined,
    };

    if (isCheque) {
      payload.cheque_number = referenceNo.trim();
      payload.cheque_date = chequeDate || undefined;
      payload.bank_name = bankName.trim();
    } else if (isDD) {
      payload.dd_number = referenceNo.trim();
      payload.bank_name = bankName.trim();
    } else if (isUPI) {
      payload.upi_id = upiId.trim();
      payload.transaction_id = referenceNo.trim();
    } else if (isBankTransfer) {
      payload.bank_name = bankName.trim();
      payload.transaction_id = referenceNo.trim();
    }

    setSubmitting(true);
    const toastId = toast.loading('Recording payment...');

    try {
      const res = await api.post('/ar/receipts', payload);
      toast.success(`Payment recorded! Receipt No: ${res.data.receipt_no}`, { id: toastId });
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Failed to record payment';
      toast.error(msg, { id: toastId });
      setErrors({ submit: msg });
    } finally {
      setSubmitting(false);
    }
  };

  // ────────────────────────────────────────────────────────────────
  // Render – full UI with bank dropdown for non-cash modes
  // ────────────────────────────────────────────────────────────────
  if (!isOpen || !customer) return null;

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
        <div className="bg-white px-8 py-6 rounded-xl shadow-2xl text-gray-600 flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading data...
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b bg-gray-50 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Record Receipt</h2>
            <p className="text-xs text-gray-600 mt-0.5 truncate max-w-md">
              {customer.name} • Outstanding: {formatCurrency(customer.totalOutstanding || 0)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-gray-200 rounded-full transition"
          >
            <X size={20} className="text-gray-600" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 text-sm">
          {/* Payment Type Tabs */}
          <div className="mb-5">
            <div className="flex gap-1.5 bg-gray-100 p-1 rounded-lg">
              {(['AGAINST_INVOICE', 'ON_ACCOUNT', 'ADVANCE'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setPaymentType(t);
                    if (t !== 'AGAINST_INVOICE') {
                      setSelectedIds([]);
                      setApplied({});
                    }
                  }}
                  className={`flex-1 py-2 text-sm font-medium rounded transition ${
                    paymentType === t
                      ? 'bg-white shadow text-blue-700'
                      : 'text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {t === 'AGAINST_INVOICE'
                    ? 'Against Invoice'
                    : t === 'ON_ACCOUNT'
                    ? 'On Account'
                    : 'Advance'}
                </button>
              ))}
            </div>
          </div>

          {/* Core fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-4 mb-6">
            {/* Date */}
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Date *</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                  errors.date ? 'border-red-400' : 'border-gray-300'
                }`}
              />
              {errors.date && <p className="text-red-600 text-xs mt-1">{errors.date}</p>}
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Received Amount *</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">₹</span>
                <input
                  type="number"
                  step="0.01"
                  value={amountReceived}
                  onChange={(e) => {
                    setAmountReceived(e.target.value);
                    setErrors((p) => ({ ...p, amount: undefined }));
                  }}
                  className={`w-full pl-8 pr-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                    errors.amount ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
              </div>
              {errors.amount && <p className="text-red-600 text-xs mt-1">{errors.amount}</p>}
            </div>

            {/* Payment Mode – only name */}
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Mode *</label>
              <div className="relative">
                <select
                  value={paymentMode}
                  onChange={(e) => {
                    setPaymentMode(e.target.value);
                    setErrors((p) => ({
                      ...p,
                      mode: undefined,
                      reference: undefined,
                      chequeDate: undefined,
                      upi: undefined,
                      bank: undefined,
                    }));
                  }}
                  disabled={modesLoading || paymentModes.length === 0}
                  className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                    errors.mode ? 'border-red-400' : 'border-gray-300'
                  } ${modesLoading ? 'bg-gray-100 cursor-wait' : ''}`}
                >
                  <option value="">Select payment mode</option>
                  {paymentModes.map((mode) => (
                    <option key={mode.id} value={mode.name}>
                      {mode.name}
                    </option>
                  ))}
                </select>

                {modesLoading && (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-gray-500" />
                )}
              </div>
              {errors.mode && <p className="text-red-600 text-xs mt-1">{errors.mode}</p>}
              {paymentModes.length === 0 && !modesLoading && (
                <p className="text-amber-600 text-xs mt-1">
                  No payment modes configured. Contact admin.
                </p>
              )}
            </div>

            {/* Bank selection – shown for non-cash modes */}
            {!isCash && (isUPI || isCheque || isDD || isBankTransfer) && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  {isCheque ? 'Cheque Bank' : isDD ? 'Issuing Bank' : isUPI ? 'UPI Linked Bank' : 'Bank Account'} *
                </label>
                <div className="relative">
                  <select
                    value={bankName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBankName(val);

                      const selected = mappedBanks.find((b) => b.bank_name === val);
                      if (selected) {
                        setBankId(selected.bank_id);
                        setSelectedLedgerCode(selected.ledger_code || '');
                        setSelectedLedgerName(selected.ledger_name || '');
                      } else {
                        setBankId(null);
                        setSelectedLedgerCode('');
                        setSelectedLedgerName('');
                      }

                      setErrors((p) => ({ ...p, bank: undefined }));
                    }}
                    disabled={banksLoading || mappedBanks.length === 0}
                    className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                      errors.bank ? 'border-red-400' : 'border-gray-300'
                    } ${banksLoading ? 'bg-gray-100 cursor-wait' : ''}`}
                  >
                    <option value="">Select bank account</option>
                    {mappedBanks.map((b) => (
                      <option key={b.bank_id} value={b.bank_name}>
                        {b.bank_name}
                        {b.ledger_code && ` — ${b.ledger_code}`}
                      </option>
                    ))}
                  </select>

                  {banksLoading && (
                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-gray-500" />
                  )}
                </div>
                {errors.bank && <p className="text-red-600 text-xs mt-1">{errors.bank}</p>}
                {mappedBanks.length === 0 && !banksLoading && paymentMode && (
                  <p className="text-amber-600 text-xs mt-1">
                    No bank accounts mapped to ledger. Contact admin.
                  </p>
                )}
              </div>
            )}

            {/* Mode-specific fields */}
            {isCheque && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Cheque Date *
                </label>
                <input
                  type="date"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                    errors.chequeDate ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
                {errors.chequeDate && <p className="text-red-600 text-xs mt-1">{errors.chequeDate}</p>}
              </div>
            )}

            {isUPI && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  UPI ID *
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="example@upi"
                  className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                    errors.upi ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
                {errors.upi && <p className="text-red-600 text-xs mt-1">{errors.upi}</p>}
              </div>
            )}

            {/* Reference number */}
            {!isCash && (
              <div className={isCheque || isDD ? 'lg:col-span-2' : ''}>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  {isCheque
                    ? 'Cheque No *'
                    : isDD
                    ? 'DD No *'
                    : isUPI
                    ? 'Transaction ID *'
                    : 'UTR / Ref No *'}
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder={
                    isCheque
                      ? 'Cheque number'
                      : isDD
                      ? 'Demand Draft number'
                      : isUPI
                      ? 'UPI transaction ref'
                      : 'UTR number'
                  }
                  className={`w-full px-3 py-2 border rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 ${
                    errors.reference ? 'border-red-400' : 'border-gray-300'
                  }`}
                />
                {errors.reference && <p className="text-red-600 text-xs mt-1">{errors.reference}</p>}
              </div>
            )}
          </div>

          {/* Remarks */}
          <div className="mb-6">
            <label className="block text-xs font-medium text-gray-700 mb-1">Narration</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              placeholder="NEFT received – partial settlement..."
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
            />
          </div>

          {/* Apply to Invoices Section */}
          {paymentType === 'AGAINST_INVOICE' && (
            <div className="mb-6 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-gray-50 px-4 py-3 font-medium text-sm border-b flex items-center justify-between">
                <span>Apply to Invoices</span>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={clearInvoiceSelection}
                    className="text-xs text-red-600 hover:text-red-800 flex items-center gap-1"
                  >
                    <Trash2 size={14} /> Clear All
                  </button>
                )}
              </div>

              <div className="p-3 border-b bg-white">
                <div className="flex gap-3 items-end">
                  <div className="flex-1 relative">
                    <Search
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                      size={14}
                    />
                    <input
                      type="text"
                      value={dropdownSearch}
                      onChange={(e) => setDropdownSearch(e.target.value)}
                      placeholder="Search invoice no, date, amount..."
                      className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div className="relative min-w-[320px]">
                    <button
                      ref={invoiceButtonRef}
                      type="button"
                      onClick={() => setShowInvoiceDropdown((p) => !p)}
                      className="w-full text-left px-3 py-2 border border-gray-300 rounded-md bg-white text-sm flex items-center justify-between hover:border-blue-400"
                    >
                      <span className="truncate">
                        {selectedIds.length > 0
                          ? `${selectedIds.length} invoice${selectedIds.length > 1 ? 's' : ''} selected`
                          : 'Select invoices...'}
                      </span>
                      <ChevronDown size={14} />
                    </button>

                    {showInvoiceDropdown && (
                      <div
                        ref={invoiceDropdownRef}
                        style={invoiceDropdownStyle || undefined}
                        className="absolute mt-1 max-h-60 overflow-y-auto border border-gray-200 bg-white rounded-lg shadow-xl z-50 w-full"
                      >
                        {errors.invoices && (
                          <div className="p-2.5 text-sm text-red-600 flex items-center gap-2 border-b bg-red-50">
                            <AlertCircle size={14} />
                            {errors.invoices}
                          </div>
                        )}

                        {filteredInvoices.length === 0 ? (
                          <div className="p-4 text-sm text-gray-500 text-center">
                            No matching invoices found
                          </div>
                        ) : (
                          filteredInvoices.map((inv) => {
                            const isSelected = selectedIds.includes(inv.id);
                            return (
                              <label
                                key={inv.id}
                                onClick={(e) => {
                                  e.preventDefault();
                                  toggleInvoiceSelection(inv.id);
                                  if (!isSelected) setShowInvoiceDropdown(false);
                                }}
                                className={`flex items-start gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-gray-50 ${
                                  isSelected ? 'bg-blue-50' : ''
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  readOnly
                                  className="mt-0.5 h-4 w-4 text-blue-600 rounded pointer-events-none"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="font-medium truncate">{inv.invoiceNo}</div>
                                  <div className="text-xs text-gray-500 mt-0.5">
                                    Due {inv.dueDate} • ₹{formatCurrency(inv.outstanding)}
                                  </div>
                                </div>
                              </label>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
                {selectedIds.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 text-sm italic">
                    No invoices selected yet
                  </div>
                ) : (
                  selectedIds.map((id) => {
                    const inv = invoices.find((i) => i.id === id);
                    if (!inv) return null;
                    const appAmt = applied[id] || 0;

                    return (
                      <div
                        key={id}
                        className="px-4 py-3 flex items-center gap-4 hover:bg-gray-50"
                      >
                        <input
                          type="checkbox"
                          checked={true}
                          onChange={() => toggleInvoiceSelection(id)}
                          className="h-4 w-4 text-blue-600 rounded"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{inv.invoiceNo}</div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            Due {inv.dueDate} • ₹{formatCurrency(inv.outstanding)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-gray-600">₹</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={appAmt}
                            onChange={(e) => updateAppliedAmount(id, e.target.value)}
                            className="w-24 px-2 py-1.5 border border-gray-300 rounded text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-right"
                            max={inv.outstanding}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {selectedIds.length > 0 && (
                <div className="px-4 py-3 bg-gray-50 text-right text-sm font-medium border-t">
                  Total applied:{' '}
                  <span className="text-blue-700 font-semibold">
                    {formatCurrency(totalApplied)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Accounting Preview */}
          <div className="border border-gray-200 rounded-lg mb-6 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPreview(!showPreview)}
              className="w-full px-4 py-3 bg-gray-50 text-left text-sm font-medium flex justify-between items-center hover:bg-gray-100 transition"
            >
              <span>Accounting Preview</span>
              {showPreview ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showPreview && (
              <div className="p-4 font-mono text-xs bg-white space-y-1 border-t">
                {(() => {
                  let debitAccount = 'Bank / Cash';
                  let displayCode = selectedLedgerCode;
                  let displayName = selectedLedgerName;

                  // Priority 1: Selected bank ledger
                  if (bankId && mappedBanks.length > 0) {
                    const selectedBank = mappedBanks.find(b => b.bank_id === bankId);
                    if (selectedBank && selectedBank.ledger_code) {
                      displayCode = selectedBank.ledger_code;
                      displayName = selectedBank.ledger_name || selectedBank.bank_name || 'Bank Account';
                    }
                  }
                  // Priority 2: Mode's direct ledger
                  else if (paymentModes.length > 0) {
                    const mode = paymentModes.find(m => m.name === paymentMode);
                    if (mode?.ledger_account) {
                      displayCode = mode.ledger_account.code || 'N/A';
                      displayName = mode.ledger_account.name || 'Direct Ledger';
                    }
                  }

                  const accDisplay = displayCode
                    ? `${displayCode} – ${displayName}`.slice(0, 36)
                    : debitAccount;

                  const amt = Number(amountReceived) || 0;

                  const lines = [
                    `Dr  ${accDisplay.padEnd(36)}  ₹${formatCurrency(amt)}`,
                    `Cr  ${customer.name.slice(0, 28).padEnd(36)}  ₹${formatCurrency(amt)}`,
                  ];

                  if (totalApplied > 0) {
                    lines.push(`   → Allocated to invoices: ₹${formatCurrency(totalApplied)}`);
                  }
                  if (unallocated > 0) {
                    lines.push(`   → On Account / Advance: ₹${formatCurrency(unallocated)}`);
                  }

                  return lines.map((l, i) => <div key={i}>{l}</div>);
                })()}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-4 border-t">
            <div className="text-sm">
              {Number(amountReceived) > 0 && (
                <>
                  Received:{' '}
                  <span className="font-bold text-blue-700">
                    {formatCurrency(Number(amountReceived))}
                  </span>
                </>
              )}
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 border border-gray-300 rounded-md text-sm text-gray-700 hover:bg-gray-100 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  loading ||
                  !amountReceived ||
                  Number(amountReceived) <= 0
                }
                className={`px-8 py-2 rounded-md text-sm font-medium text-white transition min-w-[160px] ${
                  submitting
                    ? 'bg-gray-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Recording...
                  </span>
                ) : (
                  'Record Payment'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};