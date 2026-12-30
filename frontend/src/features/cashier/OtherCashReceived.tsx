import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert, Button, Card, Col, DatePicker, Descriptions, Form, Input, InputNumber, Modal, Row,
  Segmented, Select, Space, Spin, Steps, Table, Tag, Tooltip, Typography, message,
} from 'antd';
import {
  ArrowLeftOutlined, CheckCircleOutlined, EyeOutlined, PlusOutlined, SearchOutlined, SendOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import NewReceiptVoucher from '@/features/general-ledger/vouchers/NewReceiptVoucher';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { ApPageLayout, ROW_COLORS, swatch } from '@/features/ap/components/ApPageLayout';

const { Text, Title } = Typography;

type Receipt = {
  id: string; receiptNo: string; receiptDate: string; receivedFrom: string; category: string;
  purpose: string; amount: string; currencyCode: string; paymentMode: string; status: string;
  cashierName: string; description: string; narration?: string; remarks?: string; bankName?: string;
  instrumentNo?: string; instrumentDate?: string; accountReference?: string;
  referenceDocumentNo?: string; accountsRemarks?: string; voucherType?: string; voucherId?: string;
  isSubmittedToAccounts?: boolean; submittedToAccountsAt?: string; voucherCreated?: boolean;
  voucherNo?: string; voucherDate?: string; voucherCreatedAt?: string; voucherPosted?: boolean;
  voucherPostedAt?: string;
};

const GROUPS = [
  { key: 'draft', label: 'Draft', color: '#ffffff', statuses: ['DRAFT'] },
  { key: 'unpaid', label: 'Pending', color: ROW_COLORS.unpaid, statuses: ['PENDING_ACCOUNTS'] },
  { key: 'progress', label: 'In review', color: ROW_COLORS.progress, statuses: ['UNDER_REVIEW', 'APPROVED'] },
  { key: 'paid', label: 'Completed', color: ROW_COLORS.paid, statuses: ['VOUCHER_CREATED', 'POSTED'] },
  { key: 'rejected', label: 'Returned', color: ROW_COLORS.rejected, statuses: ['RETURNED'] },
];
const groupOf = (status: string) => GROUPS.find((g) => g.statuses.includes(status))?.key ?? 'draft';
const statusColor: Record<string, string> = {
  PENDING_ACCOUNTS: 'orange', UNDER_REVIEW: 'processing', RETURNED: 'red', APPROVED: 'blue',
  VOUCHER_CREATED: 'green', POSTED: 'success',
};

const words = (v?: string) => (v ? v.replace(/_/g, ' ') : '—');
const dmy = (v?: string) => (v ? dayjs(v).format('DD/MM/YYYY') : '—');
const money = (r: Receipt) => formatCurrency(Number(r.amount), { currencyCode: r.currencyCode });
const statusTag = (s: string) => <Tag color={statusColor[s] || 'default'} style={{ margin: 0 }}>{words(s)}</Tag>;
const errorText = (e: any, fallback: string) => e?.response?.data?.message || fallback;
const options = (values: string[]) => values.map((v) => ({ value: v, label: words(v) }));

export const OtherCashReceivedPage: React.FC<{ viewMode: 'cashier' | 'accounts' }> = ({ viewMode }) => {
  const isAccounts = viewMode === 'accounts';
  const BASE = isAccounts ? '/accounting/other-cash-received' : '/cashier/other-cash-received';
  const company: any = useCompany();
  const companyKey = Number(company?.company_key || 0);
  const nav = useNavigate();
  const { id } = useParams();
  const isNew = !isAccounts && (id === 'new' || window.location.pathname.endsWith('/new'));

  const [rows, setRows] = useState<Receipt[]>([]);
  const [record, setRecord] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [form] = Form.useForm();
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);

  // Popup modal state for viewing a receipt
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewLoading, setViewLoading] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);

  const load = async () => {
    if (!companyKey || isNew) return;
    setLoading(true);
    try {
      const r = await api.get(id ? `${BASE}/${id}` : BASE, { params: { companyKey } });
      if (id) setRecord(r.data?.data ?? r.data);
      else setRows(r.data?.data ?? r.data ?? []);
    } catch (e) {
      message.error(errorText(e, 'Unable to load other cash received'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { setRecord(null); load(); }, [id, companyKey]);

  const run = async (request: () => Promise<unknown>, done: string, failed: string, after: () => void) => {
    setSaving(true);
    try {
      await request();
      message.success(done);
      after();
    } catch (e) {
      message.error(errorText(e, failed));
    } finally {
      setSaving(false);
    }
  };

  const create = (v: any) => run(
    () => api.post(BASE, {
      ...v,
      companyKey,
      amount: Number(v.amount),
      paymentMode: 'CASH',
      accountReference: null,
      referenceDocumentNo: null,
      bankName: null,
      instrumentNo: null,
      instrumentDate: null,
      receiptDate: v.receiptDate.format('YYYY-MM-DD'),
    }),
    'Receipt saved as draft', 'Unable to save receipt', () => nav(BASE),
  );

  const send = (r: Receipt, onDone?: () => void) => run(
    () => api.post(`${BASE}/${r.id}/send-to-accounts`, {}, { params: { companyKey } }),
    'Receipt sent to Accounts', 'Unable to send receipt to Accounts', () => {
      load();
      onDone?.();
    },
  );

  const openViewModal = async (r: Receipt) => {
    setSelectedReceipt(r);
    setViewModalOpen(true);
    if (!companyKey) return;
    setViewLoading(true);
    try {
      const res = await api.get(`${BASE}/${r.id}`, { params: { companyKey } });
      setSelectedReceipt(res.data?.data ?? res.data);
    } catch (e) {
      message.error(errorText(e, 'Unable to load receipt details'));
    } finally {
      setViewLoading(false);
    }
  };

  const closeViewModal = () => {
    setViewModalOpen(false);
    setSelectedReceipt(null);
  };

  const openReceiptVoucher = () => setVoucherModalOpen(true);
  const closeReceiptVoucher = () => setVoucherModalOpen(false);
  const onVoucherCreated = async () => {
    setVoucherModalOpen(false);
    await load();
    if (selectedReceipt && viewModalOpen) {
      try {
        const res = await api.get(`${BASE}/${selectedReceipt.id}`, { params: { companyKey } });
        setSelectedReceipt(res.data?.data ?? res.data);
      } catch {
        // list already reloaded
      }
    }
    message.success('Receipt voucher created. Verify the voucher link/status in the receipt record.');
  };

  const header = (title: React.ReactNode, extra?: React.ReactNode) => (
    <Card size="small" style={{ marginBottom: 8 }}>
      <div className="flex items-center justify-between gap-3">
        <Space>
          <Button size="small" icon={<ArrowLeftOutlined />} aria-label="Back" onClick={() => nav(BASE)} />
          <Title level={5} style={{ margin: 0 }}>{title}</Title>
        </Space>
        {extra}
      </div>
    </Card>
  );

  const field = (name: string, label: string, control: React.ReactNode, required = false, span = 8) => (
    <Col xs={24} md={span}>
      <Form.Item name={name} label={label} rules={[{ required }]}>{control}</Form.Item>
    </Col>
  );

  // Reusable receipt details body for both modal and full-page view
  const renderReceiptContent = (rec: Receipt) => {
    const step = rec.voucherPosted ? 4 : rec.voucherCreated ? 3 : rec.isSubmittedToAccounts ? 2 : 1;
    const needsEntry = isAccounts && ['PENDING_ACCOUNTS', 'UNDER_REVIEW', 'RETURNED', 'APPROVED'].includes(rec.status);
    const items = (list: [string, React.ReactNode, number?][]) =>
      list.map(([label, value, span]) => ({ key: label, label, span, children: value || '—' }));

    return (
      <>
        <Card size="small" style={{ marginBottom: 8 }}>
          <Steps size="small" current={step} items={[
            { title: 'Saved' },
            { title: 'Sent to Accounts', description: rec.submittedToAccountsAt && dmy(rec.submittedToAccountsAt) },
            { title: 'Voucher created', description: rec.voucherNo },
            { title: 'Posted', description: rec.voucherPostedAt && dmy(rec.voucherPostedAt) },
          ]} />
        </Card>
        {rec.status === 'RETURNED' && (
          <Alert type="warning" showIcon style={{ marginBottom: 8 }} message="Returned by Accounts" description={rec.accountsRemarks} />
        )}
        <Row gutter={8}>
          <Col xs={24} lg={needsEntry ? 16 : 24}>
            <Card size="small" title="Receipt details">
              <Descriptions bordered size="small" column={{ xs: 1, md: 2 }} items={items([
                ['Receipt date', dmy(rec.receiptDate)], ['Received from', rec.receivedFrom],
                ['Category', rec.category], ['Purpose', rec.purpose],
                ['Payment mode', 'Cash'],
                ['Submitted by', rec.cashierName], ['Voucher date', rec.voucherDate && dmy(rec.voucherDate)],
                ['Description', rec.description, 2], ['Narration', rec.narration, 2],
                ['Cashier remarks', rec.remarks, 2], ['Accounts remarks', rec.accountsRemarks, 2],
              ])} />
            </Card>
          </Col>
          {needsEntry && (
            <Col xs={24} lg={8}>
              <Card size="small" title="Receipt voucher">
                <Text type="secondary">Create the Receipt Voucher using the existing General Ledger voucher screen. Select the debit Cash ledger and the appropriate credit ledger, then save the voucher.</Text>
                <Button block type="primary" icon={<FileTextOutlined />} style={{ marginTop: 12 }} onClick={openReceiptVoucher}>
                  Create Receipt Voucher
                </Button>
                {rec.voucherCreated && (
                  <Button block style={{ marginTop: 8 }} onClick={() => nav('/accounting/vouchers')}>
                    View created voucher
                  </Button>
                )}
              </Card>
            </Col>
          )}
        </Row>
      </>
    );
  };

  // ─── New receipt ───
  if (isNew) {
    const section = (title: string, children: React.ReactNode) => (
      <Card size="small" title={title} style={{ marginBottom: 8 }}><Row gutter={12}>{children}</Row></Card>
    );
    return (
      <div style={{ padding: 8 }}>
        {header('New cash receipt')}
        <Form form={form} layout="vertical" onFinish={create}
          initialValues={{ receiptDate: dayjs(), currencyCode: 'BIF' }}>
          {section('Receipt', <>
            {field('receiptDate', 'Receipt date', <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />, true)}
            {field('receivedFrom', 'Received from', <Input placeholder="Person or organisation" />, true)}
            {field('category', 'Category', <Select showSearch options={options(['Other Income', 'Capital / Owner Contribution',
              'Refund Received', 'Interest Received', 'Asset Sale', 'Staff Recovery', 'Miscellaneous', 'Other'])} />, true)}
            {field('amount', 'Amount', <InputNumber min={0.01} precision={2} style={{ width: '100%' }} />, true)}
            {field('currencyCode', 'Currency', <Select options={options(['BIF', 'USD', 'EUR', 'INR'])} />, true)}
            {field('purpose', 'Purpose', <Input />, true)}
          </>)}
          {section('Notes', <>
            {field('description', 'Description', <Input.TextArea rows={2} />, true, 24)}
            {field('narration', 'Narration for Accounts', <Input.TextArea rows={2} />, false, 12)}
            {field('remarks', 'Cashier remarks', <Input.TextArea rows={2} />, false, 12)}
          </>)}
          <div className="flex justify-end gap-2">
            <Button onClick={() => nav(BASE)}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={saving}>Save draft</Button>
          </div>
        </Form>
      </div>
    );
  }

  // ─── Receipt detail (direct URL fallback) ───
  if (id) {
    if (!record) return <div style={{ padding: 8 }}>{header('Cash receipt')}<Spin spinning={loading}><div style={{ height: 120 }} /></Spin></div>;

    return (
      <div style={{ padding: 8 }}>
        {header(<Space>{record.receiptNo}{statusTag(record.status)}</Space>,
          <Space size="middle">
            <Text strong style={{ fontSize: 18 }}>{money(record)}</Text>
            {!isAccounts && ['DRAFT', 'RETURNED'].includes(record.status) && (
              <Button type="primary" icon={<SendOutlined />} loading={saving} onClick={() => send(record)}>Send to Accounts</Button>
            )}
          </Space>)}
        {renderReceiptContent(record)}
        {isAccounts && (
          <NewReceiptVoucher
            open={voucherModalOpen}
            onClose={closeReceiptVoucher}
            onSuccess={onVoucherCreated}
          />
        )}
      </div>
    );
  }

  // ─── List ───
  const groups = GROUPS.filter((g) => !isAccounts || g.key !== 'draft');
  const needle = search.trim().toLowerCase();
  const searched = rows.filter((r) =>
    !needle || [r.receiptNo, r.receivedFrom, r.purpose].join(' ').toLowerCase().includes(needle));
  const visible = filter === 'all' ? searched : searched.filter((r) => groupOf(r.status) === filter);
  const totals = Array.from(new Set(visible.map((r) => r.currencyCode))).map((c) => ({
    label: `Total ${c}`,
    value: formatCurrency(visible.filter((r) => r.currencyCode === c).reduce((s, r) => s + Number(r.amount), 0), { currencyCode: c }),
  }));

  return (
    <ApPageLayout
      count={visible.length}
      loading={loading}
      onRefresh={load}
      search={<Input size="small" allowClear prefix={<SearchOutlined />} placeholder="Receipt, payer or purpose"
        value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 220 }} />}
      filters={<Segmented size="small" value={filter} onChange={(v) => setFilter(String(v))}
        options={[
          { value: 'all', label: `All (${searched.length})` },
          ...groups.map((g) => ({
            value: g.key,
            label: swatch(g.color, `${g.label} (${searched.filter((r) => groupOf(r.status) === g.key).length})`),
          })),
        ]} />}
      actions={!isAccounts && (
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => nav(`${BASE}/new`)}>New receipt</Button>
      )}
      totals={totals.length ? totals : undefined}
    >
      <Table<Receipt>
        rowKey="id" size="small" loading={loading} dataSource={visible} tableLayout="fixed"
        className="purchase-expense-table"
        scroll={{ x: 1150, y: 400 }}
        rowClassName={(r) => `ap-row-${groupOf(r.status)}`}
        pagination={{ defaultPageSize: 50, showSizeChanger: true, size: 'small' }}
        columns={[
          { title: 'Receipt no.', dataIndex: 'receiptNo', width: 150, fixed: 'left',
            render: (v: string, r) => <a className="font-mono font-semibold" onClick={() => openViewModal(r)}>{v}</a> },
          { title: 'Date', dataIndex: 'receiptDate', width: 105, render: dmy,
            sorter: (a, b) => dayjs(a.receiptDate).valueOf() - dayjs(b.receiptDate).valueOf() },
          { title: 'Received from', dataIndex: 'receivedFrom', width: 190, ellipsis: true },
          { title: 'Purpose', dataIndex: 'purpose', width: 220, ellipsis: true },
          { title: 'Mode', dataIndex: 'paymentMode', width: 130, render: () => 'Cash' },
          { title: 'Amount', width: 150, align: 'right', sorter: (a, b) => Number(a.amount) - Number(b.amount),
            render: (_, r) => <span className="font-mono">{money(r)}</span> },
          ...(isAccounts ? [{ title: 'Submitted by', dataIndex: 'cashierName', width: 140, ellipsis: true }] : []),
          { title: 'Status', dataIndex: 'status', width: 160, render: statusTag },
          { title: 'Voucher no.', dataIndex: 'voucherNo', width: 140, render: (v?: string) => v || '—' },
          { title: 'Actions', width: 100, fixed: 'right', align: 'center',
            render: (_, r) => (
              <Space size={2}>
                <Tooltip title={isAccounts ? 'Review' : 'View details'}>
                  <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => openViewModal(r)} />
                </Tooltip>
                {!isAccounts && ['DRAFT', 'RETURNED'].includes(r.status) && (
                  <Tooltip title="Send to Accounts">
                    <Button type="text" size="small" icon={<SendOutlined />} style={{ color: '#7c3aed' }} onClick={() => send(r)} />
                  </Tooltip>
                )}
                {isAccounts && ['PENDING_ACCOUNTS', 'UNDER_REVIEW', 'RETURNED', 'APPROVED'].includes(r.status) && !r.voucherCreated && (
                  <Tooltip title="Create Receipt Voucher">
                    <Button type="text" size="small" icon={<FileTextOutlined />} style={{ color: '#1677ff' }}
                      onClick={openReceiptVoucher} />
                  </Tooltip>
                )}
                {isAccounts && r.voucherCreated && (
                  <Tooltip title="Open vouchers">
                    <Button type="text" size="small" icon={<CheckCircleOutlined />} style={{ color: '#059669' }}
                      onClick={() => nav('/accounting/vouchers')} />
                  </Tooltip>
                )}
              </Space>
            ) },
        ]}
      />

      {/* Receipt view popup modal */}
      <Modal
        open={viewModalOpen}
        onCancel={closeViewModal}
        width={960}
        destroyOnClose
        title={
          selectedReceipt ? (
            <div className="flex items-center justify-between gap-3" style={{ paddingRight: 28 }}>
              <Space>
                <span>{selectedReceipt.receiptNo}</span>
                {statusTag(selectedReceipt.status)}
              </Space>
              <Text strong style={{ fontSize: 18 }}>{money(selectedReceipt)}</Text>
            </div>
          ) : 'Cash receipt'
        }
        footer={[
          <Button key="close" onClick={closeViewModal}>Close</Button>,
          selectedReceipt && !isAccounts && ['DRAFT', 'RETURNED'].includes(selectedReceipt.status) ? (
            <Button
              key="send"
              type="primary"
              icon={<SendOutlined />}
              loading={saving}
              onClick={() => send(selectedReceipt, closeViewModal)}
            >
              Send to Accounts
            </Button>
          ) : null,
        ].filter(Boolean)}
      >
        <Spin spinning={viewLoading}>
          {selectedReceipt && renderReceiptContent(selectedReceipt)}
        </Spin>
      </Modal>

      {isAccounts && (
        <NewReceiptVoucher
          open={voucherModalOpen}
          onClose={closeReceiptVoucher}
          onSuccess={onVoucherCreated}
        />
      )}
    </ApPageLayout>
  );
};

export default OtherCashReceivedPage;
