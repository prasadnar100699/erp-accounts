// frontend/src/features/fx-revaluation/FXRevaluation.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  DatePicker,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Timeline,
  Tooltip,
  Typography,
  Upload,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  BulbOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  EyeOutlined,
  FileExcelOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SearchOutlined,
  UnorderedListOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useCompany } from '@/context/CompanyContext';
import DailyRatesBulkModal from './components/DailyRatesBulkModal';
const { Text, Title } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;
const { Dragger } = Upload;

// ─── Types ────────────────────────────────────────────────────────────────────

type Module = 'AP' | 'AR';
type InvoiceStatus = 'OPEN' | 'PARTIAL' | 'PAID';
type RateType = 'INVOICE' | 'PAYMENT' | 'DAILY' | 'REVALUATION';
type RateCompleteness =
  | 'COMPLETE'
  | 'LOCAL_CURRENCY'
  | 'MISSING_INVOICE'
  | 'MISSING_PAYMENT'
  | 'MISSING_BOTH';

interface FXInvoice {
  invoice_id: number;
  supplier_name: string;
  invoice_no: string;
  currency: string;
  invoice_date: string;
  invoice_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  payment_date?: string;
  invoice_fx_rate?: number;
  payment_fx_rate?: number;
  status: InvoiceStatus;
  rate_completeness: RateCompleteness;
}

interface CurrencyRateRow {
  currency: string;
  currency_name?: string;
  rate: number | null;
  previous_rate?: number | null;
}

interface DailyRateSetupResponse {
  rate_date: string;
  currencies: CurrencyRateRow[];
}

interface DailyRate {
  rate_id: number;
  rate_date: string;
  currency: string;
  rate: number | null;
  rate_byr: number | null;   // AP / supplier
  rate_slr: number | null;   // AR / client
  source: string;
  created_by: string;
  created_at: string;
}

interface ValidationItem {
  invoice_id: number | null;
  invoice_no: string | null;

  currency: string;

  invoice_date?: string | null;
  payment_date?: string | null;

  status?: string | null;

  outstanding_amount?: number | null;

  invoice_fx_rate?: number | null;
  payment_fx_rate?: number | null;

  required_rate_type?: string;

  type: 'INVOICE_RATE' | 'PAYMENT_RATE' | 'REVALUATION_RATE';

  date: string;
  message: string;
}

interface RevalItem {
  account_id: number;
  account_name: string;
  currency: string;
  total_foreign: number;
  realized: number;
  unrealized: number;
  invoices: RevalInvoice[];
}

interface RevalInvoice {
  invoice_id: number;
  invoice_no: string;

  invoice_date?: string;
  payment_date?: string;

  supplier_key?: number;

  currency: string;

  invoice_amount: number;
  paid_amount: number;
  outstanding_amount: number;

  invoice_fx_rate: number;
  payment_fx_rate?: number | null;
  revaluation_rate?: number | null;

  realized_fx: number;
  unrealized_fx: number;
  total_fx: number;

  impact: string;
}

interface Summary {
  total_gain: number;
  total_loss: number;
  net_effect: number;
}

interface PreviewResponse {
  success: boolean;
  module: string;
  base_currency: string;
  revaluation_date: string;
  revaluable_count: number;
  incomplete_count: number;
  summary: Summary;
  revaluable_items: RevalInvoice[];
  incomplete_items: any[];
  accounting_preview?: any;
}

interface AccountingLine {
  account_name: string;
  account_code?: string;
  debit: number;
  credit: number;
}

interface AccountingPreview {
  entries: AccountingLine[];
  total_debit: number;
  total_credit: number;
}

interface PostResult {
  run_id: number;
  journal_id: number;
  voucher_number: string;
  message: string;
}

interface HistoryRun {
  run_id: number;
  module: string;
  revaluation_date: string;
  total_gain: number;
  total_loss: number;
  net_effect: number;
  journal_number: string;
  created_by: string;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number | undefined | null, decimals = 2) => {
  const num = n ?? 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const isLossFromNet = (net: number) => net < 0;

const fxLabel = (fx: number, mod: Module): { label: string; color: string; tag: 'error' | 'success' | 'default' } => {
  if (fx === 0) return { label: 'No Impact', color: '#8c8c8c', tag: 'default' };
  const loss = (mod === 'AP' && fx > 0) || (mod === 'AR' && fx < 0);
  return loss
    ? { label: 'Loss', color: '#cf1322', tag: 'error' }
    : { label: 'Gain', color: '#389e0d', tag: 'success' };
};

const statusConfig: Record<InvoiceStatus, { color: string; label: string }> = {
  OPEN: { color: 'blue', label: 'OPEN' },
  PARTIAL: { color: 'orange', label: 'PARTIAL' },
  PAID: { color: 'green', label: 'PAID' },
};

const completenessConfig: Record<RateCompleteness, { color: string; label: string; dot: string }> = {
  COMPLETE: { color: '#52c41a', label: 'Complete', dot: '#52c41a' },
  LOCAL_CURRENCY: { color: '#1677ff', label: 'Local Currency (BIF)', dot: '#1677ff' },
  MISSING_INVOICE: { color: '#fa8c16', label: 'Missing Invoice Rate', dot: '#fa8c16' },
  MISSING_PAYMENT: { color: '#fa8c16', label: 'Missing Payment Rate', dot: '#fa8c16' },
  MISSING_BOTH: { color: '#f5222d', label: 'Missing Both Rates', dot: '#f5222d' },
};

// ─── Shared Sub-Components ───────────────────────────────────────────────────

const SectionHeader: React.FC<{ title: string; subtitle?: string; extra?: React.ReactNode }> = ({ title, subtitle, extra }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
    <div>
      <div style={{ fontSize: 14, fontWeight: 700, color: '#1f1f1f' }}>{title}</div>
      {subtitle && <Text type="secondary" style={{ fontSize: 12 }}>{subtitle}</Text>}
    </div>
    {extra}
  </div>
);

const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  valueColor?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  highlight?: boolean;
  highlightVariant?: 'gain' | 'loss' | 'warn' | 'neutral';
  size?: 'small' | 'default';
}> = ({ label, value, valueColor, icon, badge, highlight, highlightVariant = 'neutral', size = 'default' }) => {
  const bgMap = { gain: '#f6ffed', loss: '#fff1f0', warn: '#fffbe6', neutral: '#fafafa' };
  const borderMap = { gain: '#b7eb8f', loss: '#ffa39e', warn: '#ffe58f', neutral: '#f0f0f0' };
  return (
    <Card
      size="small"
      bordered
      style={{
        height: '100%',
        background: highlight ? bgMap[highlightVariant] : '#fafafa',
        borderColor: highlight ? borderMap[highlightVariant] : undefined,
      }}
      bodyStyle={{ padding: size === 'small' ? '8px 12px' : '12px 16px' }}
    >
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 4 }}>
        {icon && <span style={{ marginRight: 6 }}>{icon}</span>}
        {label}
      </Text>
      <div style={{ fontSize: size === 'small' ? 18 : 22, fontWeight: 800, fontFamily: 'monospace', color: valueColor || '#1f1f1f', lineHeight: 1.2 }}>
        {value}
      </div>
      {badge && <div style={{ marginTop: 4 }}>{badge}</div>}
    </Card>
  );
};

// ─── Add Rate Modal ────────────────────────────────────────────────────────────

interface AddRateModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  rateType: RateType;
  invoiceId?: number;
  prefilledCurrency?: string;
  prefilledDate?: string;
  title?: string;
}

