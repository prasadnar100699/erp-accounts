import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Empty, Input, Select, Segmented, Statistic, Table, Tag, Typography, message } from 'antd';
import { BankOutlined, ClearOutlined, DownloadOutlined, FileSearchOutlined, FilterOutlined, ReloadOutlined, SearchOutlined, WalletOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import api from '@/lib/api';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useCompany } from '@/context/CompanyContext';

const { Text } = Typography;
const API = '/reports/payables-receivables';
type Tab = 'payables' | 'receivables';
type Range = [Dayjs, Dayjs] | null;

interface PartySummaryRow {
  partyId: number;
  partyName: string;
  invoiceCount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  currency: string;
}
interface CurrencySummary {
  currency: string;
  partyCount: number;
  invoiceCount: number;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
}

const money = (value: unknown, currency?: string) =>
  formatCurrency(Number(value || 0), { currencyCode: currency || undefined });
const dateParams = (range: Range) => range ? {
  fromDate: range[0].format('YYYY-MM-DD'),
  toDate: range[1].format('YYYY-MM-DD'),
} : {};

const PayablesReceivablesReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const [tab, setTab] = useState<Tab>('payables');
  const [range, setRange] = useState<Range>(null);
  const [search, setSearch] = useState('');
  const [currency, setCurrency] = useState<string>();
  const [partyId, setPartyId] = useState<number>();
  const [paymentStatus, setPaymentStatus] = useState<string>();
  const [filterData, setFilterData] = useState<any>({});
  const [rows, setRows] = useState<PartySummaryRow[]>([]);
  const [summaryByCurrency, setSummaryByCurrency] = useState<CurrencySummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const endpoint = `${API}/${tab}`;
  const params = useMemo(() => ({
    page, limit, companyKey,
    ...dateParams(range),
    currency,
    partyId,
    paymentStatus,
    search: search.trim() || undefined,
  }), [page, limit, companyKey, range, currency, partyId, paymentStatus, search]);

  const loadFilters = useCallback(async () => {
    try {
      const { data } = await api.get(`${endpoint}/filters`);
      setFilterData(data?.data ?? {});
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Unable to load party filters');
    }
  }, [endpoint]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(endpoint, { params });
      setRows(Array.isArray(data?.data) ? data.data : []);
      setSummaryByCurrency(Array.isArray(data?.summaryByCurrency) ? data.summaryByCurrency : []);
      setTotal(Number(data?.pagination?.total ?? 0));
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Unable to load payables and receivables summary');
    } finally {
      setLoading(false);
    }
  }, [endpoint, params]);

  useEffect(() => { void loadFilters(); }, [loadFilters]);
  useEffect(() => { void load(); }, [load]);

  const resetFilters = () => {
    setRange(null);
    setCurrency(undefined);
    setPartyId(undefined);
    setPaymentStatus(undefined);
    setSearch('');
    setPage(1);
  };

  const exportRows = async () => {
    setExporting(true);
    try {
      const { data } = await api.get(`${endpoint}/export`, { params: { ...params, page: 1 }, responseType: 'text' });
      const workbook = XLSX.read(data, { type: 'string' });
      XLSX.writeFile(workbook, `${tab}-party-summary_${dayjs().format('YYYYMMDD_HHmm')}.xlsx`);
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Unable to export party summary');
    } finally {
      setExporting(false);
    }
  };

  const columns: ColumnsType<PartySummaryRow> = [
    {
      title: tab === 'payables' ? 'Supplier' : 'Client',
      dataIndex: 'partyName',
      key: 'partyName',
      fixed: 'left',
      width: 240,
      render: (value: string) => <Text strong>{value || '—'}</Text>,
    },
    {
      title: 'Total Invoices',
      dataIndex: 'invoiceCount',
      key: 'invoiceCount',
      width: 125,
      align: 'right',
      sorter: (a, b) => a.invoiceCount - b.invoiceCount,
      render: (value: number) => <Text strong>{Number(value || 0).toLocaleString()}</Text>,
    },
    {
      title: tab === 'payables' ? 'Total Purchased' : 'Total Sales',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      width: 180,
      align: 'right',
      sorter: (a, b) => a.totalAmount - b.totalAmount,
      render: (value: number, row) => money(value, row.currency),
    },
    {
      title: 'Total Paid',
      dataIndex: 'paidAmount',
      key: 'paidAmount',
      width: 170,
      align: 'right',
      sorter: (a, b) => a.paidAmount - b.paidAmount,
      render: (value: number, row) => <Text type="success">{money(value, row.currency)}</Text>,
    },
    {
      title: 'Outstanding',
      dataIndex: 'outstandingAmount',
      key: 'outstandingAmount',
      width: 180,
      align: 'right',
      sorter: (a, b) => a.outstandingAmount - b.outstandingAmount,
      render: (value: number, row) => <Text type={Number(value) > 0 ? 'danger' : 'success'} strong>{money(value, row.currency)}</Text>,
    },
    {
      title: 'Currency',
      dataIndex: 'currency',
      key: 'currency',
      width: 95,
      align: 'center',
      render: (value: string) => <Tag>{value || '—'}</Tag>,
    },
  ];

  const partyOptions = useMemo(() => (filterData?.parties ?? []).map((p: any) => ({
    value: Number(p.id),
    label: p.name || `${tab === 'payables' ? 'Supplier' : 'Client'} #${p.id}`,
  })), [filterData, tab]);
  const currencyOptions = useMemo(() => (filterData?.currencies ?? []).filter(Boolean).map((c: string) => ({ value: c, label: c })), [filterData]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#f7f8fa] overflow-hidden">
      <div className="flex-shrink-0 bg-white border-b px-3 py-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="flex items-center justify-center rounded-md bg-blue-50 text-blue-700 w-7 h-7"><FileSearchOutlined /></span>
          <div>
            <Text strong style={{ fontSize: 14 }}>Payables & Receivables</Text>
            <div><Text type="secondary" style={{ fontSize: 10 }}>Supplier-wise purchases · Client-wise sales · Consolidated financial summary</Text></div>
          </div>
          <div style={{ flex: 1 }} />
          <Badge count={[range, currency, partyId, paymentStatus, search.trim()].filter(Boolean).length} size="small">
            <Button size="small" icon={<FilterOutlined />} onClick={resetFilters}>Reset filters</Button>
          </Badge>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>Refresh</Button>
          <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={() => void exportRows()} loading={exporting}>Export Excel</Button>
        </div>
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        <Segmented
          size="small"
          value={tab}
          onChange={(value) => { setTab(value as Tab); setPage(1); setPartyId(undefined); setCurrency(undefined); setPaymentStatus(undefined); setSearch(''); }}
          options={[
            { label: <span><WalletOutlined /> Payables</span>, value: 'payables' },
            { label: <span><BankOutlined /> Receivables</span>, value: 'receivables' },
          ]}
        />
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        <Card size="small" bodyStyle={{ padding: '8px 10px' }}>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>Date range</Text>
              <DateRangeFilter value={range} onChange={(value) => { setRange(value as Range); setPage(1); }} style={{ width: 235 }} />
            </div>
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>{tab === 'payables' ? 'Supplier' : 'Client'}</Text>
              <Select allowClear showSearch optionFilterProp="label" size="small" style={{ width: 200 }}
                placeholder={`All ${tab === 'payables' ? 'suppliers' : 'clients'}`} value={partyId}
                onChange={(value) => { setPartyId(value); setPage(1); }} options={partyOptions} />
            </div>
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>Currency</Text>
              <Select allowClear size="small" style={{ width: 110 }} placeholder="All currencies"
                value={currency} onChange={(value) => { setCurrency(value); setPage(1); }} options={currencyOptions} />
            </div>
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>Payment status</Text>
              <Select allowClear size="small" style={{ width: 135 }} placeholder="All statuses"
                value={paymentStatus} onChange={(value) => { setPaymentStatus(value); setPage(1); }}
                options={[{ value: 'PAID', label: 'Paid' }, { value: 'PARTIAL', label: 'Partially paid' }, { value: 'UNPAID', label: 'Unpaid' }]} />
            </div>
            <div>
              <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>Search party</Text>
              <Input allowClear size="small" style={{ width: 190 }} placeholder="Party ID"
                prefix={<SearchOutlined />} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </div>
            <Button size="small" icon={<ClearOutlined />} onClick={resetFilters}>Clear</Button>
          </div>
        </Card>
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        <div className="flex flex-wrap gap-2">
          <Card size="small" style={{ minWidth: 150, flex: '1 1 150px' }} bodyStyle={{ padding: '7px 10px' }}>
            <Statistic title="Parties" value={total} valueStyle={{ fontSize: 18 }} />
          </Card>
          {summaryByCurrency.map((item) => (
            <Card key={item.currency || 'no-currency'} size="small" style={{ minWidth: 220, flex: '2 1 220px' }} bodyStyle={{ padding: '7px 10px' }}>
              <Text type="secondary" style={{ fontSize: 10 }}>{item.currency || 'Unspecified currency'} · {item.invoiceCount} invoices</Text>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{tab === 'payables' ? 'Purchased' : 'Sales'}: {money(item.totalAmount, item.currency)}</div>
              <div style={{ fontSize: 12, color: '#389e0d' }}>Paid: {money(item.paidAmount, item.currency)}</div>
              <div style={{ fontSize: 12, color: '#cf1322' }}>Outstanding: {money(item.outstandingAmount, item.currency)}</div>
            </Card>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 px-3 py-2 overflow-hidden">
        <Card size="small" bodyStyle={{ padding: 0 }} className="h-full">
          <Table
            size="small" bordered sticky loading={loading}
            rowKey={(row) => `${row.partyId}-${row.currency}`}
            columns={columns}
            dataSource={rows}
            scroll={{ x: 990, y: 'calc(100vh - 310px)' }}
            pagination={{
              current: page, pageSize: limit, total,
              size: 'small', showSizeChanger: true, pageSizeOptions: ['25', '50', '100', '200'],
              showTotal: (count, rangeValue) => `${rangeValue[0]}-${rangeValue[1]} of ${count} party/currency summaries`,
              onChange: (nextPage, nextLimit) => { setPage(nextPage); setLimit(nextLimit); },
            }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={loading ? 'Loading summary…' : 'No party totals match the selected filters'} /> }}
          />
        </Card>
      </div>
    </div>
  );
};

export default PayablesReceivablesReport;
