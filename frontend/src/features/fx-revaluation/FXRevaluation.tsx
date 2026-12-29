import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/fx-revaluation/FXRevaluation.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '@/lib/api';
import { todayYmd } from '@/lib/dateFormat';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Empty,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BulbOutlined,
  CheckCircleOutlined,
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
  SettingOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import DailyRatesBulkModal from './components/DailyRatesBulkModal';
import { formatCurrency, getCurrencySymbol, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;

// ─── Constants ────────────────────────────────────────────────────────────────

// Only Payables (AP) is supported now.
const MODULE = 'AP';
const COMPANY_KEY = 1;

// ─── Types ────────────────────────────────────────────────────────────────────

type InvoiceStatus = 'OPEN' | 'PARTIAL' | 'PAID';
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

interface DailyRate {
  rate_id: number;
  rate_date: string;
  currency: string;
  rate: number | null;
  rate_byr: number | null; // AP / supplier
  rate_slr: number | null; // AR / client
  rate_avg: number | null; // invoice FX conversion
  source: string;
  created_by: string;
  created_at: string;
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
  outstanding_amount?: number;
  invoice_fx_rate: number;
  payment_fx_rate?: number | null;
  revaluation_rate?: number | null;
  realized_fx: number;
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
}

interface PostResult {
  run_id: number;
  journal_id: number;
  voucher_number: string;
  message: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (n: number | undefined | null, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode });
const fmtRate = (n: number | undefined | null, currencyCode?: string | null) => {
  const rate = Number(n ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });
  const symbol = currencyCode ? getCurrencySymbol(currencyCode) : undefined;
  return symbol ? `${symbol} ${rate}` : rate;
};

/** NestJS returns { message } (string or string[]); older code used { detail }. */
const getErrorMessage = (err: any, fallback: string): string => {
  const m = err?.response?.data?.message ?? err?.response?.data?.detail;
  if (Array.isArray(m)) return m.join(', ');
  return m || fallback;
};

const isMappingMissing = (msg: string) => /mapping not configured/i.test(msg);

const statusConfig: Record<InvoiceStatus, { color: string; label: string }> = {
  OPEN: { color: 'blue', label: 'OPEN' },
  PARTIAL: { color: 'orange', label: 'PARTIAL' },
  PAID: { color: 'green', label: 'PAID' },
};

const completenessConfig: Record<RateCompleteness, { color: string; label: string }> = {
  COMPLETE: { color: '#52c41a', label: 'Complete' },
  LOCAL_CURRENCY: { color: '#1677ff', label: 'Local currency' },
  MISSING_INVOICE: { color: '#fa8c16', label: 'Missing Invoice Rate' },
  MISSING_PAYMENT: { color: '#fa8c16', label: 'Missing Payment Rate' },
  MISSING_BOTH: { color: '#f5222d', label: 'Missing Both Rates' },
};

// ─── Shared Sub-Components ───────────────────────────────────────────────────

const SectionHeader: React.FC<{ title: string; subtitle?: string; extra?: React.ReactNode }> = ({
  title,
  subtitle,
  extra,
}) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
    <div>
      <span style={{ fontSize: 13, fontWeight: 700, color: '#1f1f1f' }}>{title}</span>
      {subtitle && (
        <Text type="secondary" style={{ fontSize: 11, marginLeft: 8 }}>
          {subtitle}
        </Text>
      )}
    </div>
    {extra}
  </div>
);

const Stat: React.FC<{
  label: string;
  value: React.ReactNode;
  color?: string;
  highlight?: 'gain' | 'loss' | 'warn';
  badge?: React.ReactNode;
}> = ({ label, value, color, highlight, badge }) => {
  const bg = { gain: '#f6ffed', loss: '#fff1f0', warn: '#fffbe6' };
  const border = { gain: '#b7eb8f', loss: '#ffa39e', warn: '#ffe58f' };
  return (
    <Card
      size="small"
      style={{
        height: '100%',
        background: highlight ? bg[highlight] : '#fafafa',
        borderColor: highlight ? border[highlight] : undefined,
      }}
      bodyStyle={{ padding: '6px 10px' }}
    >
      <Text type="secondary" style={{ fontSize: 11, display: 'block', lineHeight: 1.3 }}>
        {label}
      </Text>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 16, fontWeight: 700, fontFamily: 'monospace', color: color || '#1f1f1f' }}>
          {value}
        </span>
        {badge}
      </div>
    </Card>
  );
};

// ─── Tab 1: Invoice FX Tracking (read-only) ───────────────────────────────────