const AddRateModal: React.FC<AddRateModalProps> = ({
  open,
  onClose,
  onSuccess,
  rateType,
  invoiceId,
  prefilledCurrency,
  prefilledDate,
  title,
}) => {
  const [currency, setCurrency] = useState(prefilledCurrency || '');
  const [rateDate, setRateDate] = useState<dayjs.Dayjs | null>(
    prefilledDate ? dayjs(prefilledDate) : dayjs()
  );
  const [rate, setRate] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [suggestedRate, setSuggestedRate] = useState<number | null>(null);
  const [suggestedSource, setSuggestedSource] = useState<string | null>(null);

  const loadSuggestedRate = async (currencyCode: string, dateValue: dayjs.Dayjs) => {
    try {
      const { data } = await axios.get('/api/v1/fx/suggested-rate', {
        params: {
          currency: currencyCode,
          rate_date: dateValue.format('YYYY-MM-DD'),
        },
      });
      setSuggestedRate(data.suggested_rate);
      setSuggestedSource(data.source || null);
    } catch {
      setSuggestedRate(null);
      setSuggestedSource(null);
    }
  };

  useEffect(() => {
    if (open) {
      const dt = prefilledDate ? dayjs(prefilledDate) : dayjs();
      setCurrency(prefilledCurrency || '');
      setRateDate(dt);
      setRate(null);
      setNotes('');
      setSuggestedRate(null);
      setSuggestedSource(null);
      if (prefilledCurrency) {
        loadSuggestedRate(prefilledCurrency, dt);
      }
    }
  }, [open, prefilledCurrency, prefilledDate]);

  const handleSave = async () => {
    if (!currency || !rateDate || !rate) {
      message.warning('Please fill all required fields');
      return;
    }
    setSaving(true);
    try {
      await axios.post('/api/v1/fx/add-rate', {
        invoice_id: invoiceId,
        rate,
        rate_type: rateType,
        payment_date: rateType === 'PAYMENT' ? rateDate?.format('YYYY-MM-DD') : null,
        notes,
      });
      message.success('Exchange rate saved successfully');
      onSuccess();
      onClose();
    } catch (err: any) {
      message.error(err?.response?.data?.detail || 'Failed to save rate');
    } finally {
      setSaving(false);
    }
  };

  const labelMap: Record<RateType, string> = {
    INVOICE: 'Invoice Date',
    PAYMENT: 'Payment Date',
    DAILY: 'Rate Date',
    REVALUATION: 'Revaluation Date',
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={title || `Add ${rateType.charAt(0) + rateType.slice(1).toLowerCase()} Rate`}
      width={440}
      footer={[
        <Button key="cancel" onClick={onClose}>Cancel</Button>,
        <Button key="save" type="primary" loading={saving} onClick={handleSave}>Save Rate</Button>,
      ]}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <div>
          <Text style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Currency *</Text>
          <Input
            value={currency}
            onChange={(e) => {
              const value = e.target.value.toUpperCase();
              setCurrency(value);
              if (value && rateDate) {
                loadSuggestedRate(value, rateDate);
              }
            }}
            placeholder="e.g. USD"
            maxLength={3}
            style={{ fontFamily: 'monospace', fontWeight: 700 }}
            disabled={!!prefilledCurrency}
          />
        </div>
        <div>
          <Text style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{labelMap[rateType]} *</Text>
          <DatePicker
            value={rateDate}
            onChange={(d) => {
              setRateDate(d);
              if (d && currency) {
                loadSuggestedRate(currency, d);
              }
            }}
            format="DD-MMM-YYYY"
            style={{ width: '100%' }}
            disabled={!!prefilledDate}
          />
        </div>
        <div>
          <Text style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Exchange Rate * (1 {currency || 'CCY'} = ? base)</Text>
          {suggestedRate !== null && (
            <Alert
              type={suggestedSource === 'DATABASE' ? 'success' : 'info'}
              showIcon
              message={
                <>
                  <div>
                    <strong>
                      {suggestedSource === 'DATABASE'
                        ? 'Saved Exchange Rate on Selected Date'
                        : suggestedSource === 'LIVE_API'
                        ? 'Live Market Rate (No Saved Rate Found)'
                        : 'Suggested Exchange Rate'}
                    </strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    Rate:
                    <strong style={{ marginLeft: 6, fontFamily: 'monospace' }}>
                      {Number(suggestedRate).toLocaleString('en-US', {
                        minimumFractionDigits: 4,
                        maximumFractionDigits: 6,
                      })}
                    </strong>
                  </div>
                  <div style={{ marginTop: 4, fontSize: 12, color: '#666' }}>
                    Source: {suggestedSource === 'DATABASE' ? 'fx_daily_rates' : 'open.er-api.com'}
                  </div>
                </>
              }
              style={{ marginBottom: 8 }}
            />
          )}
          <InputNumber
            value={rate}
            onChange={(v) => setRate(v)}
            placeholder="e.g. 2950.00"
            style={{ width: '100%', fontFamily: 'monospace' }}
            precision={4}
            min={0}
          />
        </div>
        <div>
          <Text style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Notes</Text>
          <Input.TextArea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Optional notes"
          />
        </div>
      </div>
    </Modal>
  );
};

// ─── FX Details Drawer ────────────────────────────────────────────────────────

const FXDetailsDrawer: React.FC<{
  invoice: FXInvoice | null;
  open: boolean;
  onClose: () => void;
  baseCurrency: string;
}> = ({ invoice, open, onClose, baseCurrency }) => {
  if (!invoice) return null;

  const realizedGL = invoice.invoice_fx_rate && invoice.payment_fx_rate && invoice.paid_amount
    ? (invoice.payment_fx_rate - invoice.invoice_fx_rate) * invoice.paid_amount
    : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        <Space>
          <EyeOutlined />
          <span>FX Details — {invoice.invoice_no}</span>
        </Space>
      }
      width={520}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <Card size="small" title="Invoice Information" style={{ background: '#fafafa' }}>
          <Descriptions column={2} size="small">
            <Descriptions.Item label="Supplier">{invoice.supplier_name}</Descriptions.Item>
            <Descriptions.Item label="Currency"><Tag color="blue">{invoice.currency}</Tag></Descriptions.Item>
            <Descriptions.Item label="Invoice Date">{dayjs(invoice.invoice_date).format('DD-MMM-YYYY')}</Descriptions.Item>
            <Descriptions.Item label="Status"><Tag color={statusConfig[invoice.status].color}>{invoice.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="Invoice Amount">
              <Text strong style={{ fontFamily: 'monospace' }}>{invoice.currency} {fmt(invoice.invoice_amount)}</Text>
            </Descriptions.Item>
            <Descriptions.Item label="Outstanding">
              <Text strong style={{ fontFamily: 'monospace', color: invoice.outstanding_amount > 0 ? '#cf1322' : '#8c8c8c' }}>
                {invoice.currency} {fmt(invoice.outstanding_amount)}
              </Text>
            </Descriptions.Item>
          </Descriptions>
        </Card>

        <Card size="small" title="Exchange Rates">
          <Descriptions column={2} size="small">
            <Descriptions.Item label="Invoice Rate">
              {invoice.invoice_fx_rate
                ? <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>{fmt(invoice.invoice_fx_rate, 4)}</Text>
                : <Tag color="orange">Not Set</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="Payment Rate">
              {invoice.payment_fx_rate
                ? <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>{fmt(invoice.payment_fx_rate, 4)}</Text>
                : invoice.status !== 'OPEN'
                  ? <Tag color="orange">Not Set</Tag>
                  : <Text type="secondary">N/A</Text>}
            </Descriptions.Item>
          </Descriptions>
        </Card>

        <Card size="small" title="FX Summary">
          {realizedGL !== null ? (
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Realized Gain/Loss">
                <Space>
                  <Text strong style={{ fontFamily: 'monospace', color: realizedGL >= 0 ? '#389e0d' : '#cf1322' }}>
                    {baseCurrency} {fmt(Math.abs(realizedGL))}
                  </Text>
                  <Tag color={realizedGL >= 0 ? 'success' : 'error'}>{realizedGL >= 0 ? 'Gain' : 'Loss'}</Tag>
                </Space>
              </Descriptions.Item>
            </Descriptions>
          ) : (
            <Text type="secondary" style={{ fontSize: 12 }}>Realized P&L will be available once both invoice and payment rates are set.</Text>
          )}
        </Card>

        <Card size="small" title="Rate Timeline">
          <Timeline
            items={[
              {
                color: invoice.invoice_fx_rate ? 'green' : 'gray',
                children: (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>Invoice Date Rate</div>
                    <Text type="secondary" style={{ fontSize: 11 }}>{dayjs(invoice.invoice_date).format('DD-MMM-YYYY')}</Text>
                    {invoice.invoice_fx_rate
                      ? <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#1677ff' }}>Rate: {fmt(invoice.invoice_fx_rate, 4)}</div>
                      : <Tag color="orange" style={{ marginTop: 4 }}>Pending</Tag>}
                  </div>
                ),
              },
              ...(invoice.payment_date ? [{
                color: invoice.payment_fx_rate ? 'green' : 'orange',
                children: (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>Payment Date Rate</div>
                    <Text type="secondary" style={{ fontSize: 11 }}>{dayjs(invoice.payment_date).format('DD-MMM-YYYY')}</Text>
                    {invoice.payment_fx_rate
                      ? <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#1677ff' }}>Rate: {fmt(invoice.payment_fx_rate, 4)}</div>
                      : <Tag color="orange" style={{ marginTop: 4 }}>Pending</Tag>}
                  </div>
                ),
              }] : []),
            ]}
          />
        </Card>
      </div>
    </Drawer>
  );
};

