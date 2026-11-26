// frontend/src/features/expenses/AgentInvoices.tsx

import { useState, useMemo, useEffect, useCallback } from 'react';
import { Table, Input, Button, Tag, Typography, Space, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  EyeOutlined,
  PlusOutlined,
  BankOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';
import { getAgentInvoices, AgentInvoice } from '../../lib/agentInvoiceApi';
import AgentInvoiceDetailsModal from './AgentInvoiceDetailsModal';
import AgentInvoicePaymentModal from './AgentInvoicePaymentModal';
import { message, Modal } from 'antd';
import AgentPaymentConfirmationModal from './AgentPaymentConfirmationModal';
import api from '../../lib/api';
import { openPdfPrintPreview } from '../../lib/pdfPrintPreview';
import { formatCurrency as formatCurrencyFromMaster } from '../../lib/currencyFormatting';

const { Text } = Typography;

// Uniform action-button styling. Icon color + tooltip carry the meaning,
// so every action button shares the same compact circular shape.
const actionBtnStyle = (color: string): React.CSSProperties => ({ color });

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch { return val; }
}

function formatAmount(
  val: string | number | null | undefined,
  currencyCode?: string | null,
): string {
  return val == null || !Number.isFinite(Number(val))
    ? '—'
    : formatCurrencyFromMaster(val, { currencyCode });
}