const InvoiceFXTab: React.FC = () => {
  const [invoices, setInvoices] = useState<FXInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | undefined>();
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );

  const fetchInvoices = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const { data } = await api.get('/fx/invoices', {
          params: { module: MODULE, skip: (page - 1) * pageSize, limit: pageSize },
        });
        setInvoices(data.data || []);
        setTotal(data.total || 0);
      } catch (err) {
        console.error(err);
        message.error(getErrorMessage(err, 'Failed to load invoices'));
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize],
  );

  useEffect(() => {
    fetchInvoices(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize]);

  const currencies = useMemo(() => [...new Set(invoices.map((i) => i.currency))], [invoices]);

  // Filters apply to the rows on the current page.
  const filtered = useMemo(() => {
    return invoices.filter((i) => {
      if (searchInvoice && !i.invoice_no?.toLowerCase().includes(searchInvoice.toLowerCase())) return false;
      if (searchSupplier && !i.supplier_name?.toLowerCase().includes(searchSupplier.toLowerCase())) return false;
      if (currencyFilter && i.currency !== currencyFilter) return false;
      if (statusFilter && i.status !== statusFilter) return false;
      if (dateRange) {
        const d = dayjs(i.invoice_date);
        if (d.isBefore(dateRange[0], 'day') || d.isAfter(dateRange[1], 'day')) return false;
      }
      return true;
    });
  }, [invoices, searchInvoice, searchSupplier, currencyFilter, statusFilter, dateRange]);

  const kpis = useMemo(
    () => ({
      total,
      open: invoices.filter((i) => i.status === 'OPEN').length,
      partial: invoices.filter((i) => i.status === 'PARTIAL').length,
      paid: invoices.filter((i) => i.status === 'PAID').length,
      missingRates: invoices.filter(
        (i) => i.rate_completeness !== 'COMPLETE' && i.rate_completeness !== 'LOCAL_CURRENCY',
      ).length,
    }),
    [invoices, total],
  );

  const columns: ColumnsType<FXInvoice> = [
    {
      title: 'Supplier',
      dataIndex: 'supplier_name',
      key: 'supplier',
      width: 180,
      ellipsis: true,
      render: (v: string) => <Text strong style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Invoice No',
      dataIndex: 'invoice_no',
      key: 'invoice_no',
      render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text>,
    },
    {
      title: 'CCY',
      dataIndex: 'currency',
      key: 'currency',
      width: 64,
      render: (v: string) => <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700, margin: 0 }}>{v}</Tag>,
    },
    {
      title: 'Inv Date',
      dataIndex: 'invoice_date',
      key: 'invoice_date',
      render: (v: string) => dayjs(v).format('DD/MM/YYYY'),
    },
    {
      title: 'Amount',
      dataIndex: 'invoice_amount',
      key: 'invoice_amount',
      align: 'right',
      render: (v: number, row) => <Text style={{ fontFamily: 'monospace' }}>{fmt(v, row.currency)}</Text>,
    },
    {
      title: 'Paid',
      dataIndex: 'paid_amount',
      key: 'paid_amount',
      align: 'right',
      render: (v: number, row) =>
        v > 0 ? (
          <Text style={{ fontFamily: 'monospace', color: '#389e0d' }}>{fmt(v, row.currency)}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Outstanding',
      dataIndex: 'outstanding_amount',
      key: 'outstanding',
      align: 'right',
      render: (v: number, row) =>
        v > 0 ? (
          <Text strong style={{ fontFamily: 'monospace', color: '#cf1322' }}>{fmt(v, row.currency)}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Pay Date',
      dataIndex: 'payment_date',
      key: 'payment_date',
      render: (v?: string) => (v ? dayjs(v).format('DD/MM/YYYY') : <Text type="secondary">—</Text>),
    },
    {
      title: 'Inv Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_rate',
      align: 'right',
      render: (v?: number) =>
        v ? (
          <Text style={{ fontFamily: 'monospace' }}>{fmtRate(v, getDefaultCurrencyCode())}</Text>
        ) : (
          <Tag color="orange" style={{ margin: 0 }}>Missing</Tag>
        ),
    },
    {
      title: 'Pay Rate',
      dataIndex: 'payment_fx_rate',
      key: 'payment_rate',
      align: 'right',
      render: (v: number | undefined, row) => {
        if (row.rate_completeness === 'LOCAL_CURRENCY') return <Tag color="blue" style={{ margin: 0 }}>No FX</Tag>;
        if (row.status === 'OPEN') return <Text type="secondary">N/A</Text>;
        return v ? (
          <Text style={{ fontFamily: 'monospace' }}>{fmtRate(v, getDefaultCurrencyCode())}</Text>
        ) : (
          <Tag color="orange" style={{ margin: 0 }}>Missing</Tag>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      render: (v: InvoiceStatus) => <Tag color={statusConfig[v]?.color} style={{ margin: 0 }}>{statusConfig[v]?.label ?? v}</Tag>,
    },
    {
      title: 'Rates',
      dataIndex: 'rate_completeness',
      key: 'completeness',
      render: (v: RateCompleteness) => {
        const cfg = completenessConfig[v];
        if (!cfg) return <Tag style={{ margin: 0 }}>{v || '—'}</Tag>;
        return <Badge color={cfg.color} text={<Text style={{ fontSize: 11, color: cfg.color }}>{cfg.label}</Text>} />;
      },
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Card size="small" bodyStyle={{ padding: '6px 10px' }}>
        <Row gutter={[8, 6]} align="middle" wrap>
          <Col>
            <Input
              placeholder="Invoice"
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={searchInvoice}
              onChange={(e) => setSearchInvoice(e.target.value)}
              style={{ width: 140 }}
              size="small"
              allowClear
            />
          </Col>
          <Col>
            <Input
              placeholder="Supplier"
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={searchSupplier}
              onChange={(e) => setSearchSupplier(e.target.value)}
              style={{ width: 140 }}
              size="small"
              allowClear
            />
          </Col>
          <Col>
            <Select placeholder="Currency" value={currencyFilter} onChange={setCurrencyFilter} allowClear style={{ width: 100 }} size="small">
              {currencies.map((c) => <Option key={c} value={c}>{c}</Option>)}
            </Select>
          </Col>
          <Col>
            <Select placeholder="Status" value={statusFilter} onChange={setStatusFilter} allowClear style={{ width: 100 }} size="small">
              <Option value="OPEN">Open</Option>
              <Option value="PARTIAL">Partial</Option>
              <Option value="PAID">Paid</Option>
            </Select>
          </Col>
          <Col>
            <DateRangeFilter
              size="small"
              format="DD/MM/YYYY"
              value={dateRange}
              onChange={(dates) => setDateRange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)}
              style={{ width: 220 }}
            />
          </Col>
          <Col style={{ marginLeft: 'auto' }}>
            <Space size={6}>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => fetchInvoices(pagination.current, pagination.pageSize)}>
                Refresh
              </Button>
              <Button size="small" icon={<DownloadOutlined />}>Export</Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Row gutter={8}>
        <Col flex="1"><Stat label="Total Foreign Invoices" value={kpis.total} color="#1677ff" /></Col>
        <Col flex="1"><Stat label="Open (page)" value={kpis.open} color="#1677ff" /></Col>
        <Col flex="1"><Stat label="Partial (page)" value={kpis.partial} color="#fa8c16" /></Col>
        <Col flex="1"><Stat label="Paid (page)" value={kpis.paid} color="#52c41a" /></Col>
        <Col flex="1">
          <Stat
            label="Missing Rates (page)"
            value={kpis.missingRates}
            color="#cf1322"
            highlight={kpis.missingRates > 0 ? 'loss' : undefined}
          />
        </Col>
      </Row>

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<FXInvoice>
          columns={columns}
          dataSource={filtered}
          rowKey="invoice_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => setPagination({ current: page, pageSize: pageSize || 20 }),
            showTotal: (t) => `${t} invoices`,
          }}
        />
      </Card>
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
  const [dateFilter, setDateFilter] = useState<dayjs.Dayjs | null>(() => dayjs(todayYmd()));
  const [dailyRatesModalOpen, setDailyRatesModalOpen] = useState(false);

  const fetchRates = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const { data } = await api.get('/fx/daily-rates', {
          params: { company_key: companyKey, skip: (page - 1) * pageSize, limit: pageSize },
        });
        setRates(data.data || []);
        setTotal(data.total || 0);
      } catch (err) {
        message.error(getErrorMessage(err, 'Failed to load daily rates'));
      } finally {
        setLoading(false);
      }
    },
    [companyKey, pagination.current, pagination.pageSize],
  );

  useEffect(() => {
    fetchRates(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyKey, pagination.current, pagination.pageSize]);

  const currencies = useMemo(() => [...new Set(rates.map((r) => r.currency))].sort(), [rates]);

  const filtered = useMemo(
    () =>
      rates.filter((r) => {
        if (currencyFilter && r.currency !== currencyFilter) return false;
        if (dateFilter && !dayjs(r.rate_date).isSame(dateFilter, 'day')) return false;
        return true;
      }),
    [rates, currencyFilter, dateFilter],
  );

  const handleDelete = (rateId: number) => {
    Modal.confirm({
      title: 'Delete Rate',
      content: 'Are you sure you want to delete this exchange rate?',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.delete(`/fx/daily-rates/${rateId}`, { params: { company_key: companyKey } });
          message.success('Rate deleted');
          fetchRates(pagination.current, pagination.pageSize);
        } catch (err) {
          message.error(getErrorMessage(err, 'Failed to delete rate'));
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
      render: (v: string) => <Text strong>{dayjs(v).format('DD/MM/YYYY')}</Text>,
    },
    {
      title: 'Currency',
      dataIndex: 'currency',
      key: 'currency',
      render: (v: string) => <Tag color="blue" style={{ fontFamily: 'monospace', fontWeight: 700, margin: 0 }}>{v}</Tag>,
    },
    {
      title: 'Average',
      dataIndex: 'rate_avg',
      key: 'rate_avg',
      align: 'right',
      render: (v: number | null) => (v != null ? <Text strong>{fmtRate(v)}</Text> : <Text type="secondary">—</Text>),
    },
    {
      title: <Tooltip title="AP / Supplier rate (forex_rate_byr)">BYR (AP)</Tooltip>,
      dataIndex: 'rate_byr',
      key: 'rate_byr',
      align: 'right',
      render: (v: number | null, row) => {
        const val = v ?? row.rate;
        return val != null ? (
          <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>{fmtRate(val)}</Text>
        ) : (
          <Text type="secondary">—</Text>
        );
      },
    },
    {
      title: <Tooltip title="AR / Client rate (forex_rate_slr)">SLR (AR)</Tooltip>,
      dataIndex: 'rate_slr',
      key: 'rate_slr',
      align: 'right',
      render: (v: number | null, row) => {
        const val = v ?? row.rate;
        return val != null ? (
          <Text strong style={{ fontFamily: 'monospace', color: '#722ed1' }}>{fmtRate(val)}</Text>
        ) : (
          <Text type="secondary">—</Text>
        );
      },
    },
    {
      title: 'Source',
      dataIndex: 'source',
      key: 'source',
      render: (v: string) => <Tag style={{ margin: 0 }}>{v || 'Manual'}</Tag>,
    },
    {
      title: 'Created At',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (v: string) => <Text type="secondary">{v ? dayjs(v).format('DD/MM/YYYY HH:mm:ss') : '—'}</Text>,
    },
    {
      title: '',
      key: 'actions',
      width: 72,
      render: (_: any, row) => (
        <Space size={4}>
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <SectionHeader
        title="Daily Exchange Rates"
        subtitle="Historical rates for all foreign currencies"
        extra={
          <Space wrap size={6}>
            <Select
              placeholder="Currency"
              allowClear
              size="small"
              style={{ width: 110 }}
              value={currencyFilter}
              onChange={setCurrencyFilter}
            >
              {currencies.map((c) => <Option key={c} value={c}>{c}</Option>)}
            </Select>
            <DatePicker
              size="small"
              placeholder="Rate Date"
              value={dateFilter}
              onChange={setDateFilter}
              format="DD/MM/YYYY"
            />
            <Button size="small" icon={<ReloadOutlined />} onClick={() => { setCurrencyFilter(undefined); setDateFilter(null); }}>
              Clear
            </Button>
            <Button size="small" icon={<FileExcelOutlined />}>Export</Button>
            <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setDailyRatesModalOpen(true)}>
              Maintain Daily Rates
            </Button>
          </Space>
        }
      />

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table
          columns={columns}
          dataSource={filtered}
          rowKey="rate_id"
          loading={loading}
          size="small"
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            size: 'small',
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => setPagination({ current: page, pageSize: pageSize || 20 }),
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

// ─── Tab 3: FX Revaluation ───────────────────────────────────────────────────

const SuccessPanel: React.FC<{
  result: PostResult;
  onReverse: () => void;
  reversing: boolean;
  reversed: boolean;
}> = ({ result, onReverse, reversing, reversed }) => (
  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 24 }}>
    <Card style={{ width: 420, textAlign: 'center' }} bodyStyle={{ padding: 20 }}>
      <CheckCircleOutlined style={{ fontSize: 36, color: '#52c41a', marginBottom: 6 }} />
      <div style={{ fontSize: 16, fontWeight: 700 }}>Revaluation Posted</div>
      <Text type="secondary" style={{ fontSize: 12 }}>FX entries have been created in the ledger</Text>
      <Row gutter={8} style={{ margin: '12px 0' }} justify="center">
        {[
          { label: 'Run ID', value: `#${result.run_id}` },
          { label: 'Voucher', value: result.voucher_number },
        ].map((m) => (
          <Col key={m.label}>
            <Card size="small" bodyStyle={{ textAlign: 'center', padding: '6px 14px' }}>
              <Text type="secondary" style={{ fontSize: 11 }}>{m.label}</Text>
              <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 14 }}>{m.value}</div>
            </Card>
          </Col>
        ))}
      </Row>
      <Space size={6}>
        <Button size="small" icon={<EyeOutlined />}>View Journal</Button>
        <Button size="small" icon={<UnorderedListOutlined />}>Journal List</Button>
        {!reversed ? (
          <Button size="small" danger icon={<RollbackOutlined />} loading={reversing} onClick={onReverse}>
            Reverse
          </Button>
        ) : (
          <Tag color="success" style={{ margin: 0 }}>✓ Reversed</Tag>
        )}
      </Space>
    </Card>
  </div>
);