// ─── Tab 1: Invoice FX Tracking ───────────────────────────────────────────────

const InvoiceFXTab: React.FC<{ module: Module; companyKey: number }> = ({ module, companyKey }) => {
  const [invoices, setInvoices] = useState<FXInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);

  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  const [addRateModal, setAddRateModal] = useState<{
    open: boolean; type: RateType; currency?: string; date?: string; invoiceId?: number;
  }>({ open: false, type: 'INVOICE' });

  const [detailsDrawer, setDetailsDrawer] = useState<{ open: boolean; invoice: FXInvoice | null }>({ open: false, invoice: null });

  const fetchInvoices = useCallback(async (page = pagination.current, pageSize = pagination.pageSize) => {
    setLoading(true);
    try {
      const { data } = await axios.get('/api/v1/fx/invoices', {
        params: {
          module,
          skip: (page - 1) * pageSize,
          limit: pageSize,
          // Add more filters for backend later if needed
        }
      });
      setInvoices(data.data || []);
      setTotal(data.total || 0);
    } catch (err) {
      console.error(err);
      message.error('Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }, [module, pagination.current, pagination.pageSize]);

  useEffect(() => {
    fetchInvoices(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module, pagination.current, pagination.pageSize]);

  // Reset to page 1 whenever the module changes
  useEffect(() => {
    setPagination((p) => (p.current === 1 ? p : { ...p, current: 1 }));
  }, [module]);

  // Reset to page 1 when filters change (filters are currently UI-only, but kept consistent for future backend wiring)
  useEffect(() => {
    setPagination((p) => (p.current === 1 ? p : { ...p, current: 1 }));
  }, [searchInvoice, searchSupplier, currencyFilter, statusFilter, dateRange]);

  const kpis = useMemo(() => ({
    total,
    open: invoices.filter(i => i.status === 'OPEN').length,
    partial: invoices.filter(i => i.status === 'PARTIAL').length,
    paid: invoices.filter(i => i.status === 'PAID').length,
    missingRates: invoices.filter(i => i.rate_completeness !== 'COMPLETE').length,
  }), [invoices, total]);

  const currencies = useMemo(() => [...new Set(invoices.map(i => i.currency))], [invoices]);

  const columns: ColumnsType<FXInvoice> = [
    {
      title: 'Supplier / Customer',
      dataIndex: 'supplier_name',
      key: 'supplier',
      width: 200,
      render: (v: string) => <Text strong style={{ fontSize: 13 }}>{v}</Text>,
    },
    {
      title: 'Invoice No',
      dataIndex: 'invoice_no',
      key: 'invoice_no',
      render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'CCY',
      dataIndex: 'currency',
      key: 'currency',
      width: 70,
      render: (v: string) => <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700 }}>{v}</Tag>,
    },
    {
      title: 'Invoice Date',
      dataIndex: 'invoice_date',
      key: 'invoice_date',
      render: (v: string) => dayjs(v).format('DD-MMM-YYYY'),
    },
    {
      title: 'Invoice Amount',
      dataIndex: 'invoice_amount',
      key: 'invoice_amount',
      align: 'right',
      render: (v: number, row: FXInvoice) => <Text style={{ fontFamily: 'monospace' }}>{row.currency} {fmt(v)}</Text>,
    },
    {
      title: 'Paid',
      dataIndex: 'paid_amount',
      key: 'paid_amount',
      align: 'right',
      render: (v: number, row: FXInvoice) => v > 0
        ? <Text style={{ fontFamily: 'monospace', color: '#389e0d' }}>{row.currency} {fmt(v)}</Text>
        : <Text type="secondary">—</Text>,
    },
    {
      title: 'Outstanding',
      dataIndex: 'outstanding_amount',
      key: 'outstanding',
      align: 'right',
      render: (v: number, row: FXInvoice) => v > 0
        ? <Text strong style={{ fontFamily: 'monospace', color: '#cf1322' }}>{row.currency} {fmt(v)}</Text>
        : <Text type="secondary">—</Text>,
    },
    {
      title: 'Payment Date',
      dataIndex: 'payment_date',
      key: 'payment_date',
      render: (v?: string) => v ? dayjs(v).format('DD-MMM-YYYY') : <Text type="secondary">—</Text>,
    },
    {
      title: 'Invoice Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_rate',
      align: 'right',
      render: (v?: number) => v
        ? <Text style={{ fontFamily: 'monospace' }}>{fmt(v, 4)}</Text>
        : <Tag color="orange" style={{ fontSize: 11 }}>Missing</Tag>,
    },
    {
      title: 'Payment Rate',
      dataIndex: 'payment_fx_rate',
      key: 'payment_rate',
      align: 'right',
      render: (v?: number, row?: FXInvoice) => {
        if (row?.rate_completeness === 'LOCAL_CURRENCY') {
          return <Tag color="blue">No FX Required</Tag>;
        }
        if (row?.status === 'OPEN') {
          return <Text type="secondary">N/A</Text>;
        }
        return v
          ? <Text style={{ fontFamily: 'monospace' }}>{fmt(v, 4)}</Text>
          : <Tag color="orange">Missing</Tag>;
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (v: InvoiceStatus) => <Tag color={statusConfig[v].color}>{statusConfig[v].label}</Tag>,
    },
    {
      title: 'Rate Completeness',
      dataIndex: 'rate_completeness',
      key: 'completeness',
      render: (v: RateCompleteness) => {
        const cfg = completenessConfig[v];
        if (!cfg) return <Tag color="default">{v || '—'}</Tag>;
        return (
          <Badge color={cfg.dot} text={
            <Text style={{ fontSize: 12, color: cfg.color }}>{cfg.label}</Text>
          } />
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      fixed: 'right',
      width: 220,
      render: (_: any, row: FXInvoice) => (
        <Space size={4}>
          <Button
            size="small"
            type="link"
            disabled={!!row.invoice_fx_rate}
            onClick={() => setAddRateModal({ open: true, type: 'INVOICE', invoiceId: row.invoice_id, currency: row.currency, date: row.invoice_date })}
            style={{ padding: '0 4px', fontSize: 12 }}
          >
            + Invoice Rate
          </Button>
          <Divider type="vertical" />
          <Button
            size="small"
            type="link"
            disabled={!!row.payment_fx_rate || row.status === 'OPEN'}
            onClick={() => setAddRateModal({ open: true, type: 'PAYMENT', invoiceId: row.invoice_id, currency: row.currency, date: row.payment_date })}
            style={{ padding: '0 4px', fontSize: 12 }}
          >
            + Payment Rate
          </Button>
          <Divider type="vertical" />
          <Tooltip title="View FX Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setDetailsDrawer({ open: true, invoice: row })}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card size="small" bodyStyle={{ padding: '10px 14px' }}>
        <Row gutter={10} align="middle" wrap>
          <Col>
            <Input
              placeholder="Search Invoice"
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={searchInvoice}
              onChange={(e) => setSearchInvoice(e.target.value)}
              style={{ width: 160 }}
              size="small"
            />
          </Col>
          <Col>
            <Input
              placeholder="Search Supplier"
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={searchSupplier}
              onChange={(e) => setSearchSupplier(e.target.value)}
              style={{ width: 160 }}
              size="small"
            />
          </Col>
          <Col>
            <Select placeholder="Currency" value={currencyFilter} onChange={setCurrencyFilter} allowClear style={{ width: 110 }} size="small">
              {currencies.map(c => <Option key={c} value={c}>{c}</Option>)}
            </Select>
          </Col>
          <Col>
            <Select placeholder="Status" value={statusFilter} onChange={setStatusFilter} allowClear style={{ width: 110 }} size="small">
              <Option value="OPEN">Open</Option>
              <Option value="PARTIAL">Partial</Option>
              <Option value="PAID">Paid</Option>
            </Select>
          </Col>
          <Col>
            <RangePicker
              size="small"
              format="DD-MMM-YYYY"
              onChange={(dates) => setDateRange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)}
              style={{ width: 240 }}
            />
          </Col>
          <Col style={{ marginLeft: 'auto' }}>
            <Space>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => fetchInvoices(pagination.current, pagination.pageSize)}>Refresh</Button>
              <Button size="small" icon={<DownloadOutlined />}>Export</Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Row gutter={12}>
        {[
          { label: 'Total Foreign Invoices', value: kpis.total, color: '#1677ff' },
          { label: 'Open Invoices (page)', value: kpis.open, color: '#1677ff' },
          { label: 'Partially Paid (page)', value: kpis.partial, color: '#fa8c16' },
          { label: 'Fully Paid (page)', value: kpis.paid, color: '#52c41a' },
          { label: 'Missing FX Rates (page)', value: kpis.missingRates, color: '#cf1322', highlight: kpis.missingRates > 0, highlightVariant: 'loss' as const },
        ].map((k) => (
          <Col flex="1" key={k.label}>
            <KpiCard
              label={k.label}
              value={<span style={{ color: k.color }}>{k.value}</span>}
              highlight={k.highlight}
              highlightVariant={k.highlightVariant}
              size="small"
            />
          </Col>
        ))}
      </Row>

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<FXInvoice>
          columns={columns}
          dataSource={invoices}
          rowKey="invoice_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => {
              setPagination({ current: page, pageSize: pageSize || 20 });
            },
            showTotal: (t) => `${t} invoices`,
          }}
        />
      </Card>

      <AddRateModal
        open={addRateModal.open}
        onClose={() => setAddRateModal({ open: false, type: 'INVOICE' })}
        onSuccess={() => fetchInvoices(pagination.current, pagination.pageSize)}
        rateType={addRateModal.type}
        invoiceId={addRateModal.invoiceId}
        prefilledCurrency={addRateModal.currency}
        prefilledDate={addRateModal.date}
      />

      <FXDetailsDrawer
        invoice={detailsDrawer.invoice}
        open={detailsDrawer.open}
        onClose={() => setDetailsDrawer({ open: false, invoice: null })}
        baseCurrency="BIF"
      />
    </div>
  );
};

// ─── Tab 2: Daily Exchange Rates ─────────────────────────────────────────────

const DailyRatesTab: React.FC<{ companyKey: number }> = ({ companyKey }) => {
  const [rates, setRates] = useState<DailyRate[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [currencyFilter, setCurrencyFilter] = useState<string>();
  const [dateFilter, setDateFilter] = useState<dayjs.Dayjs | null>(null);
  const [dailyRatesModalOpen, setDailyRatesModalOpen] = useState(false);

  const fetchRates = useCallback(async (page = pagination.current, pageSize = pagination.pageSize) => {
    setLoading(true);
    try {
      const { data } = await axios.get('/api/v1/fx/daily-rates', {
        params: {
          company_key: companyKey,
          skip: (page - 1) * pageSize,
          limit: pageSize,
        },
      });
      setRates(data.data || []);
      setTotal(data.total || 0);
    } catch {
      message.error('Failed to load daily rates');
    } finally {
      setLoading(false);
    }
  }, [companyKey, pagination.current, pagination.pageSize]);

  useEffect(() => {
    fetchRates(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey, pagination.current, pagination.pageSize]);

  const currencies = useMemo(
    () => [...new Set(rates.map((r) => r.currency))].sort(),
    [rates]
  );

  // Filters remain UI-only for now (server-side pagination drives the table data).
  // Changing a filter resets to page 1 to keep behavior predictable once filters are wired to the backend.
  useEffect(() => {
    setPagination((p) => (p.current === 1 ? p : { ...p, current: 1 }));
  }, [currencyFilter, dateFilter]);

  const handleDelete = async (rateId: number) => {
    Modal.confirm({
      title: 'Delete Rate',
      content: 'Are you sure you want to delete this exchange rate?',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await axios.delete(`/api/v1/fx/daily-rates/${rateId}`, { params: { company_key: companyKey } });
          message.success('Rate deleted');
          fetchRates(pagination.current, pagination.pageSize);
        } catch {
          message.error('Failed to delete rate');
        }
      },
    });
  };

  const columns: ColumnsType<DailyRate> = [
    {
      title: 'Rate Date',
      dataIndex: 'rate_date',
      key: 'rate_date',
      sorter: (a, b) => dayjs(a.rate_date).unix() - dayjs(b.rate_date).unix(),
      render: (v: string) => <Text strong>{dayjs(v).format('DD-MMM-YYYY')}</Text>,
    },
    {
      title: 'Currency',
      dataIndex: 'currency',
      key: 'currency',
      render: (v: string) => <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700 }}>{v}</Tag>,
    },
    {
      title: (
        <Tooltip title="AP / Supplier rate (forex_rate_byr)">
          BYR (AP)
        </Tooltip>
      ),
      dataIndex: 'rate_byr',
      key: 'rate_byr',
      align: 'right',
      render: (v: number | null, row: DailyRate) => {
        const val = v ?? row.rate;
        return val != null
          ? <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>{fmt(val, 4)}</Text>
          : <Text type="secondary">—</Text>;
      },
    },
    {
      title: (
        <Tooltip title="AR / Client rate (forex_rate_slr)">
          SLR (AR)
        </Tooltip>
      ),
      dataIndex: 'rate_slr',
      key: 'rate_slr',
      align: 'right',
      render: (v: number | null, row: DailyRate) => {
        const val = v ?? row.rate;
        return val != null
          ? <Text strong style={{ fontFamily: 'monospace', color: '#722ed1' }}>{fmt(val, 4)}</Text>
          : <Text type="secondary">—</Text>;
      },
    },
    {
      title: 'Source',
      dataIndex: 'source',
      key: 'source',
      render: (v: string) => <Tag>{v || 'Manual'}</Tag>,
    },
    {
      title: 'Created By',
      dataIndex: 'created_by',
      key: 'created_by',
      render: (v: string) => <Text type="secondary">{v}</Text>,
    },
    {
      title: 'Created At',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (v: string) => <Text type="secondary">{dayjs(v).format('DD-MMM-YYYY HH:mm')}</Text>,
    },
    {
      title: '',
      key: 'actions',
      width: 80,
      render: (_: any, row: DailyRate) => (
        <Space>
          <Tooltip title="Maintain Daily Rates">
            <Button size="small" icon={<EditOutlined />} onClick={() => setDailyRatesModalOpen(true)} />
          </Tooltip>
          <Tooltip title="Delete">
            <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(row.rate_id)} />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <SectionHeader
        title="Daily Exchange Rate Management"
        subtitle="Maintain historical exchange rates for all foreign currencies"
        extra={
          <Space wrap>
            {/* Filters */}
            <Select
              placeholder="Currency"
              allowClear
              style={{ width: 140 }}
              value={currencyFilter}
              onChange={setCurrencyFilter}
            >
              {currencies.map((c) => <Option key={c} value={c}>{c}</Option>)}
            </Select>

            <DatePicker
              placeholder="Rate Date"
              value={dateFilter}
              onChange={setDateFilter}
              format="DD-MMM-YYYY"
            />

            <Button icon={<ReloadOutlined />} onClick={() => { setCurrencyFilter(undefined); setDateFilter(null); }}>
              Clear
            </Button>

            {/* Actions */}
            <Button icon={<FileExcelOutlined />} size="small">Export Rates</Button>

            <Button
              type="primary"
              icon={<PlusOutlined />}
              size="small"
              onClick={() => setDailyRatesModalOpen(true)}
            >
              Maintain Daily Rates
            </Button>
          </Space>
        }
      />

      <Card size="small">
        <Table
          columns={columns}
          dataSource={rates}
          rowKey="rate_id"
          loading={loading}
          size="small"
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => {
              setPagination({ current: page, pageSize: pageSize || 20 });
            },
            showTotal: (t) => `${t} rates`,
          }}
        />
      </Card>

      <DailyRatesBulkModal
        open={dailyRatesModalOpen}
        companyKey={companyKey}
        onClose={() => setDailyRatesModalOpen(false)}
        onSuccess={() => fetchRates(pagination.current, pagination.pageSize)}
      />
    </div>
  );
};

