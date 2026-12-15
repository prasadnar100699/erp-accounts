import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/ar/ARCustomerDetails.tsx
import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  Send,
  FileText,
  TrendingUp,
  Printer,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  Button,
  ConfigProvider,
  DatePicker,
  Input,
  InputNumber,
  Select,
  Space,
  Typography,
  theme,
} from 'antd';
import { ClearOutlined, SearchOutlined } from '@ant-design/icons';
import { toast } from 'react-hot-toast';
import dayjs, { Dayjs } from 'dayjs';
import { formatCurrency, getStatusColor } from '../../lib/ar-utils';
import api, { getCustomerDetail } from '../../lib/api';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import { ReceivePaymentModalFinal } from './ReceivePaymentModalFinal';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';

const { RangePicker } = DatePicker;
const { Text } = Typography;

const formatARDate = (value: string | null | undefined): string => {
  const date = dayjs(value);
  return value && date.isValid() ? date.format('DD/MM/YYYY') : '—';
};

// ────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────
interface Customer {
  id: string;
  name: string;
  type?: string;
  address?: string;
  credit_limit: number;
  outstanding: number;
  on_account_amount: number;
  advance_amount: number;
  creditTotal: number;
  total_adjusted_amount?: number;
  lastPaymentDate?: string;
}

interface Invoice {
  id: string;
  invoice_state_id?: number | null;
  sales_inv_no: string;
  invoice_date: string;
  due_date: string | null;
  final_amount: number;
  received_amount: number;
  outstanding_amount: number;
  payment_status: string;
  currency?: string;
  voucher_number?: string | null;
  is_gl_posted?: boolean;
}

interface CustomerDetailsProps {
  customerId?: string;
  onBack?: () => void;
  onViewLedger?: (customerId: string) => void;
}

// ────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────
const parseErrorDetail = (err: any, fallback = 'An error occurred'): string => {
  const detail = err?.response?.data?.detail ?? err?.response?.data?.message;
  if (!detail) return err?.message || fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return (
      detail
        .map((e: any) => (typeof e === 'string' ? e : e.msg || JSON.stringify(e)))
        .filter(Boolean)
        .join('; ') || fallback
    );
  }
  if (typeof detail === 'object') return JSON.stringify(detail);
  return fallback;
};

const num = (v: unknown) => Number(v ?? 0) || 0;
const fmtNum = (v: number) => formatCurrency(v);

const salesInvIdOf = (inv: Invoice) => Number(inv.invoice_state_id ?? inv.id);

const GRID =
  'grid grid-cols-[minmax(140px,1.6fr)_88px_88px_130px_78px_112px_112px_112px_128px_52px] gap-x-3';

// ────────────────────────────────────────────────────────────────
// Small UI pieces
// ────────────────────────────────────────────────────────────────
const Kpi = ({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: number;
  tone: string;
  hint?: string;
}) => (
  <div className={`rounded-md border bg-white px-3 py-2 border-l-4 ${tone}`}>
    <div className="text-[10px] uppercase tracking-wide text-slate-500 leading-none">{label}</div>
    <div className="mt-1 text-[15px] font-semibold text-slate-900 tabular-nums leading-tight">
      {formatCurrency(value)}
    </div>
    {hint && <div className="text-[10px] text-slate-400 leading-none mt-0.5">{hint}</div>}
  </div>
);