const FXRevaluationTab: React.FC<{ onOpenMapping: () => void }> = ({ onOpenMapping }) => {
  const [revalDate, setRevalDate] = useState<dayjs.Dayjs>(() => dayjs(todayYmd()));
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [posting, setPosting] = useState(false);
  const [accountingPreview, setAccountingPreview] = useState<any>(null);
  const [accountingLoading, setAccountingLoading] = useState(false);
  const [result, setResult] = useState<PostResult | null>(null);
  const [reversing, setReversing] = useState(false);
  const [reversed, setReversed] = useState(false);

  const baseCurrency = preview?.base_currency || getDefaultCurrencyCode();
  const baseCurrencySymbol = getCurrencySymbol(baseCurrency) || '';

  const handlePreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const { data } = await api.get('/fx/revaluation/preview', {
        params: { revaluation_date: revalDate.format('YYYY-MM-DD'), module: MODULE },
      });
      setPreview(data);
    } catch (err: any) {
      Modal.error({ title: 'Preview Failed', content: getErrorMessage(err, 'Unable to load preview') });
    } finally {
      setPreviewLoading(false);
    }
  }, [revalDate]);

  const loadAccountingPreview = async () => {
    try {
      setAccountingLoading(true);
      const { data } = await api.get('/fx/revaluation/accounting-preview', {
        params: { revaluation_date: revalDate.format('YYYY-MM-DD') },
      });
      setAccountingPreview(data);
      setShowModal(true);
    } catch (err: any) {
      const msg = getErrorMessage(err, 'Unable to load accounting preview');
      if (isMappingMissing(msg)) {
        Modal.confirm({
          title: 'FX Account Mapping Missing',
          icon: <ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />,
          content:
            'FX account mapping is missing for Payables (AP). Set the FX Gain and Loss ledgers, then try again.',
          okText: 'Open FX Mapping',
          cancelText: 'Close',
          onOk: onOpenMapping,
        });
      } else {
        Modal.error({ title: 'Accounting Preview Failed', content: msg });
      }
    } finally {
      setAccountingLoading(false);
    }
  };

  const handlePost = async () => {
    setPosting(true);
    try {
      const { data } = await api.post<PostResult>('/fx/revaluation/post', null, {
        params: { revaluation_date: revalDate.format('YYYY-MM-DD') },
      });
      setResult(data);
      setShowModal(false);
    } catch (err: any) {
      Modal.error({ title: 'Revaluation Failed', content: getErrorMessage(err, 'Unable to post revaluation.') });
    } finally {
      setPosting(false);
    }
  };

  const handleReverse = async () => {
    if (!result) return;
    setReversing(true);
    try {
      await api.post(`/fx/revaluation/reverse/${result.run_id}`);
      setReversed(true);
      message.success('Revaluation reversed successfully');
    } catch (err: any) {
      Modal.error({ title: 'Reversal Failed', content: getErrorMessage(err, 'Unable to reverse revaluation.') });
    } finally {
      setReversing(false);
    }
  };

  const isNetLoss = preview ? preview.summary.net_effect < 0 : false;

  const flatInvoices = useMemo(
    () => (preview?.revaluable_items || []).map((item) => ({ key: item.invoice_id, ...item })),
    [preview],
  );

  // Totals computed from the actual lines (the API only returns gain/loss/net summary).
  const accountingTotals = useMemo(() => {
    const lines: any[] = accountingPreview?.accounting_lines || [];
    return {
      debit: lines.reduce((s, l) => s + Number(l.debit || 0), 0),
      credit: lines.reduce((s, l) => s + Number(l.credit || 0), 0),
    };
  }, [accountingPreview]);

  const columns: ColumnsType<any> = [
    {
      title: 'Invoice',
      dataIndex: 'invoice_no',
      key: 'invoice_no',
      width: 140,
      render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text>,
    },
    {
      title: 'CCY',
      dataIndex: 'currency',
      key: 'currency',
      width: 64,
      render: (v: string) => <Tag color="blue" style={{ margin: 0 }}>{v}</Tag>,
    },
    {
      title: 'Inv Date',
      dataIndex: 'invoice_date',
      key: 'invoice_date',
      width: 100,
      render: (v?: string) => (v ? dayjs(v).format('DD/MM/YYYY') : '-'),
    },
    {
      title: 'Pay Date',
      dataIndex: 'payment_date',
      key: 'payment_date',
      width: 100,
      render: (v?: string) => (v ? dayjs(v).format('DD/MM/YYYY') : <Text type="secondary">-</Text>),
    },
    {
      title: 'Amount',
      dataIndex: 'invoice_amount',
      key: 'invoice_amount',
      width: 130,
      align: 'right',
      render: (v: number, row) => <Text style={{ fontFamily: 'monospace' }}>{fmt(v, row.currency)}</Text>,
    },
    {
      title: 'Paid',
      dataIndex: 'paid_amount',
      key: 'paid_amount',
      width: 130,
      align: 'right',
      render: (v: number, row) => (
        <Text style={{ fontFamily: 'monospace', color: '#389e0d' }}>{fmt(v, row.currency)}</Text>
      ),
    },
    {
      title: 'Inv Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_fx_rate',
      width: 100,
      align: 'right',
      render: (v: number) => <Text style={{ fontFamily: 'monospace' }}>{fmtRate(v, baseCurrency)}</Text>,
    },
    {
      title: 'Pay Rate',
      dataIndex: 'payment_fx_rate',
      key: 'payment_fx_rate',
      width: 100,
      align: 'right',
      render: (v?: number) =>
        v ? <Text style={{ fontFamily: 'monospace' }}>{fmtRate(v, baseCurrency)}</Text> : <Text type="secondary">-</Text>,
    },
    {
      title: 'Realized FX',
      dataIndex: 'realized_fx',
      key: 'realized_fx',
      width: 130,
      align: 'right',
      render: (v: number) =>
        v !== 0 ? (
          <Text style={{ fontFamily: 'monospace', color: v > 0 ? '#cf1322' : '#389e0d' }}>
            {fmt(Math.abs(v), baseCurrency)}
          </Text>
        ) : (
          <Text type="secondary">-</Text>
        ),
    },
    {
      title: 'Impact',
      dataIndex: 'impact',
      key: 'impact',
      width: 80,
      render: (v: string) => (
        <Tag color={v === 'LOSS' ? 'error' : 'success'} style={{ margin: 0 }}>{v}</Tag>
      ),
    },
  ];

  const accountingColumns: ColumnsType<any> = [
    {
      title: 'Invoice',
      dataIndex: 'invoice_no',
      width: 130,
      render: (v) => <Text code style={{ fontSize: 11 }}>{v}</Text>,
    },
    {
      title: 'Ledger',
      dataIndex: 'account_name',
      render: (v) => <Text strong>{v}</Text>,
    },
    {
      title: 'Debit',
      dataIndex: 'debit',
      width: 130,
      align: 'right',
      render: (v) =>
        v > 0 ? (
          <Text style={{ color: '#cf1322', fontFamily: 'monospace' }}>{fmt(v, baseCurrency)}</Text>
        ) : (
          '-'
        ),
    },
    {
      title: 'Credit',
      dataIndex: 'credit',
      width: 130,
      align: 'right',
      render: (v) =>
        v > 0 ? (
          <Text style={{ color: '#389e0d', fontFamily: 'monospace' }}>{fmt(v, baseCurrency)}</Text>
        ) : (
          '-'
        ),
    },
  ];

  const balanced = Math.abs(accountingTotals.debit - accountingTotals.credit) < 0.01;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {result ? (
        <SuccessPanel result={result} onReverse={handleReverse} reversing={reversing} reversed={reversed} />
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            icon={<InfoCircleOutlined />}
            style={{ padding: '4px 10px', fontSize: 12 }}
            message="Rates come from saved exchange rates only. Make sure all required rates are entered before running revaluation."
          />

          <Card size="small" bodyStyle={{ padding: '6px 10px' }}>
            <Row gutter={8} align="middle">
              <Col flex="none">
                <Tag color="blue" style={{ margin: 0 }}>Payables (AP)</Tag>
              </Col>
              <Col flex="none">
                <DatePicker
                  value={revalDate}
                  onChange={(d) => d && setRevalDate(d)}
                  format="DD/MM/YYYY"
                  allowClear={false}
                  size="small"
                />
              </Col>
              <Col flex="none" style={{ marginLeft: 'auto' }}>
                <Button type="primary" size="small" icon={<SearchOutlined />} loading={previewLoading} onClick={handlePreview}>
                  Preview Revaluation
                </Button>
              </Col>
            </Row>
          </Card>

          <Spin spinning={previewLoading}>
            {preview ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Row gutter={8}>
                  <Col span={8}>
                    <Stat
                      label="Total Gain"
                      value={fmt(preview.summary.total_gain, baseCurrency)}
                      color="#389e0d"
                      highlight={preview.summary.total_gain > 0 ? 'gain' : undefined}
                    />
                  </Col>
                  <Col span={8}>
                    <Stat
                      label="Total Loss"
                      value={fmt(preview.summary.total_loss, baseCurrency)}
                      color="#cf1322"
                      highlight={preview.summary.total_loss > 0 ? 'loss' : undefined}
                    />
                  </Col>
                  <Col span={8}>
                    <Stat
                      label="Net Effect"
                      value={fmt(Math.abs(preview.summary.net_effect), baseCurrency)}
                      color={isNetLoss ? '#cf1322' : '#389e0d'}
                      highlight={isNetLoss ? 'loss' : 'gain'}
                      badge={<Tag color={isNetLoss ? 'error' : 'success'} style={{ margin: 0 }}>{isNetLoss ? 'Net Loss' : 'Net Gain'}</Tag>}
                    />
                  </Col>
                </Row>

                <Alert
                  icon={<BulbOutlined />}
                  showIcon
                  type="warning"
                  style={{ padding: '4px 10px' }}
                  message={
                    <span style={{ fontSize: 12 }}>
                      <Text strong>FX impact: </Text>
                      <Text code>Invoice Amount × (Payment Rate − Invoice Rate)</Text>
                      <Text type="secondary" style={{ marginLeft: 8 }}>
                        For Payables: rate increase = Loss, rate decrease = Gain
                      </Text>
                    </span>
                  }
                />

                <Card
                  size="small"
                  title={
                    <Space size={6}>
                      <Text strong style={{ fontSize: 12 }}>INVOICES FOR REVALUATION</Text>
                      <Tag color="blue" style={{ margin: 0 }}>{flatInvoices.length}</Tag>
                    </Space>
                  }
                  extra={
                    <Space size={6}>
                      <Button size="small" icon={<DownloadOutlined />}>Export</Button>
                      <Button type="primary" size="small" loading={accountingLoading} onClick={loadAccountingPreview}>
                        Post Revaluation
                      </Button>
                    </Space>
                  }
                  bodyStyle={{ padding: 0 }}
                  headStyle={{ minHeight: 36, padding: '0 10px' }}
                >
                  <Table
                    columns={columns}
                    dataSource={flatInvoices}
                    rowKey="key"
                    size="small"
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                  />
                </Card>
              </div>
            ) : (
              !previewLoading && (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="Pick a date and click Preview Revaluation. Rates must be entered in Daily Exchange Rates first."
                  style={{ padding: '32px 0' }}
                />
              )
            )}
          </Spin>
        </>
      )}

      <Modal
        open={showModal}
        onCancel={() => setShowModal(false)}
        width={700}
        title={
          <Space size={6}>
            <ExclamationCircleOutlined style={{ color: '#faad14' }} />
            Confirm Revaluation
          </Space>
        }
        footer={[
          <Button key="cancel" size="small" onClick={() => setShowModal(false)}>Cancel</Button>,
          <Button key="confirm" size="small" type="primary" loading={posting} onClick={handlePost}>
            Confirm & Post
          </Button>,
        ]}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 10, padding: '4px 10px' }}
          message="FX Gain/Loss will be posted to the ledger."
        />
        {preview && (
          <div
            style={{
              textAlign: 'center',
              padding: 10,
              background: isNetLoss ? '#fff1f0' : '#f6ffed',
              border: `1px solid ${isNetLoss ? '#ffa39e' : '#b7eb8f'}`,
              borderRadius: 6,
              marginBottom: 10,
            }}
          >
            <Text type="secondary" style={{ fontSize: 12 }}>Net Effect</Text>
            <div
              style={{
                fontSize: 24,
                fontWeight: 800,
                fontFamily: 'monospace',
                color: isNetLoss ? '#cf1322' : '#389e0d',
              }}
            >
              {fmt(Math.abs(preview.summary.net_effect), baseCurrency)}
            </div>
            <Tag color={isNetLoss ? 'error' : 'success'} style={{ margin: 0 }}>
              {isNetLoss ? 'Net Loss' : 'Net Gain'}
            </Tag>
          </div>
        )}
        {accountingPreview && (
          <>
            <Divider style={{ margin: '8px 0' }}>Accounting Impact</Divider>
            <Table
              columns={accountingColumns}
              dataSource={accountingPreview.accounting_lines || []}
              rowKey={(_, index) => String(index)}
              pagination={false}
              size="small"
              scroll={{ y: 260 }}
            />
            <Row gutter={12} style={{ marginTop: 10 }}>
              <Col span={12}>
                <Statistic title="Total Debit" value={accountingTotals.debit} precision={2} prefix={baseCurrencySymbol} valueStyle={{ fontSize: 16 }} />
              </Col>
              <Col span={12}>
                <Statistic title="Total Credit" value={accountingTotals.credit} precision={2} prefix={baseCurrencySymbol} valueStyle={{ fontSize: 16 }} />
              </Col>
            </Row>
            <Alert
              type={balanced ? 'success' : 'warning'}
              showIcon
              style={{ marginTop: 10, padding: '4px 10px' }}
              message={balanced ? 'Journal is balanced' : 'Debit and credit totals do not match'}
            />
          </>
        )}
      </Modal>
    </div>
  );
};

