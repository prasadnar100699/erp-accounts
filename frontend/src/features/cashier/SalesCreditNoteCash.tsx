// Cashier → Sales Credit Note: pending Direct Payment refunds across all configured payment modes.
import React, { useEffect, useState } from 'react';
import {
  Alert, Button, Card, Col, ConfigProvider, DatePicker, Descriptions, Drawer, Form, Input, message, Modal, Row, Select,
  Space, Table, Tag, Tooltip, Typography,
} from 'antd';
import {
  EyeOutlined, ReloadOutlined, SearchOutlined, FileAddOutlined, PrinterOutlined, WarningOutlined,
  CaretDownOutlined, CaretUpOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import {
  useCreditNoteRefunds, useCreateCreditNotePaymentVoucher, usePreviewCreditNotePaymentVoucher, type CreditNoteRefundRow,
} from './api/creditNoteRefundApi';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';
import { useRefundPaymentModes, useCashLedgers, useMappedBanks } from './api/cashierReceiptApi';
import { printVoucherPdf } from '../vouchers/utils/printVoucherPdf';
import InvoiceVoucherPanel from '../sales-credit-note/InvoiceVoucherPanel';

const { Title, Text } = Typography;
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const fmtDateTime = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY HH:mm') : '—');
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };
const MONO: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12, whiteSpace: 'nowrap' };

const mono = (v?: React.ReactNode, strong = false) => (
  v ? <Text strong={strong} style={MONO}>{v}</Text> : <Text type="secondary">—</Text>
);

/** SIG_CSH0234X_2026 and SIG_CSH0234_2026 are treated as the same invoice. */
const normalizeInvoiceNo = (v?: string | null) => String(v ?? '').toUpperCase().trim().replace(/X(?=_\d{4}$)/, '');

/** Returns the other invoice number when the linked voucher was raised for a different invoice. */
function voucherMismatch(row: any): string | null {
  const found = /Sales Invoice\s*-?\s*(SI\w+)/i.exec(row.salesInvoiceVoucher?.narration ?? '')?.[1];
  return found && normalizeInvoiceNo(found) !== normalizeInvoiceNo(row.salesInvoiceNo) ? found : null;
}

/** True when a payment record does not belong to this invoice / client. */
function isForeignPayment(row: any, x: any): boolean {
  if (x.sourceType === 'CASH_SALES_INVOICE') {
    return normalizeInvoiceNo(x.sourceReference) !== normalizeInvoiceNo(row.salesInvoiceNo);
  }
  return Boolean(x.receiverName) && x.receiverName.trim() !== String(row.clientName ?? '').trim();
}

const InvoiceVoucherNo: React.FC<{ row: any }> = ({ row }) => {
  const voucher = row.salesInvoiceVoucher;
  if (!voucher?.exists) return <Tag color="warning" style={{ margin: 0 }}>Not posted</Tag>;
  const other = voucherMismatch(row);
  return (
    <Space size={4}>
      {mono(voucher.voucherNumber, true)}
      {other && (
        <Tooltip title={`This voucher was raised for ${other}, not ${row.salesInvoiceNo}`}>
          <WarningOutlined style={{ color: '#fa541c' }} />
        </Tooltip>
      )}
    </Space>
  );
};