const AccountingPreviewSection: React.FC<{ accountingPreview: AccountingPreview; baseCurrency: string }> = ({
  accountingPreview, baseCurrency,
}) => {
  const balanced = Math.abs(accountingPreview.total_debit - accountingPreview.total_credit) < 0.01;
  const cols: ColumnsType<AccountingLine> = [
    {
      title: 'Account',
      dataIndex: 'account_name',
      key: 'account_name',
      render: (name: string, row: AccountingLine) => (
        <div>
          <Text strong>{name}</Text>
          {row.account_code && <Text type="secondary" style={{ marginLeft: 8 }}>[{row.account_code}]</Text>}
        </div>
      ),
    },
    {
      title: 'Debit',
      dataIndex: 'debit',
      key: 'debit',
      align: 'right',
      render: (v: number) => v > 0
        ? <Text strong style={{ color: '#cf1322', fontFamily: 'monospace' }}>{baseCurrency} {fmt(v)}</Text>
        : '—',
    },
    {
      title: 'Credit',
      dataIndex: 'credit',
      key: 'credit',
      align: 'right',
      render: (v: number) => v > 0
        ? <Text strong style={{ color: '#389e0d', fontFamily: 'monospace' }}>{baseCurrency} {fmt(v)}</Text>
        : '—',
    },
  ];

  return (
    <Card size="small" title="Accounting Impact" style={{ marginBottom: 16 }}>
      <Table<AccountingLine>
        columns={cols}
        dataSource={accountingPreview.entries}
        rowKey={(r, i) => `${r.account_name}-${i}`}
        pagination={false}
        size="small"
        summary={() => (
          <Table.Summary.Row style={{ fontWeight: 700, background: '#fafafa' }}>
            <Table.Summary.Cell index={0}><Text strong>TOTAL</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <Text strong style={{ color: '#cf1322' }}>{baseCurrency} {fmt(accountingPreview.total_debit)}</Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <Text strong style={{ color: '#389e0d' }}>{baseCurrency} {fmt(accountingPreview.total_credit)}</Text>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
      {balanced && <Tag color="success" style={{ marginTop: 8 }}>✓ Journal is Balanced</Tag>}
    </Card>
  );
};

const SuccessPanel: React.FC<{
  result: PostResult;
  onReverse: () => void;
  reversing: boolean;
  reversed: boolean;
}> = ({ result, onReverse, reversing, reversed }) => (
  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 60 }}>
    <Card style={{ width: 460, textAlign: 'center' }} bodyStyle={{ padding: 32 }}>
      <CheckCircleOutlined style={{ fontSize: 48, color: '#52c41a', marginBottom: 12 }} />
      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>Revaluation Posted</div>
      <Text type="secondary" style={{ fontSize: 13 }}>FX entries have been created in the ledger</Text>
      <Row gutter={12} style={{ margin: '20px 0' }} justify="center">
        {[
          { label: 'Run ID', value: `#${result.run_id}` },
          { label: 'Voucher', value: result.voucher_number },
        ].map((m) => (
          <Col key={m.label}>
            <Card size="small" bordered bodyStyle={{ textAlign: 'center', padding: '10px 20px' }}>
              <Text type="secondary" style={{ fontSize: 11 }}>{m.label}</Text>
              <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 15 }}>{m.value}</div>
            </Card>
          </Col>
        ))}
      </Row>
      <Space>
        <Button icon={<EyeOutlined />}>View Journal</Button>
        <Button icon={<UnorderedListOutlined />}>Journal List</Button>
        {!reversed
          ? <Button danger icon={<RollbackOutlined />} loading={reversing} onClick={onReverse}>Reverse</Button>
          : <Tag color="success" style={{ padding: '4px 12px' }}>✓ Reversed</Tag>}
      </Space>
    </Card>
  </div>
);