// ─── Main: Forex Management ───────────────────────────────────────────────────

// ─── FX Account Mapping (Gain / Loss ledgers) ────────────────────────────────

interface Ledger {
  id: number;
  code: string;
  name: string;
  account_type?: string;
}

const FxMappingModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [gainId, setGainId] = useState<number | undefined>();
  const [lossId, setLossId] = useState<number | undefined>();
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      setLoading(true);
      try {
        const [ledgerRes, mappingRes] = await Promise.all([
          api.get('/fx/mapping/ledgers'),
          api.get('/fx/mapping', { params: { company_key: COMPANY_KEY, module: MODULE } }),
        ]);
        setLedgers(ledgerRes.data || []);
        const m = mappingRes.data || null; // empty body when no mapping exists
        setGainId(m?.gain_account_id);
        setLossId(m?.loss_account_id);
        setConfigured(!!m);
      } catch (err) {
        message.error(getErrorMessage(err, 'Failed to load FX mapping'));
      } finally {
        setLoading(false);
      }
    })();
  }, [open]);

  const handleSave = async () => {
    if (!gainId || !lossId) {
      message.warning('Select both the Gain and Loss ledgers');
      return;
    }
    if (gainId === lossId) {
      message.warning('Gain and Loss ledgers must be different');
      return;
    }
    setSaving(true);
    try {
      await api.post('/fx/mapping', {
        company_key: COMPANY_KEY,
        module: MODULE,
        gain_account_id: gainId,
        loss_account_id: lossId,
      });
      message.success('FX account mapping saved');
      setConfigured(true);
      onClose();
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to save FX mapping'));
    } finally {
      setSaving(false);
    }
  };

  const options = (disabledId?: number) =>
    ledgers.map((l) => ({
      value: l.id,
      label: `${l.code} — ${l.name}`,
      disabled: l.id === disabledId,
    }));

  const fieldLabel = (text: string, hint: string) => (
    <div style={{ marginBottom: 2 }}>
      <Text strong style={{ fontSize: 12 }}>{text}</Text>
      <Text type="secondary" style={{ fontSize: 11, marginLeft: 6 }}>{hint}</Text>
    </div>
  );

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={460}
      title={<Space size={6}><SettingOutlined />FX Account Mapping — Payables (AP)</Space>}
      footer={[
        <Button key="cancel" size="small" onClick={onClose}>Cancel</Button>,
        <Button key="save" size="small" type="primary" loading={saving} onClick={handleSave}>
          Save Mapping
        </Button>,
      ]}
      destroyOnClose
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Alert
            type={configured ? 'success' : 'warning'}
            showIcon
            style={{ padding: '4px 10px' }}
            message={configured ? 'Mapping configured' : 'No mapping configured yet'}
          />
          <div>
            {fieldLabel('FX Gain Ledger *', 'credited when there is a gain')}
            <Select
              showSearch
              allowClear
              placeholder="Select ledger"
              style={{ width: '100%' }}
              value={gainId}
              onChange={setGainId}
              options={options(lossId)}
              optionFilterProp="label"
            />
          </div>
          <div>
            {fieldLabel('FX Loss Ledger *', 'debited when there is a loss')}
            <Select
              showSearch
              allowClear
              placeholder="Select ledger"
              style={{ width: '100%' }}
              value={lossId}
              onChange={setLossId}
              options={options(gainId)}
              optionFilterProp="label"
            />
          </div>
        </div>
      </Spin>
    </Modal>
  );
};