const cnvStatus = (row: any) => {
  if (!row.paymentVoucherNumber) return <Tag style={{ margin: 0 }}>Not created</Tag>;
  if (row.status === 'PAID') return <Tag color="success" style={{ margin: 0 }}>Paid</Tag>;
  return row.accountingPosted
    ? <Tag color="processing" style={{ margin: 0 }}>Posted, unpaid</Tag>
    : <Tag color="warning" style={{ margin: 0 }}>Pending approval</Tag>;
};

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
  const previewM = usePreviewCreditNotePaymentVoucher();
  const [accountingPreview, setAccountingPreview] = useState<any>(null);
  const [showInvoiceAccounting, setShowInvoiceAccounting] = useState(false);
  const selectedModeId = Form.useWatch('paymentModeId', form);
  const selectedMode = paymentModes.find((m) => Number(m.id) === Number(selectedModeId));
  const modeCategory = String(selectedMode?.category || '').trim().toUpperCase();
  const isCashMode = modeCategory === 'CASH';
  const ledgerOptions = isCashMode
    ? cashLedgers.map((l) => ({ value: Number(l.ledger_account_id), label: `${l.ledger_code} — ${l.ledger_name}` }))
    : banks.map((b) => ({ value: Number(b.ledger_account_id), label: `${b.ledger_code ?? ''} — ${b.ledger_name || b.bank_name}` }));
  const selectedLedgerId = Form.useWatch('ledgerAccountId', form);
  // Re-run the backend preview when mode-specific payment details change.
  const referenceNo = Form.useWatch('referenceNo', form);
  const chequeNo = Form.useWatch('chequeNo', form);
  const chequeDate = Form.useWatch('chequeDate', form);
  const bankName = Form.useWatch('bankName', form);
  const receiverName = Form.useWatch('receiverName', form);
  const narration = Form.useWatch('narration', form);

  const modeName = (x: any) => x.paymentMode || x.instrumentMode
    || paymentModes.find((m) => Number(m.id) === Number(x.paymentModeId))?.name
    || (x.paymentModeId ? `Mode #${x.paymentModeId}` : '—');

  useEffect(() => {
    if (!selectedMode) return;
    form.setFieldValue('ledgerAccountId', undefined);
    setAccountingPreview(null);
  }, [selectedModeId]);

  const isUpiMode = modeCategory === 'UPI';
  const isWalletMode = modeCategory === 'WALLET';
  const needsReferenceNo = isUpiMode || isWalletMode;
  const previewDetailsReady = modeCategory === 'CHEQUE'
    ? Boolean(String(chequeNo || '').trim() && chequeDate && String(bankName || '').trim())
    : needsReferenceNo
      ? Boolean(String(referenceNo || '').trim())
      : true;

  useEffect(() => {
    setAccountingPreview(null);
    if (!payRow || !selectedMode || !selectedLedgerId || !previewDetailsReady) return;

    const bank = banks.find((b) => Number(b.ledger_account_id) === Number(selectedLedgerId));
    const payload = {
      creditNoteId: Number(payRow.creditNoteId),
      paymentModeId: Number(selectedModeId),
      receiverName: String(receiverName || payRow.clientName || 'Customer').trim(),
      narration: narration || undefined,
      ledgerAccountId: Number(selectedLedgerId),
      bankId: !isCashMode ? (form.getFieldValue('bankId') ? Number(form.getFieldValue('bankId')) : bank?.bank_id) : undefined,
      bankName: bankName || bank?.bank_name || undefined,
      referenceNo: String(referenceNo || '').trim() || undefined,
      chequeNo: String(chequeNo || '').trim() || undefined,
      chequeDate: chequeDate || undefined,
    };

    let active = true;
    const timer = window.setTimeout(() => {
      previewM.mutateAsync(payload)
        .then((result) => { if (active) setAccountingPreview(result); })
        .catch((error: any) => {
          if (active) setAccountingPreview({ error: error?.response?.data?.message || 'Unable to calculate accounting preview.' });
        });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [
    payRow?.creditNoteId, selectedModeId, selectedLedgerId, banks, isCashMode,
    previewDetailsReady, referenceNo, chequeNo, chequeDate, bankName,
    receiverName, narration,
  ]);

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
      narration: `Refund - Credit Note ${r.creditNoteNo} - ${r.clientName} against Sales Invoice ${r.salesInvoiceNo}`,
      paymentModeId: undefined, bankId: undefined, bankName: undefined, referenceNo: undefined, chequeNo: undefined, chequeDate: undefined,
    });
    setAccountingPreview(null);
    setShowInvoiceAccounting(false);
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
      render: (v: string) => mono(v, true),
    },
    { title: 'Date', dataIndex: 'creditNoteDate', width: 100, align: 'center', render: fmtDate },
    { title: 'Sales Invoice No.', dataIndex: 'salesInvoiceNo', width: 165, render: (v: string) => mono(v) },
    {
      title: 'Invoice Voucher No.', key: 'invoiceVoucher', width: 165,
      render: (_, r) => <InvoiceVoucherNo row={r} />,
    },
    { title: 'Client', dataIndex: 'clientName', width: 230, render: (v: string) => v || '—' },
    {
      title: 'Credit Note Amount', dataIndex: 'amount', width: 150, align: 'right',
      render: (v: number) => <Text strong style={MONO}>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Payment Mode', dataIndex: 'paymentMode', width: 140,
      render: (v: string, r: any) => (
        <div>
          <div>{v || <Text type="secondary">Not selected</Text>}</div>
          <Text type="secondary" style={{ fontSize: 11 }}>{r.modeCategory || '—'}</Text>
        </div>
      ),
    },
    { title: 'Paid By', dataIndex: 'paidByName', width: 130, render: (v: string | null) => v || '—' },
    { title: 'Receiver Name', dataIndex: 'receiverName', width: 200, render: (v: string | null) => v || '—' },
    {
      title: 'CNV Details', key: 'cnv', width: 210,
      render: (_, r) => (
        <div style={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
          {r.paymentVoucherNumber && (
            <Space size={4}>
              {mono(r.paymentVoucherNumber, true)}
              <Tooltip title="Print Credit Note Voucher">
                <Button type="text" size="small" style={BTN} icon={<PrinterOutlined />} onClick={() => { void printCreditNoteVoucher(r); }} />
              </Tooltip>
            </Space>
          )}
          {cnvStatus(r)}
        </div>
      ),
    },
    {
      title: 'Action', key: 'action', width: 90, align: 'center', fixed: 'right',
      render: (_, r: any) => {
        const wrongVoucher = voucherMismatch(r);
        const canCreate = r.canCreateVoucher && !wrongVoucher;
        const reason = wrongVoucher
          ? `Linked invoice voucher belongs to ${wrongVoucher}. Ask Accounts to correct it.`
          : (r.invoicePostingMessage || 'Post the linked Sales Invoice before creating this voucher.');
        return (
          <Space size={2}>
            <Tooltip title="View all details">
              <Button type="text" size="small" style={BTN} icon={<EyeOutlined />} onClick={() => setViewRow(r)} />
            </Tooltip>
            {!r.paymentVoucherNumber && r.status !== 'PAID' && (
              <Tooltip title={canCreate ? 'Create Credit Note Voucher' : reason}>
                <Button size="small" type="primary" style={BTN} icon={<FileAddOutlined />}
                  disabled={!canCreate} onClick={() => openPay(r)} />
              </Tooltip>
            )}
          </Space>
        );
      },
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

  const view: any = viewRow;
  const invoice: any = view?.salesInvoiceDetails;
  const section: React.CSSProperties = { marginBottom: 16 };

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
        <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 4, cellPaddingInlineSM: 8, cellFontSizeSM: 12, headerBg: '#fafafa' } } }}>
          <Table<CreditNoteRefundRow>
            columns={columns} dataSource={q.data?.rows ?? []}
            rowKey={(r) => r.id ?? `credit-note-${r.creditNoteId}`} size="small"
            loading={q.isLoading} scroll={{ x: 1740 }}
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
        title={(
          <div style={{ paddingRight: 24 }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>Create Credit Note Voucher</div>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {isCashMode ? 'Cash refund, posted immediately' : 'Refund sent to Accounts for approval'}
            </Text>
          </div>
        )}
        open={!!payRow} centered width={720} maskClosable={false}
        okText={isCashMode ? 'Create & Post' : 'Create & Send for Approval'}
        okButtonProps={{ icon: <FileAddOutlined /> }}
        confirmLoading={payM.isPending} onCancel={() => { setPayRow(null); form.resetFields(); }}
        onOk={submitPay} destroyOnHidden
        styles={{ body: { maxHeight: 'calc(100vh - 190px)', overflowY: 'auto', overflowX: 'hidden', paddingTop: 4 } }}
      >
        {payRow && (
          <div style={{ marginBottom: 12 }}>
            <Card
              size="small"
              title={
                <Space size={8}>
                  <Text strong>Sales Invoice Accounting (Reference)</Text>
                  <Tag color={payRow.salesInvoiceVoucher?.isPosted ? 'success' : 'warning'}>
                    {payRow.salesInvoiceVoucher?.isPosted ? 'Posted to GL' : 'Not posted'}
                  </Tag>
                </Space>
              }
              extra={
                <Button
                  type="text"
                  size="small"
                  aria-label={showInvoiceAccounting ? 'Hide Sales Invoice accounting' : 'Show Sales Invoice accounting'}
                  title={showInvoiceAccounting ? 'Hide accounting details' : 'Show accounting details'}
                  icon={showInvoiceAccounting ? <CaretUpOutlined /> : <CaretDownOutlined />}
                  onClick={() => setShowInvoiceAccounting((shown) => !shown)}
                />
              }
              style={{ borderColor: '#d9d9d9' }}
              styles={{ body: { padding: showInvoiceAccounting ? 10 : 0, display: showInvoiceAccounting ? 'block' : 'none' } }}
            >
              {payRow.salesInvoiceVoucher?.exists && Array.isArray(payRow.salesInvoiceVoucher.lines)
                && payRow.salesInvoiceVoucher.lines.length > 0 ? (
                <>
                  <Descriptions
                    size="small"
                    column={2}
                    style={{ marginBottom: 8 }}
                    items={[
                      { key: 'invoice', label: 'Sales Invoice', children: mono(payRow.salesInvoiceNo, true) },
                      { key: 'voucher', label: 'Voucher No.', children: mono(payRow.salesInvoiceVoucher.voucherNumber, true) },
                      { key: 'date', label: 'Voucher Date', children: fmtDate(payRow.salesInvoiceVoucher.voucherDate) },
                      { key: 'posted', label: 'Posted At', children: fmtDateTime(payRow.salesInvoiceVoucher.postedAt) },
                    ]}
                  />
                  <Table
                    size="small"
                    bordered
                    pagination={false}
                    rowKey={(_, index) => String(index)}
                    dataSource={payRow.salesInvoiceVoucher.lines}
                    columns={[
                      { title: 'Ledger Code', dataIndex: 'account_code', width: 110, render: (v: string) => mono(v) },
                      { title: 'Ledger Name', dataIndex: 'account_name', render: (v: string) => v || '—' },
                      { title: 'Debit', dataIndex: 'debit', align: 'right' as const, width: 130, render: (v: number) => formatCurrency(Number(v) || 0) },
                      { title: 'Credit', dataIndex: 'credit', align: 'right' as const, width: 130, render: (v: number) => formatCurrency(Number(v) || 0) },
                    ]}
                    scroll={{ x: 540 }}
                  />
                  <Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 11 }}>
                    Read-only reference from the linked Sales Invoice accounting voucher. These entries will not be changed by creating this Credit Note Voucher.
                  </Text>
                </>
              ) : (
                <Alert
                  type="warning"
                  showIcon
                  message="Sales Invoice accounting lines are not available."
                  description={payRow.invoicePostingMessage || 'Please ask Accounts to verify the linked Sales Invoice accounting voucher before proceeding.'}
                />
              )}
            </Card>
          </div>
        )}

        {payRow && (
          <div style={{ marginBottom: 16, border: '1px solid #d6e4ff', borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '12px 16px', background: '#f0f5ff' }}>
              <div style={{ minWidth: 0 }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Refund to</Text>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{payRow.clientName}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>Refund amount</Text>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#1d39c4', whiteSpace: 'nowrap', lineHeight: 1.3 }}>
                  {formatCurrency(payRow.amount)}
                </div>
              </div>
            </div>
            <Row gutter={12} style={{ padding: '8px 16px', margin: 0 }}>
              <Col xs={24} sm={8} style={{ paddingLeft: 0 }}>
                <Text type="secondary" style={{ fontSize: 11 }}>Credit Note No.</Text>
                <div>{mono(payRow.creditNoteNo, true)}</div>
              </Col>
              <Col xs={24} sm={8}>
                <Text type="secondary" style={{ fontSize: 11 }}>Sales Invoice No.</Text>
                <div>{mono(payRow.salesInvoiceNo, true)}</div>
              </Col>
              <Col xs={24} sm={8}>
                <Text type="secondary" style={{ fontSize: 11 }}>Invoice Voucher No.</Text>
                <div><InvoiceVoucherNo row={payRow} /></div>
              </Col>
            </Row>
          </div>
        )}
        <Form form={form} layout="vertical" requiredMark="optional">
          <Row gutter={12}>
            <Col xs={24} sm={8}>
              <Form.Item name="paymentModeId" label="Payment Mode" required rules={[{ required: true, message: 'Select a payment mode' }]} style={{ marginBottom: 12 }}>
                <Select showSearch optionFilterProp="label" loading={modesQ.isLoading} placeholder="Select mode"
                  options={paymentModes.map((m) => ({ value: Number(m.id), label: m.name }))} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={16}>
              <Form.Item name="ledgerAccountId" label={isCashMode ? 'Cash In Hand Ledger' : 'Payment Ledger'} required
                rules={[{ required: true, message: isCashMode ? 'Select cash ledger' : 'Select payment ledger' }]} style={{ marginBottom: 12 }}>
                <Select showSearch optionFilterProp="label" disabled={!selectedMode} popupMatchSelectWidth={false}
                  loading={isCashMode ? cashQ.isLoading : banksQ.isLoading}
                  placeholder={selectedMode ? 'Select ledger' : 'Select a payment mode first'} options={ledgerOptions} />
              </Form.Item>
            </Col>
            {modeCategory === 'CHEQUE' && <>
              <Col xs={24} sm={12}>
                <Form.Item name="chequeNo" label="Cheque Number" required rules={[{ required: true, whitespace: true, message: 'Enter the cheque number' }]} style={{ marginBottom: 12 }}>
                  <Input placeholder="Cheque number" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="chequeDate" label="Cheque Date" required rules={[{ required: true, message: 'Select the cheque date' }]} style={{ marginBottom: 12 }}
                  getValueProps={(v?: string) => ({ value: v ? dayjs(v) : null })}
                  normalize={(v) => (v ? v.format('YYYY-MM-DD') : undefined)}>
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="bankName" label="Drawee Bank Name" required rules={[{ required: true, whitespace: true, message: 'Enter the bank name' }]} style={{ marginBottom: 12 }}>
                  <Input placeholder="Bank name" />
                </Form.Item>
              </Col>
            </>}
            {(modeCategory === 'BANK' || modeCategory === 'WALLET' || modeCategory === 'UPI') && (
              <Col xs={24} sm={12}>
                <Form.Item name="referenceNo" label="Transaction / Receipt Reference No." required={modeCategory === 'WALLET' || modeCategory === 'UPI'}
                  rules={modeCategory === 'WALLET' || modeCategory === 'UPI' ? [{ required: true, whitespace: true, message: 'Enter the transaction / receipt reference number' }] : []} style={{ marginBottom: 12 }}>
                  <Input placeholder="Reference number" />
                </Form.Item>
              </Col>
            )}
            <Col xs={24} sm={['CHEQUE', 'BANK', 'WALLET'].includes(modeCategory) ? 12 : 24}>
              <Form.Item name="receiverName" label="Receiver's Name" required
                rules={[{ required: true, whitespace: true, message: 'Enter the receiver name' }]} style={{ marginBottom: 12 }}>
                <Input maxLength={255} />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="narration" label="Narration" style={{ marginBottom: 20 }}>
                <Input.TextArea rows={2} maxLength={500} showCount />
              </Form.Item>
            </Col>
          </Row>
        </Form>
        {selectedLedgerId && (
          <Card size="small" title="Accounting Preview (from backend)" style={{ marginBottom: 12 }}
            loading={previewM.isPending}>
            {accountingPreview?.error ? (
              <Alert type="error" showIcon message={accountingPreview.error} />
            ) : accountingPreview?.lines?.length ? (
              <>
                <Table size="small" pagination={false} rowKey={(_, index) => String(index)}
                  dataSource={accountingPreview.lines}
                  columns={[
                    { title: 'Ledger', render: (_: unknown, line: any) => `${line.accountCode || line.accountId} — ${line.accountName || ''}` },
                    { title: 'Debit', dataIndex: 'debit', align: 'right' as const, render: (v: number) => formatCurrency(Number(v) || 0) },
                    { title: 'Credit', dataIndex: 'credit', align: 'right' as const, render: (v: number) => formatCurrency(Number(v) || 0) },
                    { title: 'Narration', dataIndex: 'narration' },
                  ]} />
                <Row justify="end" gutter={16} style={{ marginTop: 8 }}>
                  <Col><Text strong>Debit: {formatCurrency(accountingPreview.totalDebit || 0)}</Text></Col>
                  <Col><Text strong>Credit: {formatCurrency(accountingPreview.totalCredit || 0)}</Text></Col>
                  <Col><Tag color={accountingPreview.isBalanced ? 'success' : 'error'}>
                    {accountingPreview.isBalanced ? 'Balanced' : 'Unbalanced'}
                  </Tag></Col>
                </Row>
                <Alert style={{ marginTop: 8 }} type={accountingPreview.postsImmediately ? 'success' : 'info'}
                  showIcon message={accountingPreview.postsImmediately
                    ? 'Cash voucher will post immediately after creation.'
                    : 'Voucher will be sent to Accounts for review and approval.'} />
              </>
            ) : !selectedMode || !selectedLedgerId ? (
              <Text type="secondary">Select a payment mode and ledger to calculate the accounting preview.</Text>
            ) : !previewDetailsReady ? (
              <Alert type="info" showIcon message={
                needsReferenceNo
                  ? 'Enter the transaction / receipt reference number to calculate the preview.'
                  : 'Enter the required cheque details to calculate the preview.'
              } />
            ) : (
              <Text type="secondary">Preparing accounting preview…</Text>
            )}
          </Card>
        )}
        <Alert type="info" showIcon style={{ padding: '6px 12px', fontSize: 12 }}
          message={isCashMode
            ? 'This voucher is posted to the General Ledger immediately.'
            : 'Accounts will review this voucher and post it to the General Ledger.'} />
      </Modal>

      <Drawer
        open={!!view} width={860} onClose={() => setViewRow(null)} destroyOnHidden
        title={view ? `Credit Note ${view.creditNoteNo}` : ''}
      >
        {view && (
          <>
            {voucherMismatch(view) && (
              <Alert type="error" showIcon style={section}
                message={`Invoice voucher ${view.salesInvoiceVoucher.voucherNumber} was raised for ${voucherMismatch(view)}, not ${view.salesInvoiceNo}.`} />
            )}
            {!view.salesInvoiceVoucher?.exists && view.invoicePostingMessage && (
              <Alert type="warning" showIcon style={section} message={view.invoicePostingMessage} />
            )}

            <Descriptions title="Credit Note" bordered size="small" column={2} style={section}
              items={[
                { key: 'no', label: 'Credit Note No.', children: mono(view.creditNoteNo, true) },
                { key: 'date', label: 'Date', children: fmtDate(view.creditNoteDate) },
                { key: 'client', label: 'Client', span: 2, children: view.clientName || '—' },
                { key: 'amount', label: 'Credit Note Amount', children: <Text strong>{formatCurrency(view.amount)}</Text> },
                { key: 'status', label: 'Payment Status', children: <Tag color={view.status === 'PAID' ? 'success' : 'error'}>{view.status === 'PAID' ? 'Paid' : 'Unpaid'}</Tag> },
              ]}
            />

            <Descriptions title="Sales Invoice" bordered size="small" column={2} style={section}
              items={[
                { key: 'no', label: 'Sales Invoice No.', children: mono(view.salesInvoiceNo, true) },
                { key: 'voucher', label: 'Accounting Voucher No.', children: <InvoiceVoucherNo row={view} /> },
                { key: 'date', label: 'Invoice Date', children: fmtDate(invoice?.invoiceDate || invoice?.entryDate) },
                { key: 'approval', label: 'Approval', children: invoice?.approvalStatus || '—' },
                { key: 'mode', label: 'Invoice Payment Mode', children: view.salesInvoicePaymentMode || '—' },
                { key: 'status', label: 'Invoice Payment Status', children: invoice?.paymentStatus || '—' },
                { key: 'sub', label: 'Subtotal', children: formatCurrency(invoice?.subtotalAmount || 0) },
                { key: 'disc', label: 'Discount', children: formatCurrency(invoice?.discountAmount || 0) },
                { key: 'tax', label: 'Tax', children: formatCurrency(invoice?.taxAmount || 0) },
                { key: 'total', label: 'Invoice Total', children: <Text strong>{formatCurrency(invoice?.invoiceAmount || 0)}</Text> },
                { key: 'received', label: 'Received Amount', span: 2, children: formatCurrency(invoice?.receivedAmount || 0) },
              ]}
            />

            <div style={section}>
              <InvoiceVoucherPanel
                creditNoteId={view.creditNoteId}
                invoiceNo={view.salesInvoiceNo}
              />
            </div>

            <Descriptions title="Payment Details" bordered size="small" column={2} style={section}
              items={[
                { key: 'mode', label: 'Payment Mode', children: view.paymentMode || 'Not selected' },
                { key: 'cat', label: 'Mode Category', children: view.modeCategory || '—' },
                { key: 'paidBy', label: 'Paid By', children: view.paidByName || '—' },
                { key: 'receiver', label: 'Receiver Name', children: view.receiverName || '—' },
                { key: 'paidAt', label: 'Paid At', span: 2, children: view.paidAt ? fmtDateTime(view.paidAt) : 'Not paid yet' },
                { key: 'bank', label: 'Bank', children: view.bankName || '—' },
                { key: 'ref', label: 'Reference No.', children: view.referenceNo || '—' },
                { key: 'chq', label: 'Cheque No.', children: view.chequeNo || '—' },
                { key: 'chqDate', label: 'Cheque Date', children: fmtDate(view.chequeDate) },
              ]}
            />

            <Descriptions title="Credit Note Voucher (CNV)" bordered size="small" column={2} style={section}
              extra={view.paymentVoucherNumber && (
                <Button size="small" icon={<PrinterOutlined />} onClick={() => { void printCreditNoteVoucher(view); }}>Print CNV</Button>
              )}
              items={[
                { key: 'no', label: 'CNV No.', children: mono(view.paymentVoucherNumber, true) },
                { key: 'status', label: 'CNV Status', children: cnvStatus(view) },
                { key: 'narration', label: 'Narration', span: 2, children: view.narration || '—' },
              ]}
            />

            <Title level={5} style={{ fontSize: 14 }}>Sales Invoice Payment Vouchers</Title>
            <Table
              size="small" bordered pagination={false} scroll={{ x: 780 }}
              rowKey={(x: any) => String(x.cashTransactionId)}
              dataSource={view.salesInvoicePaymentVouchers || []}
              locale={{ emptyText: 'No invoice payment voucher records found.' }}
              columns={[
                {
                  title: 'Voucher No.',
                  render: (_: any, x: any) => (
                    <Space size={4}>
                      {mono(x.voucherNumber, true)}
                      {isForeignPayment(view, x) && (
                        <Tooltip title={`Belongs to ${x.sourceReference} (${x.receiverName || 'unknown'})`}>
                          <Tag color="error" style={{ margin: 0 }}>Check</Tag>
                        </Tooltip>
                      )}
                    </Space>
                  ),
                },
                { title: 'Date', dataIndex: 'paymentDate', render: fmtDate },
                { title: 'Payment Mode', render: (_: any, x: any) => modeName(x) },
                { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (v: number) => formatCurrency(Number(v) || 0) },
                { title: 'Reference', dataIndex: 'referenceNo', render: (v: string) => v || '—' },
                { title: 'Status', dataIndex: 'isPosted', render: (v: boolean) => <Tag color={v ? 'success' : 'warning'}>{v ? 'Posted' : 'Pending'}</Tag> },
              ]}
            />
          </>
        )}
      </Drawer>
    </div>
  );
};

export default SalesCreditNoteCash;