const AgentInvoices: React.FC = () => {
  const [invoices, setInvoices] = useState<AgentInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [slipGeneratingId, setSlipGeneratingId] = useState<number | null>(null);

  const [paidIds, setPaidIds] = useState<Set<number>>(new Set());

  // Details modal state
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedNo, setSelectedNo] = useState('');

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPaymentData, setSelectedPaymentData] = useState<any>(null);

  // Payment confirmation modal state
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [selectedPaymentRecord, setSelectedPaymentRecord] = useState<any>(null);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAgentInvoices();
      setInvoices(data ?? []);
    } catch (err) {
      console.error('Failed to fetch agent invoices:', err);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const handleGenerateBankSlip = async (record: AgentInvoice) => {
    Modal.confirm({
      title: 'Generate Bank Slip?',
      content: `Generate bank slip for invoice ${record.invoice_number}?`,
      okText: 'Generate Bank Slip',
      onOk: async () => {
        try {
          setSlipGeneratingId(record.payment_waiting_id);
          await openPdfPrintPreview(async () => {
            const check = await api.get(`/agent-payments/check/${record.payment_waiting_id}`);
            const paymentId = check.data.payment_id;
            if (!paymentId) throw new Error('No payment record found for this invoice');
            await api.post(`/agent-payments/${paymentId}/generate-bank-slip`);
            const slip = await api.get(`/agent-payments/${paymentId}/bank-slip`, {
              responseType: 'blob',
            });
            return slip.data;
          });
          message.success('Bank slip print preview opened');
          fetchInvoices();
        } catch (err: any) {
          message.error(
            err?.response?.data?.message ||
              err?.message ||
              'Failed to generate bank slip',
          );
        } finally {
          setSlipGeneratingId(null);
        }
      },
    });
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return invoices;
    const q = search.toLowerCase();
    return invoices.filter((inv) =>
      inv.invoice_number?.toLowerCase().includes(q) ||
      inv.agent_name?.toLowerCase().includes(q) ||
      (inv.order_for ?? '').toLowerCase().includes(q) ||
      (inv.supplier_name ?? '').toLowerCase().includes(q)
    );
  }, [invoices, search]);

  const totals = useMemo(() => ({
    total_amount: filtered.reduce((s, i) => s + Number(i.total_amount ?? 0), 0),
    amount_need_to_pay: filtered.reduce((s, i) => s + Number(i.amount_need_to_pay ?? 0), 0),
  }), [filtered]);

  const openDetailsModal = (inv: AgentInvoice) => {
    setSelectedId(inv.payment_waiting_id);
    setSelectedNo(inv.invoice_number || '');
  };

  const closeDetailsModal = () => {
    setSelectedId(null);
    setSelectedNo('');
  };

  const openPaymentModal = (inv: AgentInvoice) => {
    setSelectedPaymentData({
      ...inv,
      remaining_amount: Number(inv.amount_need_to_pay ?? 0),
      remaining_amount_local: inv.amount_need_to_pay_local,
      currency_code: inv.currency_code,
      local_currency: inv.local_currency,
      invoice_fx_rate: inv.invoice_fx_rate,
      fx_rate_missing: inv.fx_rate_missing,
      supplier_category:
        (inv.transaction_type ?? '').toLowerCase() === 'international'
          ? 'INTERNATIONAL'
          : 'LOCAL',
    });
    setPaymentModalOpen(true);
  };

  const closePaymentModal = () => {
    setPaymentModalOpen(false);
    setSelectedPaymentData(null);
  };

  // A payment record exists (of any post-creation status). Once true, the
  // "Create Payment" action must stay disabled forever for this
  // invoice — domestic payments never progress past PAYMENT_CREATED, and
  // international ones pass through BANK_SLIP_GENERATED before PAID, so
  // checking only for 'PAID' left the button live at every earlier stage.
  const hasPaymentMade = (inv: AgentInvoice): boolean => {
    return (
      inv.payment_status === 'PAID' ||
      inv.payment_status === 'PAYMENT_CREATED' ||
      inv.payment_status === 'BANK_SLIP_GENERATED' ||
      !!(inv as any).payment_id ||
      !!(inv as any).payment_voucher_id ||
      paidIds.has(inv.payment_waiting_id)
    );
  };

  const exportCSV = () => {
    const headers = ['Invoice No', 'Date', 'Total Amount', 'Outstanding', 'Agent Name', 'Transaction', 'Bank', 'Order For', 'Remark'];
    const rows = filtered.map((inv) => [
      inv.invoice_number || '',
      formatDate(inv.invoice_date),
      Number(inv.total_amount ?? 0).toFixed(2),
      Number(inv.amount_need_to_pay ?? 0).toFixed(2),
      inv.agent_name || inv.supplier_name || '—',
      inv.transaction_type ?? '',
      inv.bank_name ?? '',
      inv.order_for ?? '',
      inv.remark ?? '',
    ]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-invoices-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<AgentInvoice> = [
    {
      title: 'Invoice No',
      dataIndex: 'invoice_number',
      key: 'invoice_number',
      ellipsis: true,
      sorter: (a, b) => (a.invoice_number || '').localeCompare(b.invoice_number || ''),
      render: (val: string) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>{val}</Text>
      ),
    },
    // {
    //   title: 'Date',
    //   dataIndex: 'invoice_date',
    //   key: 'invoice_date',
    //   align: 'center',
    //   sorter: (a, b) => new Date(a.invoice_date ?? 0).getTime() - new Date(b.invoice_date ?? 0).getTime(),
    //   render: (val) => <span style={{ fontSize: 12 }} className="text-slate-600">{formatDate(val)}</span>,
    // },
    {
      title: 'Agent Name',
      dataIndex: 'agent_name',
      key: 'agent_name',
      ellipsis: true,
      sorter: (a, b) => (a.agent_name || '').localeCompare(b.agent_name || ''),
      render: (val: string | null) => (
        <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>{val || '—'}</span>
      ),
    },
    {
      title: 'Total Amt',
      dataIndex: 'total_amount',
      key: 'total_amount',
      align: 'right',
      sorter: (a, b) => Number(a.total_amount ?? 0) - Number(b.total_amount ?? 0),
      render: (val, record: AgentInvoice) => <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>{formatAmount(val, record.currency_code)}</span>,
    },
    {
      title: 'Currency',
      dataIndex: 'currency_code',
      key: 'currency_code',
      align: 'center',
      width: 80,
      render: (val: string | null) => (
        <span className="font-mono text-slate-700" style={{ fontSize: 12 }}>
          {val || '—'}
        </span>
      ),
    },
    {
      title: 'FX Rate',
      dataIndex: 'invoice_fx_rate',
      key: 'invoice_fx_rate',
      align: 'right',
      width: 100,
      render: (val: number | null, record: any) => {
        if (record.fx_rate_missing) {
          return <Tag color="red" style={{ fontSize: 11 }}>Missing</Tag>;
        }
        if (val == null) return <span style={{ fontSize: 12 }}>—</span>;
        if (Number(val) === 1) {
          return <span style={{ fontSize: 12 }} className="text-slate-400">1.00</span>;
        }
        return (
          <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
            {Number(val).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 6,
            })}
          </span>
        );
      },
    },
    {
      title: 'Local Amt',
      dataIndex: 'total_amount_local',
      key: 'total_amount_local',
      align: 'right',
      render: (val: number | null, record: any) => {
        if (val == null) return <span style={{ fontSize: 12 }}>—</span>;
        return (
          <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
            {formatAmount(val, record.local_currency)}
          </span>
        );
      },
    },
    {
      title: 'Outstanding',
      dataIndex: 'amount_need_to_pay',
      key: 'amount_need_to_pay',
      align: 'right',
      sorter: (a, b) => Number(a.amount_need_to_pay ?? 0) - Number(b.amount_need_to_pay ?? 0),
      render: (val, record: AgentInvoice) => {
        const n = Number(val ?? 0);
        return (
          <span className="font-mono font-semibold" style={{ fontSize: 12, color: n > 0 ? '#f97316' : '#16a34a' }}>
            {formatAmount(val, record.currency_code)}
          </span>
        );
      },
    },
    {
      title: 'Payment Status',
      key: 'payment_status',
      align: 'center',
      width: 150,
      render: (_, record) => {
        const status = record.payment_status || 'PENDING';
        const colorMap: Record<string, string> = {
          PAID: 'green',
          ACCOUNTED: 'blue',
          PAYMENT_CREATED: 'cyan',
          BANK_SLIP_GENERATED: 'purple',
        };
        const color = colorMap[status] ?? 'orange';

        return (
          <Tag color={color} style={{ fontSize: 11, fontWeight: 500 }}>
            {status}
          </Tag>
        );
      },
    },
    {
      title: 'Transaction',
      dataIndex: 'transaction_type',
      key: 'transaction_type',
      align: 'center',
      filters: [
        { text: 'Local', value: 'local' },
        { text: 'International', value: 'international' },
      ],
      onFilter: (value, record) => (record.transaction_type ?? 'local').toLowerCase() === value,
      render: (val: string | null) => (
        <Tag
          color={(val ?? '').toLowerCase() === 'international' ? 'blue' : 'green'}
          style={{ fontSize: 11, borderRadius: 99, padding: '0 8px' }}
        >
          {val || 'Local'}
        </Tag>
      ),
    },
    {
      title: 'Bank',
      dataIndex: 'bank_name',
      key: 'bank_name',
      ellipsis: true,
      render: (val: string | null, record) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {val || ((record as any).bank_key ? `#${(record as any).bank_key}` : '—')}
        </span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'center',
      width: 200,
      render: (_, record) => {
        const hasOutstanding = Number(record.amount_need_to_pay ?? 0) > 0;

        // A payment already exists once payment_status leaves the pre-payment
        // states. Domestic payments terminate at PAYMENT_CREATED (there is no
        // confirmation step for them) — only international payments progress
        // further to BANK_SLIP_GENERATED and eventually PAID. Checking only
        // for 'PAID' here left "Create Payment" clickable for any
        // invoice sitting at an earlier status, even though a payment record
        // (and posted journal) already existed for it.
        const paymentAlreadyMade = hasPaymentMade(record);
        const isInternational = (record.transaction_type ?? '').toLowerCase() === 'international';

        // International payments need an explicit "generate bank slip" step
        // between payment creation and confirmation.
        const canGenerateBankSlip =
          isInternational &&
          record.payment_status === 'PAYMENT_CREATED';

        const canDownloadBankSlip =
          isInternational &&
          (
            record.payment_status === 'BANK_SLIP_GENERATED' ||
            record.payment_status === 'PAID'
          );

        const canConfirmPayment =
          isInternational &&
          record.payment_status === 'BANK_SLIP_GENERATED';

        // Domestic payments have no confirmation/PAID stage, so their
        // voucher PDF must be previewable as soon as PAYMENT_CREATED.
        const canDownloadPaymentVoucher =
          record.payment_status === 'PAID' ||
          (!isInternational && paymentAlreadyMade);

        return (
          <Space size={4}>
            {/* 1. View Invoice Details */}
            <Tooltip title="View Invoice Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={() => openDetailsModal(record)}
              />
            </Tooltip>

            {/* 2. Create Payment Voucher */}
            {!paymentAlreadyMade && (
              <Tooltip title={!hasOutstanding ? 'No outstanding amount' : 'Create Payment Voucher'}>
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={!hasOutstanding}
                  style={hasOutstanding ? actionBtnStyle('#1677FF') : undefined}
                  onClick={() => openPaymentModal(record)}
                />
              </Tooltip>
            )}

            {/* Domestic: open voucher print preview once payment exists */}
            {!isInternational && canDownloadPaymentVoucher && (
              <Tooltip title="Payment Voucher Print Preview">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileDoneOutlined />}
                  style={actionBtnStyle('#13C2C2')}
                  onClick={async () => {
                    try {
                      await openPdfPrintPreview(async () => {
                        const check = await api.get(`/agent-payments/check/${record.payment_waiting_id}`);
                        const paymentId = check.data.payment_id;
                        if (!paymentId) throw new Error('Payment not found');
                        const res = await api.get(`/agent-payments/${paymentId}/pdf`, { responseType: 'blob' });
                        return res.data;
                      });
                      message.success('Payment voucher print preview opened');
                    } catch (err: any) {
                      message.error(err?.message || 'Failed to open payment voucher preview');
                    }
                  }}
                />
              </Tooltip>
            )}

            {/* International Specific Actions */}
            {isInternational && (
              <>
                {/* Generate Bank Slip */}
                {canGenerateBankSlip && (
                  <Tooltip title="Generate Bank Slip">
                    <Button
                      type="text"
                      shape="circle"
                      size="small"
                      icon={<BankOutlined />}
                      loading={slipGeneratingId === record.payment_waiting_id}
                      style={actionBtnStyle('#FA8C16')}
                      onClick={() => handleGenerateBankSlip(record)}
                    />
                  </Tooltip>
                )}

                {/* Open Bank Slip Print Preview */}
                {canDownloadBankSlip && (
                  <Tooltip title="Bank Slip Print Preview">
                    <Button
                      type="text"
                      shape="circle"
                      size="small"
                      icon={<FilePdfOutlined />}
                      style={actionBtnStyle('#722ED1')}
                      onClick={async () => {
                        try {
                          await openPdfPrintPreview(async () => {
                            const check = await api.get(`/agent-payments/check/${record.payment_waiting_id}`);
                            const paymentId = check.data.payment_id;
                            if (!paymentId) throw new Error('Payment not found');
                            const res = await api.get(`/agent-payments/${paymentId}/bank-slip`, { responseType: 'blob' });
                            return res.data;
                          });
                          message.success('Bank slip print preview opened');
                        } catch (err: any) {
                          message.error(
                            err?.response?.data?.message ||
                              err?.message ||
                              'Failed to open bank slip preview',
                          );
                        }
                      }}
                    />
                  </Tooltip>
                )}

                {/* Confirm Payment */}
                {canConfirmPayment && (
                  <Tooltip title="Confirm Payment">
                    <Button
                      type="text"
                      shape="circle"
                      size="small"
                      icon={<CheckCircleOutlined />}
                      style={actionBtnStyle('#52C41A')}
                      onClick={async () => {
                        try {
                          const check = await api.get(
                            `/agent-payments/check/${record.payment_waiting_id}`
                          );

                          setSelectedPaymentRecord({
                            ...record,
                            payment_id: check.data.payment_id,
                          });

                          setConfirmModalOpen(true);
                        } catch {
                          message.error('Payment record not found');
                        }
                      }}
                    />
                  </Tooltip>
                )}

                {/* Open Final Payment Voucher Print Preview */}
                {canDownloadPaymentVoucher && (
                  <Tooltip title="Payment Voucher Print Preview">
                    <Button
                      type="text"
                      shape="circle"
                      size="small"
                      icon={<FileDoneOutlined />}
                      style={actionBtnStyle('#13C2C2')}
                      onClick={async () => {
                        try {
                          await openPdfPrintPreview(async () => {
                            const check = await api.get(`/agent-payments/check/${record.payment_waiting_id}`);
                            const paymentId = check.data.payment_id;
                            if (!paymentId) throw new Error('Payment not found');
                            const res = await api.get(`/agent-payments/${paymentId}/pdf`, { responseType: 'blob' });
                            return res.data;
                          });
                          message.success('Payment voucher print preview opened');
                        } catch (err: any) {
                          message.error(err?.message || 'Failed to open payment voucher preview');
                        }
                      }}
                    />
                  </Tooltip>
                )}
              </>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>

      {/* Toolbar */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3 flex-shrink-0">
        <Input
          placeholder="Invoice no, Agent name, order…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ maxWidth: 340 }}
        />
        <Button icon={<ReloadOutlined />} onClick={fetchInvoices} loading={loading}>
          Refresh
        </Button>
        <Button
          icon={<DownloadOutlined />}
          onClick={exportCSV}
          disabled={filtered.length === 0}
          style={{ marginLeft: 'auto', color: '#059669', borderColor: '#a7f3d0', background: '#ecfdf5' }}
        >
          Export CSV
        </Button>
      </div>

      {/* Totals Strip */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm flex-shrink-0">
        <Space size="large">
          <span>
            <Text type="secondary">Total Invoice Amount: </Text>
            <Text strong>{formatAmount(totals.total_amount)}</Text>
          </span>
          <span>
            <Text type="secondary">Total Outstanding: </Text>
            <Text strong>{formatAmount(totals.amount_need_to_pay)}</Text>
          </span>
        </Space>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {filtered.length} of {invoices.length}
        </Text>
      </div>

      {/* Action Icon Legend — explains what each icon in the Actions column does */}
      <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-5 gap-y-1 flex-shrink-0">
        {[
          { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
          { icon: <PlusOutlined />, label: 'Create Payment', color: '#1677FF' },
          { icon: <BankOutlined />, label: 'Generate Bank Slip', color: '#FA8C16' },
          { icon: <FilePdfOutlined />, label: 'Bank Slip Print Preview', color: '#722ED1' },
          { icon: <CheckCircleOutlined />, label: 'Confirm Payment', color: '#52C41A' },
          { icon: <FileDoneOutlined />, label: 'Voucher Print Preview', color: '#13C2C2' },
        ].map((item) => (
          <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
            <span style={{ color: item.color, fontSize: 13, display: 'inline-flex' }}>{item.icon}</span>
            <Text type="secondary" style={{ fontSize: 11 }}>{item.label}</Text>
          </span>
        ))}
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Table<AgentInvoice>
            columns={columns}
            dataSource={filtered}
            rowKey="payment_waiting_id"
            loading={loading}
            size="small"
            tableLayout="fixed"
            scroll={{ y: 'calc(100vh - 240px)' }}
            pagination={{
              pageSize: 50,
              showSizeChanger: true,
              pageSizeOptions: ['20', '50', '100'],
              showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
              size: 'small',
              style: { margin: '4px 12px' },
            }}
            rowClassName={() => 'hover:bg-slate-50 transition'}
            bordered={false}
            style={{ width: '100%' }}
            className="agent-invoices-table"
          />
        </div>
      </div>

      {/* Styles */}
      <style>{`
        .agent-invoices-table .ant-table-thead > tr > th {
          background: #f1f5f9;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding: 8px 8px;
        }
        .agent-invoices-table .ant-table-tbody > tr > td {
          padding: 6px 8px;
          border-bottom: 1px solid #f1f5f9;
        }
        .agent-invoices-table .ant-table-tbody > tr:hover > td {
          background: rgba(248, 250, 252, 0.7) !important;
        }
      `}</style>

      {/* Modals */}
      {selectedId !== null && (
        <AgentInvoiceDetailsModal
          paymentWaitingId={selectedId}
          invoiceNo={selectedNo}
          onClose={closeDetailsModal}
        />
      )}

      <AgentInvoicePaymentModal
        open={paymentModalOpen}
        onClose={closePaymentModal}
        paymentData={selectedPaymentData}
        onSuccess={() => {
          fetchInvoices();
          if (selectedPaymentData?.payment_waiting_id) {
            setPaidIds((prev) => new Set(prev).add(selectedPaymentData.payment_waiting_id));
          }
        }}
      />
      <AgentPaymentConfirmationModal
        open={confirmModalOpen}
        paymentId={selectedPaymentRecord?.payment_id}
        invoiceNo={selectedPaymentRecord?.invoice_number}
        onClose={() => {
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
        onSuccess={() => {
          fetchInvoices();
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
      />
    </div>
  );
};

export default AgentInvoices;