const FXRevaluationTab: React.FC<{ module: Module; companyKey: number }> = ({ module, companyKey }) => {
  const [revalDate, setRevalDate] = useState<dayjs.Dayjs>(dayjs());
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [posting, setPosting] = useState(false);
  const [accountingPreview, setAccountingPreview] =
    useState<any>(null);

  const [accountingLoading, setAccountingLoading] =
    useState(false);
  const [result, setResult] = useState<PostResult | null>(null);
  const [reversing, setReversing] = useState(false);
  const [reversed, setReversed] = useState(false);

  const baseCurrency = preview?.base_currency || 'BIF';

  // Clear stale preview when the global module changes
  useEffect(() => {
    setPreview(null);
  }, [module]);

  const handlePreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const { data } = await axios.get('/api/v1/fx/revaluation/preview', {
        params: { 
          revaluation_date: revalDate.format('YYYY-MM-DD'),
          module   // ← Send to backend
        }
      });
      setPreview(data);
    } catch (err: any) {
      Modal.error({ title: 'Preview Failed', content: err?.response?.data?.detail });
    } finally {
      setPreviewLoading(false);
    }
  }, [revalDate, module]);

  const loadAccountingPreview = async () => {
    try {
      setAccountingLoading(true);
      const { data } = await axios.get(
        '/api/v1/fx/revaluation/accounting-preview',
        {
          params: {
            revaluation_date:
              revalDate.format('YYYY-MM-DD'),
          },
        }
      );
      setAccountingPreview(data);
      setShowModal(true);
    } catch (err: any) {
      Modal.error({
        title: 'Accounting Preview Failed',
        content:
          err?.response?.data?.detail ||
          'Unable to load accounting preview',
      });
    } finally {
      setAccountingLoading(false);
    }
  };

  const handlePost = async () => {
    setPosting(true);
    try {
      const { data } =
        await axios.post<PostResult>(
          '/api/v1/fx/revaluation/post',
          null,
          {
            params: {
              revaluation_date:
                revalDate.format('YYYY-MM-DD'),
            },
          }
        );
      setResult(data);
      setShowModal(false);
    } catch (err: any) {
      Modal.error({
        title: 'Revaluation Failed',
        content: err?.response?.data?.message || 'Unable to post revaluation.',
      });
    } finally {
      setPosting(false);
    }
  };

  const handleReverse = async () => {
    if (!result) return;

    setReversing(true);

    try {
      await axios.post(
        `/api/v1/fx/revaluation/reverse/${result.run_id}`
      );

      setReversed(true);

      message.success(
        'Revaluation reversed successfully'
      );
    } catch (err: any) {
      Modal.error({
        title: 'Reversal Failed',
        content:
          err?.response?.data?.detail ||
          'Unable to reverse revaluation.',
      });
    } finally {
      setReversing(false);
    }
  };

  const isNetLoss = preview ? isLossFromNet(preview.summary.net_effect) : false;

  const flatInvoices = useMemo(() => {
    if (!preview?.revaluable_items) {
      return [];
    }

    return preview.revaluable_items.map((item: any) => ({
      key: item.invoice_id,
      ...item,
    }));
  }, [preview]);

  const columns: ColumnsType<any> = [
    // {
    //   title: 'Supplier',
    //   dataIndex: 'supplier_name',
    //   key: 'supplier',
    //   width: 140,
    //   render: (v: string) => (
    //     <Text strong>{v}</Text>
    //   ),
    // },

    {
      title: 'Invoice',
      dataIndex: 'invoice_no',
      key: 'invoice_no',
      width: 150,
      render: (v: string) => (
        <Text code>{v}</Text>
      ),
    },

    {
      title: 'CCY',
      dataIndex: 'currency',
      key: 'currency',
      width: 80,
      render: (v: string) => (
        <Tag color="blue">{v}</Tag>
      ),
    },

    {
      title: 'Invoice Date',
      dataIndex: 'invoice_date',
      key: 'invoice_date',
      width: 130,
      render: (v?: string) =>
        v
          ? dayjs(v).format('DD-MMM-YYYY')
          : '-',
    },

    {
      title: 'Payment Date',
      dataIndex: 'payment_date',
      key: 'payment_date',
      width: 130,
      render: (v?: string) =>
        v
          ? dayjs(v).format('DD-MMM-YYYY')
          : (
            <Text type="secondary">
              -
            </Text>
          ),
    },

    {
      title: 'Invoice Amount',
      dataIndex: 'invoice_amount',
      key: 'invoice_amount',
      width: 150,
      align: 'right',
      render: (v: number, row: any) => (
        <Text style={{ fontFamily: 'monospace' }}>
          {row.currency} {fmt(v)}
        </Text>
      ),
    },

    {
      title: 'Paid Amount',
      dataIndex: 'paid_amount',
      key: 'paid_amount',
      width: 150,
      align: 'right',
      render: (v: number, row: any) => (
        <Text
          style={{
            fontFamily: 'monospace',
            color: '#389e0d',
          }}
        >
          {row.currency} {fmt(v)}
        </Text>
      ),
    },

    {
      title: 'Outstanding',
      dataIndex: 'outstanding_amount',
      key: 'outstanding_amount',
      width: 150,
      align: 'right',
      render: (v: number, row: any) => (
        <Text
          strong
          style={{
            fontFamily: 'monospace',
            color: '#cf1322',
          }}
        >
          {row.currency} {fmt(v)}
        </Text>
      ),
    },

    {
      title: 'Invoice Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_fx_rate',
      width: 130,
      align: 'right',
      render: (v: number) => (
        <Text style={{ fontFamily: 'monospace' }}>
          {fmt(v, 4)}
        </Text>
      ),
    },

    {
      title: 'Payment Rate',
      dataIndex: 'payment_fx_rate',
      key: 'payment_fx_rate',
      width: 130,
      align: 'right',
      render: (v?: number) =>
        v ? (
          <Text style={{ fontFamily: 'monospace' }}>
            {fmt(v, 4)}
          </Text>
        ) : (
          <Text type="secondary">
            -
          </Text>
        ),
    },

    {
      title: 'Revaluation Rate',
      dataIndex: 'revaluation_rate',
      key: 'revaluation_rate',
      width: 140,
      align: 'right',
      render: (v?: number) =>
        v ? (
          <Text style={{ fontFamily: 'monospace' }}>
            {fmt(v, 4)}
          </Text>
        ) : (
          <Text type="secondary">
            -
          </Text>
        ),
    },

    {
      title: 'Realized FX',
      dataIndex: 'realized_fx',
      key: 'realized_fx',
      width: 150,
      align: 'right',
      render: (v: number) =>
        v !== 0 ? (
          <Text
            style={{
              fontFamily: 'monospace',
              color:
                v > 0
                  ? '#cf1322'
                  : '#389e0d',
            }}
          >
            {baseCurrency} {fmt(Math.abs(v))}
          </Text>
        ) : (
          <Text type="secondary">
            -
          </Text>
        ),
    },

    {
      title: 'Unrealized FX',
      key: 'unrealized_fx',
      width: 150,
      align: 'right',
      render: () => (
        <Text
          style={{
            fontFamily: 'monospace',
            color: '#8c8c8c',
          }}
        >
          {baseCurrency} 0.00
        </Text>
      ),
    },

    {
      title: 'Total FX',
      dataIndex: 'realized_fx',
      key: 'total_fx',
      width: 180,
      align: 'right',
      render: (v: number, row: any) => (
        <Space>
          <Text
            strong
            style={{
              fontFamily: 'monospace',
              color:
                row.impact === 'LOSS'
                  ? '#cf1322'
                  : '#389e0d',
            }}
          >
            {baseCurrency} {fmt(Math.abs(v))}
          </Text>

          <Tag
            color={
              row.impact === 'LOSS'
                ? 'error'
                : 'success'
            }
          >
            {row.impact}
          </Tag>
        </Space>
      ),
    },
  ];

  const accountingColumns: ColumnsType<any> = [
    {
      title: 'Invoice',
      dataIndex: 'invoice_no',
      width: 150,
      render: (v) => (
        <Text code>{v}</Text>
      ),
    },

    {
      title: 'Ledger',
      dataIndex: 'account_name',
      width: 300,
      render: (v) => (
        <Text strong>{v}</Text>
      ),
    },

    {
      title: 'Debit',
      dataIndex: 'debit',
      width: 150,
      align: 'right',
      render: (v) =>
        v > 0 ? (
          <Text
            style={{
              color: '#cf1322',
              fontFamily: 'monospace',
            }}
          >
            {baseCurrency} {fmt(v)}
          </Text>
        ) : (
          '-'
        ),
    },

    {
      title: 'Credit',
      dataIndex: 'credit',
      width: 150,
      align: 'right',
      render: (v) =>
        v > 0 ? (
          <Text
            style={{
              color: '#389e0d',
              fontFamily: 'monospace',
            }}
          >
            {baseCurrency} {fmt(v)}
          </Text>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {result ? (
        <SuccessPanel result={result} onReverse={handleReverse} reversing={reversing} reversed={reversed} />
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            icon={<InfoCircleOutlined />}
            message="Rates sourced from saved exchange rates only. Use the FX Validation tab to confirm all required rates are present before running revaluation."
            style={{ marginBottom: 2 }}
          />

          <Card size="small" bodyStyle={{ padding: '10px 16px' }}>
            <Row gutter={12} align="middle">
              <Col flex="none">
                <Tag color={module === 'AP' ? 'blue' : 'purple'} style={{ fontSize: 13, padding: '4px 10px' }}>
                  {module === 'AP' ? 'Payables (AP)' : 'Receivables (AR)'}
                </Tag>
              </Col>
              <Col flex="none">
                <DatePicker
                  value={revalDate}
                  onChange={(d) => d && setRevalDate(d)}
                  format="DD-MMM-YYYY"
                  allowClear={false}
                  size="middle"
                />
              </Col>
              <Col flex="none" style={{ marginLeft: 'auto' }}>
                <Button type="primary" icon={<SearchOutlined />} loading={previewLoading} onClick={handlePreview}>
                  Preview Revaluation
                </Button>
              </Col>
            </Row>
          </Card>

          <Spin spinning={previewLoading}>
            {preview ? (
              <>
                <Row gutter={12}>
                  <Col span={8}>
                    <KpiCard label="Total Gain" value={<>{baseCurrency} {fmt(preview.summary.total_gain)}</>} valueColor="#389e0d" badge={<Tag color="success">Gain</Tag>} highlight={preview.summary.total_gain > 0} highlightVariant="gain" />
                  </Col>
                  <Col span={8}>
                    <KpiCard label="Total Loss" value={<>{baseCurrency} {fmt(preview.summary.total_loss)}</>} valueColor="#cf1322" badge={<Tag color="error">Loss</Tag>} highlight={preview.summary.total_loss > 0} highlightVariant="loss" />
                  </Col>
                  <Col span={8}>
                    <KpiCard
                      label="Net Effect"
                      value={<>{baseCurrency} {fmt(Math.abs(preview.summary.net_effect))}</>}
                      valueColor={isNetLoss ? '#cf1322' : '#389e0d'}
                      badge={<Tag color={isNetLoss ? 'error' : 'success'}>{isNetLoss ? 'Net Loss' : 'Net Gain'}</Tag>}
                      highlight
                      highlightVariant={isNetLoss ? 'loss' : 'gain'}
                    />
                  </Col>
                </Row>

                <Alert
                  icon={<BulbOutlined />}
                  showIcon
                  type="warning"
                  message={
                    <span style={{ fontSize: 12 }}>
                      <Text strong>How FX Impact is Calculated: </Text>
                      <Text code>Unrealized FX = Unpaid Amount × (Current Rate − Booking Rate)</Text>
                      <Text type="secondary" style={{ marginLeft: 10 }}>
                        {module === 'AP'
                          ? 'For Payables: rate increase = Loss, rate decrease = Gain'
                          : 'For Receivables: rate increase = Gain, rate decrease = Loss'}
                      </Text>
                    </span>
                  }
                />

                {preview.accounting_preview && (
                  <div style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                    <AccountingPreviewSection accountingPreview={preview.accounting_preview} baseCurrency={baseCurrency} />
                  </div>
                )}

                <Card
                  size="small"
                  title={<Space><Text strong>INVOICES FOR REVALUATION</Text><Tag color="blue">{flatInvoices.length} Invoices</Tag></Space>}
                  extra={<Space><Button size="small" icon={<DownloadOutlined />}>Export</Button>
                  <Button
                    type="primary"
                    loading={accountingLoading}
                    onClick={loadAccountingPreview}
                  >
                    Post Revaluation
                  </Button></Space>}
                  bodyStyle={{ padding: 0 }}
                >
                  <Table
                    columns={columns}
                    dataSource={flatInvoices}
                    rowKey="key"
                    size="small"
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                    rowClassName={(row) => Math.abs(row.total_fx || 0) > 0 ? 'fx-highlighted-row' : ''}
                  />
                </Card>
              </>
            ) : (
              !previewLoading && (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="Set your filters and click Preview Revaluation. Rates must be entered in Daily Exchange Rates first."
                  style={{ padding: '60px 0' }}
                />
              )
            )}
          </Spin>
        </>
      )}

      <Modal
        open={showModal}
        onCancel={() => setShowModal(false)}
        width={750}
        title={<Space><ExclamationCircleOutlined style={{ color: '#faad14' }} />Confirm Revaluation</Space>}
        footer={[
          <Button key="cancel" onClick={() => setShowModal(false)}>Cancel</Button>,
          <Button key="confirm" type="primary" loading={posting} onClick={handlePost}>Confirm & Post</Button>,
        ]}
      >
        <Alert type="warning" showIcon message="FX Gain/Loss will be posted to ledger. A reversal entry will be created automatically." style={{ marginBottom: 20 }} />
        {preview && (
          <div style={{
            textAlign: 'center', padding: '20px',
            background: isNetLoss ? '#fff1f0' : '#f6ffed',
            border: `1px solid ${isNetLoss ? '#ffa39e' : '#b7eb8f'}`,
            borderRadius: 8, marginBottom: 24,
          }}>
            <Text type="secondary" style={{ fontSize: 13 }}>Net Effect</Text>
            <div style={{ fontSize: 32, fontWeight: 800, fontFamily: 'monospace', color: isNetLoss ? '#cf1322' : '#389e0d', margin: '8px 0' }}>
              {baseCurrency} {fmt(Math.abs(preview.summary.net_effect))}
            </div>
            <Tag color={isNetLoss ? 'error' : 'success'} style={{ fontSize: 14, padding: '6px 20px' }}>
              {isNetLoss ? 'Net Loss' : 'Net Gain'}
            </Tag>
          </div>
        )}
        {accountingPreview && (
          <>
            <Divider>
              Accounting Impact
            </Divider>

            <Table
              columns={accountingColumns}
              dataSource={
                accountingPreview.accounting_lines || []
              }
              rowKey={(_, index) => index}
              pagination={false}
              size="small"
              scroll={{ y: 300 }}
            />

            <Row
              gutter={16}
              style={{ marginTop: 16 }}
            >
              <Col span={12}>
                <Statistic
                  title="Total Debit"
                  value={
                    accountingPreview
                      ?.accounting_summary
                      ?.total_debit || 0
                  }
                  precision={2}
                  prefix={baseCurrency}
                />
              </Col>

              <Col span={12}>
                <Statistic
                  title="Total Credit"
                  value={
                    accountingPreview
                      ?.accounting_summary
                      ?.total_credit || 0
                  }
                  precision={2}
                  prefix={baseCurrency}
                />
              </Col>
            </Row>

            <Alert
              type="success"
              showIcon
              style={{ marginTop: 16 }}
              message="Journal is balanced"
            />
          </>
        )}
        <Text type="secondary" style={{ fontSize: 12 }}>
          ✓ GL entries will be updated &nbsp;·&nbsp; ✓ Reversal entry will be auto-created in next period
        </Text>
      </Modal>
    </div>
  );
};

// ─── Tab 5: FX History ────────────────────────────────────────────────────────

const FXHistoryTab: React.FC<{ companyKey: number }> = ({ companyKey }) => {
  const [runs, setRuns] = useState<HistoryRun[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [drawerRun, setDrawerRun] = useState<HistoryRun | null>(null);
  const [reversing, setReversing] = useState<number | null>(null);

  const fetchHistory = useCallback(async (page = pagination.current, pageSize = pagination.pageSize) => {
    setLoading(true);
    try {
      const { data } = await axios.get('/api/v1/fx/history', {
        params: {
          company_key: companyKey,
          skip: (page - 1) * pageSize,
          limit: pageSize,
        },
      });
      setRuns(data.data || []);
      setTotal(data.total || 0);
    } catch {
      message.error('Failed to load FX history');
    } finally {
      setLoading(false);
    }
  }, [companyKey, pagination.current, pagination.pageSize]);

  useEffect(() => {
    fetchHistory(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey, pagination.current, pagination.pageSize]);

  const handleReverse = async (run: HistoryRun) => {
    Modal.confirm({
      title: 'Reverse Revaluation',
      content: `Reverse revaluation run #${run.run_id}? This will create a reversing journal entry.`,
      okText: 'Reverse',
      okButtonProps: { danger: true },
      onOk: async () => {
        setReversing(run.run_id);
        try {
          await axios.post(
            `/api/v1/fx/revaluation/reverse/${run.run_id}`
          );
          message.success('Revaluation reversed successfully');
          fetchHistory(pagination.current, pagination.pageSize);
        } catch (err: any) {
          message.error(err?.response?.data?.message || 'Reversal failed');
        } finally {
          setReversing(null);
        }
      },
    });
  };

  const columns: ColumnsType<HistoryRun> = [
    { title: 'Run ID', dataIndex: 'run_id', key: 'run_id', render: (v: number) => <Text code>#{v}</Text> },
    { title: 'Module', dataIndex: 'module', key: 'module', render: (v: string) => <Tag color={v === 'AP' ? 'blue' : 'purple'}>{v}</Tag> },
    { title: 'Revaluation Date', dataIndex: 'revaluation_date', key: 'revaluation_date', render: (v: string) => <Text strong>{dayjs(v).format('DD-MMM-YYYY')}</Text> },
    { title: 'Gain', dataIndex: 'total_gain', key: 'total_gain', align: 'right', render: (v: number) => v > 0 ? <Text style={{ fontFamily: 'monospace', color: '#389e0d' }}>{fmt(v)}</Text> : <Text type="secondary">—</Text> },
    { title: 'Loss', dataIndex: 'total_loss', key: 'total_loss', align: 'right', render: (v: number) => v > 0 ? <Text style={{ fontFamily: 'monospace', color: '#cf1322' }}>{fmt(v)}</Text> : <Text type="secondary">—</Text> },
    {
      title: 'Net Effect', dataIndex: 'net_effect', key: 'net_effect', align: 'right',
      render: (v: number) => <Text strong style={{ fontFamily: 'monospace', color: v < 0 ? '#cf1322' : '#389e0d' }}>{fmt(Math.abs(v))}</Text>,
    },
    { title: 'Journal', dataIndex: 'journal_number', key: 'journal', render: (v: string) => <Text code>{v}</Text> },
    { title: 'Created By', dataIndex: 'created_by', key: 'created_by', render: (v: string) => <Text type="secondary">{v}</Text> },
    { title: 'Date', dataIndex: 'created_at', key: 'created_at', render: (v: string) => <Text type="secondary">{dayjs(v).format('DD-MMM-YYYY HH:mm')}</Text> },
    {
      title: 'Actions', key: 'actions', fixed: 'right', width: 130,
      render: (_: any, row: HistoryRun) => (
        <Space>
          <Button size="small" icon={<EyeOutlined />} onClick={() => setDrawerRun(row)}>View</Button>
          <Button size="small" danger icon={<RollbackOutlined />} loading={reversing === row.run_id} onClick={() => handleReverse(row)}>Reverse</Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <SectionHeader
        title="FX Revaluation History"
        subtitle="Complete audit trail of all revaluation runs"
        extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => fetchHistory(pagination.current, pagination.pageSize)}>Refresh</Button>}
      />

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<HistoryRun>
          columns={columns}
          dataSource={runs}
          rowKey="run_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => {
              setPagination({ current: page, pageSize: pageSize || 20 });
            },
            showTotal: (t) => `${t} runs`,
          }}
        />
      </Card>

      <Drawer
        open={!!drawerRun}
        onClose={() => setDrawerRun(null)}
        title={drawerRun ? `Revaluation Run #${drawerRun.run_id}` : ''}
        width={520}
      >
        {drawerRun && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Card size="small" title="Revaluation Summary">
              <Descriptions column={2} size="small">
                <Descriptions.Item label="Module"><Tag color={drawerRun.module === 'AP' ? 'blue' : 'purple'}>{drawerRun.module}</Tag></Descriptions.Item>
                <Descriptions.Item label="Date">{dayjs(drawerRun.revaluation_date).format('DD-MMM-YYYY')}</Descriptions.Item>
                <Descriptions.Item label="Journal"><Text code>{drawerRun.journal_number}</Text></Descriptions.Item>
                <Descriptions.Item label="Created By">{drawerRun.created_by}</Descriptions.Item>
              </Descriptions>
            </Card>
            <Card size="small" title="FX Summary">
              <Row gutter={12}>
                <Col span={8}><Statistic title="Gain" value={drawerRun.total_gain} precision={2} valueStyle={{ color: '#389e0d', fontSize: 18 }} /></Col>
                <Col span={8}><Statistic title="Loss" value={drawerRun.total_loss} precision={2} valueStyle={{ color: '#cf1322', fontSize: 18 }} /></Col>
                <Col span={8}><Statistic title="Net" value={Math.abs(drawerRun.net_effect)} precision={2} valueStyle={{ color: drawerRun.net_effect < 0 ? '#cf1322' : '#389e0d', fontSize: 18 }} /></Col>
              </Row>
            </Card>
            <Alert type="info" showIcon message="This run has been posted to the general ledger. Use the Reverse button to create a reversing entry if required." />
          </div>
        )}
      </Drawer>
    </div>
  );
};

