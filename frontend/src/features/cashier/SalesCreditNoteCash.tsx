// Cashier → Sales Credit Note: pending Direct Payment refunds across all configured payment modes.
import React, { useEffect, useState } from 'react';
import {
  Button, Card, Col, ConfigProvider, Drawer, Form, Input, message, Modal, Row, Select,
  Space, Table, Tag, Tooltip, Typography,
} from 'antd';
import { EyeOutlined, ReloadOutlined, SearchOutlined, FileAddOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import {
  useCreditNoteRefunds, useCreateCreditNotePaymentVoucher, type CreditNoteRefundRow,
} from './api/creditNoteRefundApi';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';
import InvoiceVoucherPanel from '../sales-credit-note/InvoiceVoucherPanel';
import { useRefundPaymentModes, useCashLedgers, useMappedBanks } from './api/cashierReceiptApi';
import { printVoucherPdf } from '../vouchers/utils/printVoucherPdf';

const { Title, Text } = Typography;
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const TAG: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', fontWeight: 500 };
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

const escapeHtml = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c] as string));

/** Prints the saved CNV using the shared journal voucher PDF API. */
async function printCreditNoteVoucher(row: CreditNoteRefundRow) {
  const journalId = Number(row.paymentJournalEntryId);
  if (!Number.isInteger(journalId) || journalId <= 0) {
    message.warning('The Credit Note Voucher is not available from the voucher API yet.');
    return;
  }
  await printVoucherPdf(journalId);
}

