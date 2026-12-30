// frontend/src/features/ap/APAging.tsx
import React, { useEffect, useState } from 'react';
import { Button, DatePicker, Input, message, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DownloadOutlined, EyeOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { APSupplierAgingModal } from '@/components/ap/APSupplierAgingModal';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { ApPageLayout } from './components/ApPageLayout';

interface Row {
  supplier: string;
  supplier_key?: string;
  currency?: string;
  current: number;
  d31: number;
  d61: number;
  d90: number;
  total: number;
}
type Bucket = 'current' | 'd31' | 'd61' | 'd90' | 'total';

const BUCKETS: [Bucket, string][] = [
  ['current', 'Current (0-30)'], ['d31', '31-60'], ['d61', '61-90'], ['d90', '90+'], ['total', 'Total O/S'],
];

export const APAging: React.FC = () => {
  const [search, setSearch] = useState('');
  const [date, setDate] = useState<string>(todayYmd);
  const [data, setData] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [supplierKey, setSupplierKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false; // ignore responses for an older date
    setLoading(true);
    setFailed(false);
    api.get('/ap/aging', { params: { date } })
      .then((res) => {
        if (cancelled) return;
        setData((res.data || []).map((item: any) => {
          const n = (k: string) => Number(item.aging?.[k] || 0);
          const r = { current: n('0-30'), d31: n('31-60'), d61: n('61-90'), d90: n('91+') };
          return {
            ...r,
            total: r.current + r.d31 + r.d61 + r.d90,
            supplier: item.supplier_name?.toUpperCase() || '',
            supplier_key: item.supplier_key,
            currency: item.currency,
          };
        }));
      })
      .catch(() => {
        if (cancelled) return;
        setData([]);
        setFailed(true);
        message.error('Failed to load AP aging');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [date, reload]);

  const q = search.trim().toLowerCase();
  const rows = data.filter((r) => r.supplier.toLowerCase().includes(q));
  const currencies = Array.from(new Set(rows.map((r) => r.currency)));

  // One line per currency: amounts are never added across currencies.
  const total = (key: Bucket) =>
    (currencies.length ? currencies : [undefined]).map((c) => (
      <div key={c ?? 'default'}>
        {formatCurrency(rows.filter((r) => r.currency === c).reduce((s, r) => s + r[key], 0), { currencyCode: c })}
      </div>
    ));

  const exportCsv = () => {
    const lines = [
      ['Supplier', 'Currency', ...BUCKETS.map(([, label]) => label)],
      ...rows.map((r) => [r.supplier, r.currency ?? '', ...BUCKETS.map(([k]) => r[k])]),
    ];
    const csv = lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ap-aging-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<Row> = [
    {
      title: 'Supplier',
      dataIndex: 'supplier',
      width: 300,
      fixed: 'left',
      sorter: (a, b) => a.supplier.localeCompare(b.supplier),
    },
    ...BUCKETS.map(([key, title]) => ({
      title,
      dataIndex: key,
      width: 150,
      align: 'right' as const,
      sorter: (a: Row, b: Row) => a[key] - b[key],
      render: (v: number, r: Row) => (
        <span
          className={`font-mono ${key === 'd90' && v > 0 ? 'text-red-600' : 'text-slate-800'} ${key === 'total' ? 'font-semibold' : ''}`}
          style={{ fontSize: 12 }}
        >
          {formatCurrency(v, { currencyCode: r.currency })}
        </span>
      ),
    })),
    {
      title: 'Actions',
      key: 'actions',
      width: 80,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          title="View supplier aging"
          aria-label="View supplier aging"
          icon={<EyeOutlined />}
          style={{ color: '#64748B' }}
          disabled={!r.supplier_key}
          onClick={() => setSupplierKey(r.supplier_key!)}
        />
      ),
    },
  ];

  return (
    <>
      <ApPageLayout
        title="AP Aging"
        count={rows.length}
        loading={loading}
        onRefresh={() => setReload((n) => n + 1)}
        search={
          <Input
            placeholder="Search supplier"
            prefix={<SearchOutlined className="text-slate-400" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 320 }}
          />
        }
        actions={<Button icon={<DownloadOutlined />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>}
        filters={
          <>
            <span className="text-xs text-slate-500">As of</span>
            <DatePicker
              size="small"
              allowClear={false}
              format="DD/MM/YYYY"
              value={dayjs(date)}
              onChange={(d) => d && setDate(d.format('YYYY-MM-DD'))}
            />
            <Button size="small" onClick={() => { setDate(todayYmd()); setSearch(''); }}>Reset</Button>
          </>
        }
        totals={BUCKETS.map(([key, label]) => ({ label, value: total(key) }))}
      >
        <Table<Row>
          columns={columns}
          dataSource={rows}
          rowKey={(r) => `${r.supplier_key ?? r.supplier}-${r.currency ?? ''}`}
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ x: 1130, y: 'calc(100vh - 290px)' }}
          pagination={{ defaultPageSize: 50, showSizeChanger: true, size: 'small' }}
          locale={{ emptyText: failed ? 'AP aging failed to load. Try Refresh.' : 'No matching suppliers' }}
          className="purchase-expense-table"
        />
      </ApPageLayout>

      <APSupplierAgingModal
        isOpen={!!supplierKey}
        onClose={() => setSupplierKey(null)}
        supplierKey={supplierKey || ''}
        selectedDate={date}
      />
    </>
  );
};

export default APAging;