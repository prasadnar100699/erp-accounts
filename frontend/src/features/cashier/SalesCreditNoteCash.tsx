// Cashier → Sales Credit Note: cash refunds owed to clients (Direct Payment credit notes paid in cash).
import React, { useEffect, useState } from 'react';
import {
  Button, Card, Col, ConfigProvider, Drawer, Form, Input, message, Modal, Row, Select,
  Space, Table, Tag, Tooltip, Typography,
} from 'antd';
import { DollarOutlined, EyeOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { printCashPaymentVoucherPdf } from './api/cashierApi';
import {
  useCreditNoteRefunds, usePayCreditNoteRefundCash, type CreditNoteRefundRow,
} from './api/creditNoteRefundApi';
import { CashierDateRangeFilter, todayDateRange } from './components/CashierDateRangeFilter';
import InvoiceVoucherPanel from '../sales-credit-note/InvoiceVoucherPanel';

const { Title, Text } = Typography;
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY') : '—');
const TAG: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', fontWeight: 500 };
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

const SalesCreditNoteCash: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ? Number(company.company_key) : undefined;

  const [status, setStatus] = useState<'PENDING' | 'PAID' | null>('PENDING');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [range, setRange] = useState<[string, string]>(() => [
    dayjs().startOf('month').format('YYYY-MM-DD'), dayjs().format('YYYY-MM-DD'),
  ]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [payRow, setPayRow] = useState<CreditNoteRefundRow | null>(null);
  const [viewRow, setViewRow] = useState<CreditNoteRefundRow | null>(null);
  const [form] = Form.useForm<{ receiverName: string; narration?: string }>();
  const payM = usePayCreditNoteRefundCash();

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [status, debounced, range, pageSize]);

  const q = useCreditNoteRefunds({
    search: debounced, status, fromDate: range[0], toDate: range[1], companyKey, page, limit: pageSize,
  });
  const s = q.data?.summary;

  const openPay = (r: CreditNoteRefundRow) => {
    form.setFieldsValue({
      receiverName: r.clientName,
      narration: `Cash refund - Credit Note ${r.creditNoteNo} - ${r.clientName}`,
    });
    setPayRow(r);
  };

  const submitPay = async () => {
    if (!payRow) return;
    const v = await form.validateFields();
    try {
      const res = await payM.mutateAsync({
        id: payRow.id,
        paymentDate: dayjs().format('YYYY-MM-DD'),
        receiverName: v.receiverName.trim(),
        narration: v.narration?.trim() || undefined,
      });
      message.success('Cash refund recorded and posted to the ledger');
      setPayRow(null);
      form.resetFields();
      const txId = res?.data?.cashTransactionId;
      if (txId) {
        try { await printCashPaymentVoucherPdf(txId); }
        catch (e) { message.warning(e instanceof Error ? e.message : 'Could not open voucher'); }
      }
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to record cash refund');
    }
  };

  const printVoucher = async (r: CreditNoteRefundRow) => {
    if (!r.cashTransactionId) return message.warning('No cash transaction for this row');
    try { await printCashPaymentVoucherPdf(r.cashTransactionId); }
    catch (e) { message.error(e instanceof Error ? e.message : 'Failed to print voucher'); }
  };

  const columns: ColumnsType<CreditNoteRefundRow> = [
    {
      title: 'Credit Note No.', dataIndex: 'creditNoteNo', width: 160, fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    { title: 'Date', dataIndex: 'creditNoteDate', width: 110, align: 'center', render: fmtDate },
    {
      title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 150,
      render: (v: string) => <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Client', dataIndex: 'clientName', width: 240, ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Refund Amount', dataIndex: 'amount', width: 150, align: 'right',
      render: (v: number) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{formatCurrency(v)}</Text>,
    },
    { title: 'Paid By', dataIndex: 'paidByName', width: 140, render: (v: string | null) => v || '—' },
    {
      title: 'Status', dataIndex: 'status', width: 100, align: 'center',
      render: (v: string) => <Tag color={v === 'PAID' ? 'green' : 'red'} style={TAG}>{v === 'PAID' ? 'Paid' : 'Unpaid'}</Tag>,
    },
    {
      title: 'Action', key: 'action', width: 150, align: 'center', fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="Sales invoice voucher (reference)">
            <Button type="text" size="small" style={BTN} icon={<EyeOutlined />} onClick={() => setViewRow(r)} />
          </Tooltip>
          {r.status === 'PAID' ? (
            <Tooltip title="Print cash payment voucher">
              <Button type="text" size="small" style={BTN} icon={<PrinterOutlined />} onClick={() => printVoucher(r)} />
            </Tooltip>
          ) : (
            <Button size="small" type="primary" style={BTN} icon={<DollarOutlined />} onClick={() => openPay(r)}>
              Cash Paid
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card size="small" style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }} styles={{ body: { padding: '8px 12px' } }}>
        <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <Title level={5} style={{ margin: 0 }}>Sales Credit Note</Title>
      </Card>

      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Total Amount', formatCurrency(s?.totalAmount ?? 0), '#1677ff')}
        {kpi('Entries', s?.totalCount ?? 0, '#722ed1')}
        {kpi(`Unpaid (${s?.pendingCount ?? 0})`, formatCurrency(s?.pendingAmount ?? 0), '#f5222d')}
        {kpi(`Paid (${s?.paidCount ?? 0})`, formatCurrency(s?.paidAmount ?? 0), '#52c41a')}
      </Row>

      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <Space wrap size={6}>
          <Select size="small" allowClear placeholder="Status" style={{ width: 120 }} value={status}
            onChange={(v) => setStatus(v ?? null)}
            options={[{ value: 'PENDING', label: 'Unpaid' }, { value: 'PAID', label: 'Paid' }]} />
          <CashierDateRangeFilter value={range} onChange={setRange} />
          <Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Credit note, invoice, client…"
            value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={() => q.refetch()} loading={q.isFetching}>Refresh</Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 3, cellPaddingInlineSM: 8, cellFontSizeSM: 12, headerBg: '#fafafa' } } }}>
          <Table<CreditNoteRefundRow>
            columns={columns} dataSource={q.data?.rows ?? []} rowKey="id" size="small"
            loading={q.isLoading} scroll={{ x: 1200 }}
            pagination={{
              current: page, pageSize, total: q.data?.total ?? 0, size: 'small', showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => { setPage(p); if (ps !== pageSize) setPageSize(ps); },
            }}
            locale={{ emptyText: q.error ? 'Failed to load. Try Refresh.' : 'No cash credit note refunds' }}
          />
        </ConfigProvider>
      </Card>

      <Modal
        title="Confirm Cash Refund" open={!!payRow} centered okText="Cash Paid"
        confirmLoading={payM.isPending} onCancel={() => { setPayRow(null); form.resetFields(); }}
        onOk={submitPay} destroyOnHidden
      >
        {payRow && (
          <div style={{ marginBottom: 20, padding: '14px 16px', border: '1px solid #e8edf3', borderRadius: 10, background: '#f8fafc' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Credit Note</Text>
                <div style={{ marginTop: 4, fontWeight: 600 }}>{payRow.creditNoteNo}</div>
                <Text type="secondary">{payRow.clientName}</Text>
                <div><Text type="secondary" style={{ fontSize: 12 }}>Invoice {payRow.salesInvoiceNo || '—'}</Text></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Cash to pay out</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>{formatCurrency(payRow.amount)}</Title>
              </div>
            </div>
          </div>
        )}
        <Form form={form} layout="vertical">
          <Form.Item name="receiverName" label="Receiver's Name"
            rules={[{ required: true, whitespace: true, message: 'Enter who receives the cash' }]}>
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="narration" label="Narration"><Input.TextArea rows={3} maxLength={500} showCount /></Form.Item>
        </Form>
      </Modal>

      <Drawer
        open={!!viewRow} width={760} onClose={() => setViewRow(null)} destroyOnHidden
        title={viewRow ? `Credit Note ${viewRow.creditNoteNo} — Invoice ${viewRow.salesInvoiceNo || ''}` : ''}
      >
        {viewRow && <InvoiceVoucherPanel creditNoteId={viewRow.creditNoteId} invoiceNo={viewRow.salesInvoiceNo} />}
      </Drawer>
    </div>
  );
};

export default SalesCreditNoteCash;