const HeaderBtn = ({
  onClick,
  icon,
  label,
  variant = 'solid',
  color,
  disabled,
  title,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  variant?: 'solid' | 'outline';
  color: string;
  disabled?: boolean;
  title?: string;
}) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition ${
      disabled
        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
        : variant === 'solid'
        ? `${color} text-white hover:opacity-90 shadow-sm`
        : `border bg-white hover:bg-slate-50 ${color}`
    }`}
  >
    {icon}
    {label}
  </button>
);

// ────────────────────────────────────────────────────────────────
// Main Component
// ────────────────────────────────────────────────────────────────
const ARCustomerDetails: React.FC<CustomerDetailsProps> = ({
  customerId: propCustomerId,
  onBack,
  onViewLedger,
}) => {
  const { id: routeCustomerId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();
  const customerId = propCustomerId || routeCustomerId;
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();

  const handleBack = () => {
    if (onBack) onBack();
    else navigate('/receivables/customers');
  };

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);

  // Filters — initialized empty/null so all invoices show by default
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [invoiceDateRange, setInvoiceDateRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [dueDateRange, setDueDateRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [minOutstanding, setMinOutstanding] = useState<number | null>(null);
  const [maxOutstanding, setMaxOutstanding] = useState<number | null>(null);

  const fetchCustomer = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getCustomerDetail(customerId);
      if (!data?.debtor) throw new Error('Debtor data missing in response');
      setCustomer(data.debtor);
      setInvoices(data.invoices || []);
    } catch (err: any) {
      const msg = parseErrorDetail(err, 'Failed to load customer details');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (customerId) fetchCustomer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, currentFiscalPeriod]);

  // Derived
  const outstanding = num(customer?.outstanding);
  const onAccount = num(customer?.on_account_amount);
  const advance = num(customer?.advance_amount);
  const totalReceived = num(customer?.creditTotal);
  const totalAdjusted = num(customer?.total_adjusted_amount);
  const parkedTotal = onAccount + advance;
  const hasParkedMoney = parkedTotal > 0;

  const creditLimit = num(customer?.credit_limit);
  const creditUtilization =
    creditLimit > 0 ? Math.min(100, Math.max(0, (outstanding / creditLimit) * 100)) : 0;
  const utilColor =
    creditUtilization > 90 ? 'bg-red-500' : creditUtilization > 70 ? 'bg-amber-500' : 'bg-emerald-500';

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();

    const inDayjsRange = (value: string | null | undefined, range: [Dayjs, Dayjs] | null) => {
      if (!range) return true;
      if (!value) return false;
      const d = dayjs(value);
      if (!d.isValid()) return false;
      const [from, to] = range;
      return !d.isBefore(from, 'day') && !d.isAfter(to, 'day');
    };

    return invoices.filter((inv) => {
      if (q) {
        const hit =
          inv.sales_inv_no?.toLowerCase().includes(q) ||
          inv.voucher_number?.toLowerCase().includes(q) ||
          formatARDate(inv.invoice_date).toLowerCase().includes(q) ||
          (inv.due_date ? formatARDate(inv.due_date).toLowerCase().includes(q) : false) ||
          inv.payment_status?.toLowerCase().includes(q) ||
          String(inv.final_amount).includes(q) ||
          String(inv.outstanding_amount).includes(q);
        if (!hit) return false;
      }
      if (statusFilter !== 'ALL' && inv.payment_status !== statusFilter) return false;
      if (!inDayjsRange(inv.invoice_date, invoiceDateRange)) return false;
      if (!inDayjsRange(inv.due_date, dueDateRange)) return false;
      const out = num(inv.outstanding_amount);
      if (minOutstanding !== null && out < minOutstanding) return false;
      if (maxOutstanding !== null && out > maxOutstanding) return false;
      return true;
    });
  }, [
    invoices,
    invoiceSearch,
    statusFilter,
    invoiceDateRange,
    dueDateRange,
    minOutstanding,
    maxOutstanding,
  ]);

  const totals = useMemo(
    () =>
      filteredInvoices.reduce(
        (a, i) => ({
          final: a.final + num(i.final_amount),
          received: a.received + num(i.received_amount),
          outstanding: a.outstanding + num(i.outstanding_amount),
        }),
        { final: 0, received: 0, outstanding: 0 },
      ),
    [filteredInvoices],
  );

  const hasFilters = !!(
    invoiceSearch.trim() ||
    statusFilter !== 'ALL' ||
    invoiceDateRange ||
    dueDateRange ||
    minOutstanding !== null ||
    maxOutstanding !== null
  );

  const clearFilters = () => {
    setInvoiceSearch('');
    setStatusFilter('ALL');
    setInvoiceDateRange(null);
    setDueDateRange(null);
    setMinOutstanding(null);
    setMaxOutstanding(null);
  };

  // ── guard states ──
  if (!customerId) {
    return (
      <div className="flex h-full items-center justify-center text-red-600 bg-slate-50">
        <div className="text-center max-w-md px-6">
          <AlertCircle size={40} className="mx-auto mb-3" />
          <h2 className="text-lg font-semibold mb-1">Invalid Customer ID</h2>
          <p className="text-sm mb-5">No customer ID provided in the URL.</p>
          <button onClick={handleBack} className="px-5 py-2 bg-slate-700 text-white rounded-md hover:bg-slate-800 text-sm">
            ← Back to List
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50">
        <Loader2 size={28} className="animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="flex h-full items-center justify-center text-red-600 bg-slate-50">
        <div className="text-center max-w-md px-6">
          <AlertCircle size={40} className="mx-auto mb-3" />
          <h2 className="text-lg font-semibold mb-1">Customer not found</h2>
          <p className="text-sm mb-5">{error || 'Unable to load customer data. Please try again.'}</p>
          <button onClick={handleBack} className="px-5 py-2 bg-slate-700 text-white rounded-md hover:bg-slate-800 text-sm">
            ← Back to List
          </button>
        </div>
      </div>
    );
  }

  return (
    <ConfigProvider theme={{ algorithm: theme.compactAlgorithm }}>
      <div className="flex flex-col h-full bg-slate-50 text-[12px]">
        {/* ── Header ── */}
        <div className="flex-shrink-0 bg-white border-b border-slate-200 px-4 py-2.5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={handleBack}
                className="p-1.5 hover:bg-slate-100 rounded-full transition flex-shrink-0"
                title="Back to customers list"
              >
                <ArrowLeft size={16} className="text-slate-600" />
              </button>
              <div className="min-w-0">
                <h1 className="text-[15px] font-semibold text-slate-900 truncate leading-tight">
                  {customer.name}
                </h1>
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                  <span>ID {customer.id}</span>
                  <span>•</span>
                  <span>{customer.type || 'Debtor'}</span>
                  <span>•</span>
                  <span className="truncate max-w-[320px]">{customer.address || 'No address available'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              <HeaderBtn
                onClick={() => setIsReceiveModalOpen(true)}
                icon={<Send size={13} />}
                label="Receive Payment"
                color="bg-emerald-600"
              />
              <HeaderBtn
                onClick={() => setIsAdjustModalOpen(true)}
                icon={<TrendingUp size={13} />}
                label={hasParkedMoney ? `Adjust ${formatCurrency(parkedTotal)}` : 'Adjust'}
                color="bg-indigo-600"
                disabled={!hasParkedMoney}
                title={hasParkedMoney ? 'Manually adjust parked funds to invoices' : 'No parked funds available'}
              />
              {onViewLedger && (
                <HeaderBtn
                  onClick={() => onViewLedger(customerId)}
                  icon={<FileText size={13} />}
                  label="Ledger"
                  variant="outline"
                  color="text-slate-700 border-slate-300"
                />
              )}
              <button
                onClick={fetchCustomer}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-600"
                title="Refresh"
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          {/* credit utilisation */}
          <div className="mt-2 flex items-center gap-3">
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              Credit limit <b className="text-slate-700">{formatCurrency(creditLimit)}</b>
            </span>
            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${utilColor}`}
                style={{ width: `${creditUtilization}%`, minWidth: creditUtilization > 0 ? 4 : 0 }}
              />
            </div>
            <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
              {creditLimit > 0 ? `${creditUtilization.toFixed(1)}% used` : 'No limit set'}
            </span>
            <span className="text-[11px] text-slate-400 whitespace-nowrap">
              Last payment {customer.lastPaymentDate ? formatARDate(customer.lastPaymentDate) : 'Never'}
            </span>
          </div>
        </div>

        {/* ── Body ── */}
        <div className="flex-1 min-h-0 flex flex-col px-4 py-3 gap-3">
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 flex-shrink-0">
            <Kpi label="Outstanding" value={outstanding} tone="border-l-red-500" />
            <Kpi label="On Account" value={onAccount} tone="border-l-blue-500" />
            <Kpi label="Advance" value={advance} tone="border-l-purple-500" />
            <Kpi label="Total Adjusted" value={totalAdjusted} tone="border-l-amber-500" />
            <Kpi label="Total Received" value={totalReceived} tone="border-l-emerald-500" />
          </div>

          {/* Invoices card */}
          <div className="flex-1 min-h-0 flex flex-col bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
            {/* Ant Design Filter Toolbar (matches ARClientsPage, ARAgingPage, Receipts) */}
            <div className="flex-shrink-0 px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <Space wrap size={8}>
                <Text strong style={{ fontSize: 13 }}>
                  Invoices{' '}
                  <Text type="secondary" style={{ fontWeight: 400, fontSize: 12 }}>
                    ({filteredInvoices.length}/{invoices.length})
                  </Text>
                </Text>

                <Input
                  size="small"
                  allowClear
                  prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                  placeholder="Invoice / voucher / amount…"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  style={{ width: 205 }}
                />

                <Select
                  size="small"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  style={{ width: 150 }}
                  options={[
                    { value: 'ALL', label: 'All Status' },
                    { value: 'NOT RECEIVED', label: 'Not Received' },
                    { value: 'PARTIALLY RECEIVED', label: 'Partially Received' },
                    { value: 'RECEIVED', label: 'Received' },
                  ]}
                />

                <DateRangeFilter
                  size="small"
                  value={invoiceDateRange}
                  onChange={(vals) =>
                    setInvoiceDateRange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)
                  }
                  format="DD/MM/YYYY"
                  placeholder={['Inv from', 'Inv to']}
                  allowClear
                  style={{ width: 215 }}
                />

                <DateRangeFilter
                  size="small"
                  value={dueDateRange}
                  onChange={(vals) =>
                    setDueDateRange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)
                  }
                  format="DD/MM/YYYY"
                  placeholder={['Due from', 'Due to']}
                  allowClear
                  style={{ width: 215 }}
                />

                <Space.Compact size="small">
                  <InputNumber
                    min={0}
                    placeholder="Min O/S"
                    value={minOutstanding}
                    onChange={(val) => setMinOutstanding(val)}
                    controls={false}
                    style={{ width: 95 }}
                  />
                  <InputNumber
                    min={0}
                    placeholder="Max O/S"
                    value={maxOutstanding}
                    onChange={(val) => setMaxOutstanding(val)}
                    controls={false}
                    style={{ width: 95 }}
                  />
                </Space.Compact>
              </Space>

              {hasFilters && (
                <Button size="small" icon={<ClearOutlined />} onClick={clearFilters}>
                  Reset
                </Button>
              )}
            </div>

            {/* table */}
            <div className="flex-1 min-h-0 overflow-auto">
              <div className="min-w-[1130px]">
                <div
                  className={`${GRID} sticky top-0 z-10 bg-slate-100 border-b border-slate-200 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600`}
                >
                  <div>Invoice No</div>
                  <div>Date</div>
                  <div>Due</div>
                  <div>Voucher No</div>
                  <div className="text-center">GL</div>
                  <div className="text-right">Invoice Amt</div>
                  <div className="text-right">Received</div>
                  <div className="text-right">Outstanding</div>
                  <div className="text-center">Status</div>
                  <div className="text-center">Print</div>
                </div>

                {filteredInvoices.length === 0 ? (
                  <div className="py-14 text-center text-slate-500 text-sm">No invoices match your filters</div>
                ) : (
                  filteredInvoices.map((inv, i) => {
                    const id = salesInvIdOf(inv);
                    return (
                      <div
                        key={inv.id}
                        className={`${GRID} px-4 py-1.5 items-center border-b border-slate-100 hover:bg-blue-50/40 transition-colors ${
                          i % 2 ? 'bg-slate-50/50' : 'bg-white'
                        }`}
                      >
                        <div className="font-medium text-slate-900 truncate" title={inv.sales_inv_no}>
                          {inv.sales_inv_no || '—'}
                        </div>
                        <div className="text-slate-600">{formatARDate(inv.invoice_date)}</div>
                        <div className="text-slate-600">{formatARDate(inv.due_date)}</div>
                        <div className="text-slate-600 truncate" title={inv.voucher_number || ''}>
                          {inv.voucher_number || '—'}
                        </div>
                        <div className="text-center">
                          <span
                            className={`inline-block px-2 py-px text-[10px] font-medium rounded-full border ${
                              inv.is_gl_posted
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            {inv.is_gl_posted ? 'Posted' : 'Pending'}
                          </span>
                        </div>
                        <div className="text-right font-mono tabular-nums text-slate-900">
                          {formatCurrency(num(inv.final_amount), false)}
                        </div>
                        <div className="text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(num(inv.received_amount), false)}
                        </div>
                        <div
                          className={`text-right font-mono tabular-nums ${
                            num(inv.outstanding_amount) > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {formatCurrency(num(inv.outstanding_amount), false)}
                        </div>
                        <div className="text-center">
                          <span
                            className={`inline-block px-2 py-px text-[10px] font-medium rounded-full border ${getStatusColor(
                              inv.payment_status,
                            )}`}
                          >
                            {inv.payment_status || 'UNPAID'}
                          </span>
                        </div>
                        <div className="text-center">
                          <button
                            onClick={() => printSalesInvoice(id, 'SI')}
                            disabled={printingId === id}
                            title="Print sales invoice (PDF)"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-200 disabled:opacity-60"
                          >
                            {printingId === id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Printer size={13} />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* totals footer */}
            {filteredInvoices.length > 0 && (
              <div className="flex-shrink-0 border-t border-slate-200 bg-slate-100 overflow-x-auto">
                <div className={`${GRID} min-w-[1130px] px-4 py-1.5 text-[11px] font-semibold text-slate-800`}>
                  <div className="col-span-5">Total ({filteredInvoices.length} invoices)</div>
                  <div className="text-right font-mono tabular-nums">{fmtNum(totals.final)}</div>
                  <div className="text-right font-mono tabular-nums text-emerald-700">{fmtNum(totals.received)}</div>
                  <div className="text-right font-mono tabular-nums text-red-700">{fmtNum(totals.outstanding)}</div>
                  <div className="col-span-2" />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modals */}
        {isReceiveModalOpen && customer && (
          <ReceivePaymentModalFinal
            customer={customer}
            isOpen={isReceiveModalOpen}
            onClose={() => setIsReceiveModalOpen(false)}
            onSuccess={() => { fetchCustomer(); }}
          />
        )}

        {isAdjustModalOpen && customer && (
          <AdjustmentModal
            customer={customer}
            invoices={invoices.filter((i) => num(i.outstanding_amount) > 0)}
            parkedTotal={parkedTotal}
            onClose={() => setIsAdjustModalOpen(false)}
            onSuccess={() => { fetchCustomer(); }}
          />
        )}
      </div>
    </ConfigProvider>
  );
};

// ────────────────────────────────────────────────────────────────
// Adjustment Modal (unchanged)
// ────────────────────────────────────────────────────────────────
interface AdjustmentModalProps {
  customer: Customer;
  invoices: Invoice[];
  parkedTotal: number;
  onClose: () => void;
  onSuccess: () => void;
}

const STORAGE_KEY = 'user';

function getStoredUser(): { company_key?: string; username?: string; name?: string; email?: string } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      company_key: parsed?.company?.company_key ?? parsed?.company_key,
      username: parsed?.username,
      name: parsed?.name,
      email: parsed?.email,
    };
  } catch {
    return null;
  }
}

const AdjustmentModal: React.FC<AdjustmentModalProps> = ({
  customer,
  invoices,
  parkedTotal,
  onClose,
  onSuccess,
}) => {
  const [fromType, setFromType] = useState<'ADVANCE' | 'ON_ACCOUNT'>('ON_ACCOUNT');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const available =
    fromType === 'ADVANCE' ? num(customer.advance_amount) : num(customer.on_account_amount);

  const selectedInvoice = useMemo(() => {
    if (!selectedInvoiceId) return null;
    return invoices.find((inv) => String(inv.invoice_state_id ?? inv.id) === selectedInvoiceId) ?? null;
  }, [selectedInvoiceId, invoices]);

  const maxPossible = selectedInvoice
    ? Math.min(available, num(selectedInvoice.outstanding_amount))
    : available;

  const numericAmount = Number(amount || 0);
  const canSubmit =
    !submitting && !!selectedInvoice && numericAmount > 0 && numericAmount <= maxPossible;

  const handleSubmit = async () => {
    if (!canSubmit || !selectedInvoice) {
      return toast.error('Please select an invoice and valid amount');
    }

    const storedUser = getStoredUser();
    const companyKey = storedUser?.company_key;
    const performedBy = storedUser?.username || storedUser?.email || storedUser?.name;

    if (!companyKey) {
      return toast.error('Missing company information — please log in again.');
    }

    setSubmitting(true);
    const toastId = toast.loading('Processing adjustment...');

    try {
      const invoiceStateId = selectedInvoice.invoice_state_id
        ? Number(selectedInvoice.invoice_state_id)
        : Number(selectedInvoice.id);

      await api.post('/ar/manual-adjust', {
        client_id: Number(customer.id),
        invoice_state_id: invoiceStateId,
        amount: numericAmount,
        from_type: fromType,
        company_key: companyKey,
        created_by: performedBy,
        remarks: remarks.trim() || undefined,
      });

      toast.success('Adjustment completed successfully!', { id: toastId });
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(parseErrorDetail(err, 'Failed to process adjustment'), { id: toastId });
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full h-9 px-3 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-start justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Manual Adjustment</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Move parked funds ({formatCurrency(parkedTotal)}) to an open invoice
            </p>
          </div>
          <button onClick={onClose} disabled={submitting} className="p-1 hover:bg-slate-100 rounded">
            <X size={16} className="text-slate-500" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Source of funds</label>
            <select
              value={fromType}
              onChange={(e) => {
                setFromType(e.target.value as 'ADVANCE' | 'ON_ACCOUNT');
                setSelectedInvoiceId('');
                setAmount('');
              }}
              className={inputCls}
            >
              <option value="ON_ACCOUNT">On Account ({formatCurrency(customer.on_account_amount)})</option>
              <option value="ADVANCE">Advance ({formatCurrency(customer.advance_amount)})</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target invoice <span className="text-slate-400 font-normal">(open invoices only)</span>
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className={inputCls}
            >
              <option value="">— Select invoice —</option>
              {invoices.map((inv) => {
                const val = String(inv.invoice_state_id ?? inv.id);
                return (
                  <option key={val} value={val}>
                    {inv.sales_inv_no} • Outstanding {formatCurrency(num(inv.outstanding_amount), false)}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Amount to adjust</label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Max ${maxPossible.toFixed(2)}`}
              min="0.01"
              step="0.01"
              className={`${inputCls} font-mono`}
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Available {fmtNum(available)} • Max {fmtNum(maxPossible)}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Remarks (optional)</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Reason for manual adjustment..."
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t bg-slate-50 flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={submitting}
            className="h-9 px-4 border border-slate-300 bg-white rounded-md text-sm hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className={`h-9 px-5 rounded-md text-sm text-white flex items-center gap-2 ${
              canSubmit ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-indigo-300 cursor-not-allowed'
            }`}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Processing...' : 'Apply Adjustment'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ARCustomerDetails;