// ─── Main: Forex Management (page) ───────────────────────────────────────────

const FXRevaluation: React.FC = () => {
  const [activeTab, setActiveTab] = useState('1');
  const [mappingOpen, setMappingOpen] = useState(false);

  const tabItems = [
    { key: '1', label: 'Invoice FX Tracking', children: <InvoiceFXTab /> },
    { key: '2', label: 'Daily Exchange Rates', children: <DailyRatesTab companyKey={COMPANY_KEY} /> },
    { key: '3', label: 'FX Revaluation', children: <FXRevaluationTab onOpenMapping={() => setMappingOpen(true)} /> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f5f5f5' }}>
      <div
        style={{
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          padding: '8px 16px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Space align="baseline" size={10}>
          <Title level={5} style={{ margin: 0 }}>Forex Management</Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Exchange rates, FX exposure and revaluation
          </Text>
          <Tag color="blue" style={{ margin: 0 }}>Payables (AP)</Tag>
        </Space>
        <Button size="small" icon={<SettingOutlined />} onClick={() => setMappingOpen(true)}>
          FX Account Mapping
        </Button>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        className="forex-tabs"
        size="small"
        items={tabItems}
        style={{ padding: '0 12px' }}
      />

      <FxMappingModal open={mappingOpen} onClose={() => setMappingOpen(false)} />
    </div>
  );
};

export default FXRevaluation;