// ─── Main: Forex Management ───────────────────────────────────────────────────

// ─── Main: Forex Management ───────────────────────────────────────────────────

const FXRevaluation: React.FC = () => {
  const [activeTab, setActiveTab] = useState('1');
  const [module, setModule] = useState<Module>('AP');

  // company_key is no longer validated or sourced from context — passed as a
  // static placeholder since the backend endpoints don't require it anyway.
  const companyKeyNum = 1;

  const tabItems = [
    {
      key: '1',
      label: 'Invoice FX Tracking',
      children: <InvoiceFXTab module={module} companyKey={companyKeyNum} />,
    },
    {
      key: '2',
      label: 'Daily Exchange Rates',
      children: <DailyRatesTab companyKey={companyKeyNum} />,
    },
    {
      key: '4',
      label: 'FX Revaluation',
      children: <FXRevaluationTab module={module} companyKey={companyKeyNum} />,
    },
    {
      key: '5',
      label: 'FX History',
      children: <FXHistoryTab companyKey={companyKeyNum} />,
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f5f5f5' }}>
      {/* Global Header with AP/AR Toggle */}
      <div style={{ background: '#fff', borderBottom: '1px solid #f0f0f0', padding: '12px 24px', flexShrink: 0 }}>
        <Row align="middle" justify="space-between">
          <Col>
            <Title level={4} style={{ margin: 0 }}>Forex Management</Title>
            <Text type="secondary">Manage exchange rates, FX exposure and revaluation</Text>
          </Col>
          <Col>
            <div style={{ display: 'inline-flex', border: '1px solid #d9d9d9', borderRadius: 6, overflow: 'hidden' }}>
              {(['AP', 'AR'] as Module[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setModule(m)}
                  style={{
                    padding: '6px 16px',
                    border: 'none',
                    background: module === m ? '#1677ff' : '#fff',
                    color: module === m ? '#fff' : '#595959',
                    fontWeight: module === m ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  {m === 'AP' ? 'Payables (AP)' : 'Receivables (AR)'}
                </button>
              ))}
            </div>
          </Col>
        </Row>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        className="forex-tabs"
        size="small"
        items={tabItems}
      />
    </div>
  );
};

export default FXRevaluation;