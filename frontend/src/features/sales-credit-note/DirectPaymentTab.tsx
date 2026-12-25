import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Input, Select, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency } from '@/lib/currencyFormatting';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import InvoiceVoucherPanel from './InvoiceVoucherPanel';
import DirectPaymentRequests from './DirectPaymentRequests';

const { Text } = Typography;
const date = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const money = (v: unknown) => (v == null ? '—' : formatCurrency(Number(v)));

const stageOf = (r: any) =>
  r.status === 'PAID' ? 'PAID' : r.paymentJournalEntryId ? 'APPROVAL' : 'NOT_CREATED';
const STAGE: Record<string, [string, string]> = {
  NOT_CREATED: ['Voucher not created', 'default'],
  APPROVAL: ['Awaiting approval', 'orange'],
  PAID: ['Paid and posted', 'green'],
};
const two = (top: React.ReactNode, sub: React.ReactNode) => (
  <div><div>{top || '—'}</div><Text type="secondary" style={{ fontSize: 11 }}>{sub}</Text></div>
);

export default function DirectPaymentTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => {
      const today = dayjs(todayYmd());
      return [today, today];
    },
  );
  const [search, setSearch] = useState('');
  const [client, setClient] = useState<string>();
  const [mode, setMode] = useState<string>();
  const [stage, setStage] = useState<string>();
  const [invoice, setInvoice] = useState<string>();
  const [review, setReview] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const all: any[] = [];
      for (let page = 1, pages = 1; page <= pages; page++) {
        const { data } = await api.get('/cashier/credit-note-refunds', {
          params: {
            page, limit: 100,
            fromDate: range?.[0].format('YYYY-MM-DD'),
            toDate: range?.[1].format('YYYY-MM-DD'),
          },
        });
        all.push(...(data?.data ?? []));
        pages = data?.pagination?.pages ?? 1;
      }
      setRows(all);
    } catch {
      setRows([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { void load(); }, [load]);

  const options = (key: string) =>
    [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort().map((v) => ({ value: v, label: v }));
  const q = search.trim().toLowerCase();
  const shown = rows.filter((r) =>
    (!q || [r.creditNoteNo, r.salesInvoiceNo, r.clientName, r.paymentVoucherNumber, r.salesInvoiceVoucher?.voucherNumber]
      .join(' ').toLowerCase().includes(q)) &&
    (!client || r.clientName === client) &&
    (!mode || r.paymentMode === mode) &&
    (!stage || stageOf(r) === stage) &&
    (!invoice || (r.invoiceVoucherPosted ? 'POSTED' : 'NOT_POSTED') === invoice));

  const columns: ColumnsType<any> = [
    { title: 'Credit note', fixed: 'left', width: 160, render: (_, r) => two(<Text strong>{r.creditNoteNo}</Text>, date(r.creditNoteDate)) },
    { title: 'Customer', dataIndex: 'clientName', width: 200 },
    { title: 'Sales invoice', width: 170, render: (_, r) => two(r.salesInvoiceNo, date(r.salesInvoiceDetails?.invoiceDate)) },
    { title: 'Invoice amount', align: 'right', width: 130, render: (_, r) => money(r.salesInvoiceDetails?.invoiceAmount) },
    { title: 'Received', align: 'right', width: 130, render: (_, r) => money(r.salesInvoiceDetails?.receivedAmount) },
    { title: 'Invoice voucher', width: 160, render: (_, r) => two(r.salesInvoiceVoucher?.voucherNumber, r.invoiceVoucherPosted ? 'Posted' : 'Not posted') },
    { title: 'Receipt vouchers', width: 180, render: (_, r) => (r.salesInvoicePaymentVouchers ?? []).map((v: any) => v.voucherNumber).filter(Boolean).join(', ') || '—' },
    { title: 'Refund amount', align: 'right', width: 130, render: (_, r) => <Text strong>{money(r.amount)}</Text> },
    { title: 'Payment mode', width: 150, render: (_, r) => two(r.paymentMode, r.referenceNo || r.chequeNo) },
    { title: 'Receiver', dataIndex: 'receiverName', width: 160, render: (v) => v || '—' },
    { title: 'Credit note voucher', width: 170, render: (_, r) => two(r.paymentVoucherNumber, r.paidAt ? `Paid ${date(r.paidAt)}` : '') },
    { title: 'Status', width: 160, render: (_, r) => <Tag color={STAGE[stageOf(r)][1]}>{STAGE[stageOf(r)][0]}</Tag> },
    { title: 'Action', fixed: 'right', width: 100, render: (_, r) => stageOf(r) === 'APPROVAL' && (
      <Button size="small" type="primary" onClick={() => setReview({
        id: r.id, credit_note_no: r.creditNoteNo, client_name: r.clientName,
        sales_invoice_no: r.salesInvoiceNo, amount: r.amount,
      })}>Review</Button>
    ) },
  ];

  const select = (placeholder: string, value: string | undefined, set: (v: any) => void, opts: any[]) => (
    <Select size="small" allowClear showSearch optionFilterProp="label" placeholder={placeholder}
      value={value} onChange={set} options={opts} style={{ width: 180 }} />
  );

  return (
    <>
      <Space wrap size={6} style={{ marginBottom: 8 }}>
        <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Credit note, invoice, voucher…"
          value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
        <DateRangeFilter value={range} format="DD/MM/YYYY" placeholder={['From date', 'To date']} style={{ width: 230 }}
          onChange={(d) => setRange(d?.[0] && d[1] ? [d[0], d[1]] : null)} />
        {select('Customer', client, setClient, options('clientName'))}
        {select('Payment mode', mode, setMode, options('paymentMode'))}
        {select('Voucher status', stage, setStage, Object.entries(STAGE).map(([value, [label]]) => ({ value, label })))}
        {select('Invoice voucher', invoice, setInvoice, [{ value: 'POSTED', label: 'Posted' }, { value: 'NOT_POSTED', label: 'Not posted' }])}
        <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
      </Space>
      {failed && <Alert type="error" showIcon message="Requests failed to load. Try Refresh." style={{ marginBottom: 8 }} />}
      <Table
        size="small" bordered loading={loading} columns={columns} dataSource={shown}
        rowKey="creditNoteId" scroll={{ x: 2000 }} pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        expandable={{ expandedRowRender: (r) => <InvoiceVoucherPanel creditNoteId={r.creditNoteId} invoiceNo={r.salesInvoiceNo} /> }}
      />
      {review && <DirectPaymentRequests reviewRow={review} onDone={() => { setReview(null); void load(); }} />}
    </>
  );
}