const SalesCreditNoteCash: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ? Number(company.company_key) : undefined;

  const [status, setStatus] = useState<'PENDING' | 'PAID' | null>('PENDING');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [range, setRange] = useState<[string, string]>(() => [
    dayjs(todayYmd()).startOf('month').format('YYYY-MM-DD'), todayYmd(),
  ]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [payRow, setPayRow] = useState<CreditNoteRefundRow | null>(null);
  const modesQ = useRefundPaymentModes();
  const cashQ = useCashLedgers();
  const banksQ = useMappedBanks();
  const paymentModes = modesQ.data ?? [];
  const cashLedgers = cashQ.data ?? [];
  const banks = banksQ.data ?? [];
  const [viewRow, setViewRow] = useState<CreditNoteRefundRow | null>(null);
  const [form] = Form.useForm<any>();
  const payM = useCreateCreditNotePaymentVoucher();
  const selectedModeId = Form.useWatch('paymentModeId', form);
  const selectedMode = paymentModes.find((m) => Number(m.id) === Number(selectedModeId));
  const modeCategory = String(selectedMode?.category || '').trim().toUpperCase();
  const isCashMode = modeCategory === 'CASH';
  const ledgerOptions = isCashMode
    ? cashLedgers.map((l) => ({ value: Number(l.ledger_account_id), label: `${l.ledger_code} — ${l.ledger_name}` }))
    : banks.map((b) => ({ value: Number(b.ledger_account_id), label: `${b.ledger_code ?? ''} — ${b.ledger_name || b.bank_name}` }));
  const selectedLedgerId = Form.useWatch('ledgerAccountId', form);

  useEffect(() => {
    if (!selectedMode) return;
    form.setFieldValue('ledgerAccountId', undefined);
  }, [selectedModeId]);

  useEffect(() => {
    if (!selectedMode || selectedLedgerId) return;
    if (isCashMode) {
      const preferred = cashLedgers.find((l) => /cash\s*in\s*hand/i.test(l.ledger_name ?? ''))
        ?? cashLedgers.find((l) => l.is_default) ?? cashLedgers[0];
      if (preferred) form.setFieldValue('ledgerAccountId', preferred.ledger_account_id);
    } else if (banks.length === 1) {
      form.setFieldValue('ledgerAccountId', banks[0].ledger_account_id);
    }
  }, [selectedModeId, selectedMode, isCashMode, cashLedgers, banks, selectedLedgerId, form]);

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
    // New source credit notes can be paid directly. The backend creates or
    // reuses the Accounts refund row atomically from the Sales credit-note ID.
    form.setFieldsValue({
      receiverName: r.clientName,
      ledgerAccountId: undefined,
      narration: `Refund - Credit Note ${r.creditNoteNo} - ${r.clientName}`,
      paymentModeId: undefined, bankId: undefined, bankName: undefined, referenceNo: undefined, chequeNo: undefined, chequeDate: undefined,
    });
    setPayRow(r);
  };

  const submitPay = async () => {
    if (!payRow) return;
    const v = await form.validateFields();
    try {
      const result = await payM.mutateAsync({
        creditNoteId: Number(payRow.creditNoteId), paymentModeId: Number(v.paymentModeId),
        ledgerAccountId: v.ledgerAccountId ? Number(v.ledgerAccountId) : undefined,
        bankId: v.bankId
          ? Number(v.bankId)
          : (!isCashMode && v.ledgerAccountId
            ? banks.find((b) => Number(b.ledger_account_id) === Number(v.ledgerAccountId))?.bank_id
            : undefined),
        receiverName: v.receiverName.trim(), narration: v.narration?.trim() || undefined, bankName: v.bankName?.trim() || undefined,
        referenceNo: v.referenceNo?.trim() || undefined, chequeNo: v.chequeNo?.trim() || undefined,
        chequeDate: v.chequeDate || undefined,
      });
      const postedImmediately = Boolean(result?.data?.posted);
      message.success(postedImmediately
        ? 'Cash Credit Note Voucher created and posted to the General Ledger.'
        : 'Credit Note Voucher created and sent to Accounts for approval.');
      const previewLines = result?.data?.accountingPreview ?? [];
      if (previewLines.length) {
        Modal.info({
          title: `Accounting Preview — ${result?.data?.paymentVoucherNumber || payRow.creditNoteNo}`,
          width: 850,
          content: (
            <div>
              <p>{postedImmediately
                ? 'Cash entry posted successfully to the General Ledger.'
                : 'Draft saved. Accounts will review and can edit all accounting lines before posting.'}</p>
              <Table
                size="small"
                pagination={false}
                rowKey={(_, index) => String(index)}
                dataSource={previewLines}
                columns={[
                  { title: 'Ledger', render: (_: unknown, line: any) => `${line.accountCode || line.accountId} — ${line.accountName || ''}` },
                  { title: 'Debit', dataIndex: 'debit', align: 'right' as const, render: (value: number) => formatCurrency(Number(value) || 0) },
                  { title: 'Credit', dataIndex: 'credit', align: 'right' as const, render: (value: number) => formatCurrency(Number(value) || 0) },
                  { title: 'Narration', dataIndex: 'narration' },
                ]}
              />
            </div>
          ),
        });
      }
      await q.refetch();
      setPayRow(null);
      form.resetFields();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to record refund');
    }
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
    {
      title: 'Payment Mode', dataIndex: 'paymentMode', width: 170,
      render: (v: string, r) => (
        <div style={{ display: 'grid', gap: 2 }}>
          <Text>{v || '—'}</Text>
          <Text type="secondary" style={{ fontSize: 11 }}>
            {String(r.modeCategory || '').toUpperCase() === 'CASH' ? 'Cash' : 'Other than Cash'}
          </Text>
        </div>
      ),
    },
    { title: 'Paid By', dataIndex: 'paidByName', width: 140, render: (v: string | null) => v || '—' },
    { title: 'Receiver', dataIndex: 'receiverName', width: 160, render: (v: string | null) => v || '—' },
    {
      title: 'Credit Note Voucher (CNV)', key: 'cnv', width: 220, align: 'center',
      render: (_, r) => r.paymentVoucherNumber ? (
        <Space size={6}>
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>CNV {r.paymentVoucherNumber}</Text>
          <Tooltip title="Print Credit Note Voucher">
            <Button type="text" size="small" style={BTN} icon={<PrinterOutlined />} onClick={() => { void printCreditNoteVoucher(r); }} />
          </Tooltip>
        </Space>
      ) : <Text type="secondary">Not created</Text>,
    },
    {
      title: 'Action', key: 'action', width: 100, align: 'center', fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="View credit note request">
            <Button type="text" size="small" style={BTN} icon={<EyeOutlined />} onClick={() => setViewRow(r)} />
          </Tooltip>
          {!r.paymentVoucherNumber && r.status !== 'PAID' && (
            <Tooltip title="Create Credit Note Voucher">
              <Button
                size="small"
                type="primary"
                style={BTN}
                icon={<FileAddOutlined />}
                onClick={() => openPay(r)}
              />
            </Tooltip>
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
            columns={columns} dataSource={q.data?.rows ?? []}
            rowKey={(r) => r.id ?? `credit-note-${r.creditNoteId}`} size="small"
            loading={q.isLoading} scroll={{ x: 1200 }}
            pagination={{
              current: page, pageSize, total: q.data?.total ?? 0, size: 'small', showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => { setPage(p); if (ps !== pageSize) setPageSize(ps); },
            }}
            locale={{ emptyText: q.error ? 'Failed to load. Try Refresh.' : 'No credit note refunds' }}
          />
        </ConfigProvider>
      </Card>

      <Modal
        title={isCashMode ? 'Create & Post Cash Credit Note Voucher' : 'Create Credit Note Voucher for Accounts Approval'}
        open={!!payRow} centered
        okText={<><FileAddOutlined /> {isCashMode ? 'Create & Post' : 'Create & Send for Approval'}</>}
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
                <Text type="secondary" style={{ fontSize: 12 }}>Refund amount to pay</Text>
                <Title level={4} style={{ margin: '4px 0 0', whiteSpace: 'nowrap' }}>{formatCurrency(payRow.amount)}</Title>
              </div>
            </div>
          </div>
        )}
        <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: '#f0f7ff', border: '1px solid #d6e8ff' }}>
          <Text strong style={{ fontSize: 12 }}>Voucher workflow</Text>
          <div style={{ fontSize: 12, marginTop: 4 }}>Cashier creates the Credit Note Voucher. Accounts reviews and posts it to the General Ledger.</div>
          <Text type="secondary" style={{ fontSize: 11 }}>Creating this voucher does not post any General Ledger entry.</Text>
        </div>
        <Form form={form} layout="vertical">
          <Form.Item name="paymentModeId" label="Payment Mode" rules={[{ required: true, message: 'Select a payment mode' }]}>
            <Select showSearch optionFilterProp="label" loading={modesQ.isLoading} placeholder="Select active payment mode"
              options={paymentModes.map((m) => ({ value: Number(m.id), label: m.name }))} />
          </Form.Item>
          {selectedMode && <Form.Item name="ledgerAccountId" label={isCashMode ? 'Cash In Hand Ledger' : 'Payment Ledger'} rules={[{ required: true, message: isCashMode ? 'Select cash ledger' : 'Select payment ledger' }]}><Select showSearch optionFilterProp="label" loading={isCashMode ? cashQ.isLoading : banksQ.isLoading} placeholder={isCashMode ? 'Select Cash In Hand ledger' : 'Select bank / payment ledger'} options={ledgerOptions} /></Form.Item>}
          {modeCategory === 'CHEQUE' && <>
            <Form.Item name="bankName" label="Drawee Bank Name" rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
            <Form.Item name="chequeNo" label="Cheque Number" rules={[{ required: true, whitespace: true }]}><Input /></Form.Item>
            <Form.Item name="chequeDate" label="Cheque Date" rules={[{ required: true }]}><Input type="date" /></Form.Item>
          </>}
          {(modeCategory === 'BANK' || modeCategory === 'WALLET') && <Form.Item name="referenceNo" label="Transaction / Reference Number" rules={modeCategory === 'WALLET' ? [{ required: true, whitespace: true }] : []}><Input /></Form.Item>}
          <Form.Item name="receiverName" label="Receiver's Name"
            rules={[{ required: true, whitespace: true, message: 'Enter the receiver name' }]}>
            <Input maxLength={255} autoFocus />
          </Form.Item>
          <Form.Item name="narration" label="Narration"><Input.TextArea rows={3} maxLength={500} showCount /></Form.Item>
        </Form>
      </Modal>

      <Drawer
        open={!!viewRow} width={760} onClose={() => setViewRow(null)} destroyOnHidden
        title={viewRow ? `Credit Note ${viewRow.creditNoteNo} — Invoice ${viewRow.salesInvoiceNo || ''}` : ''}
      >
        {viewRow && (
          <>
            <Card size="small" style={{ marginBottom: 12 }}>
              <Row gutter={[12, 8]}>
                <Col span={12}><Text type="secondary">Company Key</Text><div>{viewRow.companyKey ?? '—'}</div></Col>
                <Col span={12}><Text type="secondary">Payment Status</Text><div>{viewRow.status}</div></Col>
                <Col span={12}><Text type="secondary">Receiver</Text><div>{viewRow.receiverName || '—'}</div></Col>
                <Col span={12}><Text type="secondary">Paid By</Text><div>{viewRow.paidByName || '—'}</div></Col>
                <Col span={24}><Text strong>D.M. Details</Text></Col>
                <Col span={12}><Text type="secondary">Bank</Text><div>{viewRow.bankName || '—'}</div></Col>
                <Col span={12}><Text type="secondary">Reference No.</Text><div>{viewRow.referenceNo || '—'}</div></Col>
                <Col span={12}><Text type="secondary">Cheque No.</Text><div>{viewRow.chequeNo || '—'}</div></Col>
                <Col span={12}><Text type="secondary">Cheque Date</Text><div>{viewRow.chequeDate ? fmtDate(viewRow.chequeDate) : '—'}</div></Col>
                <Col span={24}><Text type="secondary">Payment Narration</Text><div>{viewRow.narration || '—'}</div></Col>
                <Col span={24}><Text type="secondary">Paid At</Text><div>{viewRow.paidAt ? fmtDate(viewRow.paidAt) : 'Not paid yet'}</div></Col>
              </Row>
            </Card>
            <InvoiceVoucherPanel creditNoteId={viewRow.creditNoteId} invoiceNo={viewRow.salesInvoiceNo} />
          </>
        )}
      </Drawer>
    </div>
  );
};

export default SalesCreditNoteCash;