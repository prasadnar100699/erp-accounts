import { useState, useMemo, useEffect, useCallback } from 'react';
import { Table, Typography, Space, Tooltip, Button, message, Modal, Tag, Tabs } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  BankOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';
import { useCompany } from '@/context/CompanyContext';
import { getPurchaseExpenses } from './api/purchaseExpenseApi';
import type { PurchaseExpense } from './types/purchaseExpense.types';
import { usePurchaseExpenseFilters } from './hooks/usePurchaseExpenseFilters';
import { PurchaseExpenseToolbar } from './components/PurchaseExpenseToolbar';
import { PurchaseExpenseFilters } from './components/PurchaseExpenseFilters';
import { PurchaseExpenseStatusBadge } from './components/PurchaseExpenseStatusBadge';
import { PurchaseExpenseEmptyState } from './components/PurchaseExpenseEmptyState';
import PurchaseExpensePaymentModal from './components/PurchaseExpensePaymentModal';
import PurchaseExpensePaymentConfirmationModal from './components/PurchaseExpensePaymentConfirmationModal';
import PurchaseExpenseCashAllocationModal, {
  type PendingAllocation,
} from './components/PurchaseExpenseCashAllocationModal';
import api from '@/lib/api';

const { Text } = Typography;

const actionBtnStyle = (color: string): React.CSSProperties => ({ color });

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return val;
  }
}

function formatAmount(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function PurchaseExpenses() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const { filters, setFilters, resetFilters, hasActiveFilters } = usePurchaseExpenseFilters();

  const [expenses, setExpenses] = useState<PurchaseExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [slipGeneratingId, setSlipGeneratingId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'bank' | 'cash'>('bank');
  const [cashPending, setCashPending] = useState<PendingAllocation[]>([]);
  const [cashPendingLoading, setCashPendingLoading] = useState(false);
  const [allocationRow, setAllocationRow] = useState<PendingAllocation | null>(null);

  // Payment modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedPaymentData, setSelectedPaymentData] = useState<any>(null);

  // Payment confirmation modal (international only — mirrors AgentInvoices.tsx)
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [selectedPaymentRecord, setSelectedPaymentRecord] = useState<any>(null);

  const fetchExpenses = useCallback(async () => {
    if (companyKey === null) {
      setExpenses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const data = await getPurchaseExpenses(companyKey, {
        ...filters,
        search,
      });
      setExpenses(data?.items ?? []);
    } catch (err) {
      console.error(err);
      message.error('Failed to load purchase expenses');
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  }, [companyKey, filters, search]);

  const fetchCashPending = useCallback(async () => {
    if (companyKey === null) {
      setCashPending([]);
      return;
    }
    setCashPendingLoading(true);
    try {
      const response = await api.get('/purchase-expense-payments/cash/pending-allocation', {
        params: { company_key: companyKey },
      });
      const data = Array.isArray(response.data) ? response.data : response.data?.data ?? [];
      setCashPending(data);
    } catch {
      message.error('Failed to load cash allocations');
      setCashPending([]);
    } finally {
      setCashPendingLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  useEffect(() => {
    if (activeTab === 'cash') fetchCashPending();
  }, [activeTab, fetchCashPending]);

  const handleRefresh = () => {
    if (activeTab === 'cash') {
      fetchCashPending();
      return;
    }
    fetchExpenses();
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return expenses;
    const q = search.toLowerCase();
    return expenses.filter(
      (e) =>
        e.invoiceNumber?.toLowerCase().includes(q) ||
        e.invoiceOrVoucherNumber?.toLowerCase().includes(q) ||
        e.containerNo?.toLowerCase().includes(q) ||
        e.supportingAccountName?.toLowerCase().includes(q) ||
        e.remarks?.toLowerCase().includes(q) ||
        e.paymentMethod?.toLowerCase().includes(q),
    );
  }, [expenses, search]);

  const totals = useMemo(
    () => ({
      totalAmount: filtered.reduce((s, e) => s + Number(e.amount ?? 0), 0),
      outstanding: filtered.reduce(
        (s, e) => s + Number(e.outstandingAmount ?? e.amount ?? 0),
        0,
      ),
    }),
    [filtered],
  );

  // A payment record exists (of any post-creation status). Once true, "Create
  // Payment" must stay disabled forever for this expense — domestic payments
  // never progress past PAYMENT_CREATED, and international ones pass through
  // BANK_SLIP_GENERATED before PAID, so checking only for 'PAID' would leave
  // the button live at every earlier stage. Mirrors AgentInvoices.tsx.
  const hasPaymentMade = (rec: PurchaseExpense) =>
    ['PAID', 'PAYMENT_CREATED', 'BANK_SLIP_GENERATED'].includes(
      rec.paymentStatus || rec.status || '',
    ) || !!rec.paymentId;

  const openPaymentModal = (record: PurchaseExpense) => {
    setSelectedPaymentData({
      ...record,
      fxRate: record.fxRate,
      fxRateMissing: record.fxRateMissing,
      localCurrency: record.localCurrency,
      currencyCode: record.currencyCode,
      outstandingAmountLocal: record.outstandingAmountLocal,
    });
    setPaymentModalOpen(true);
  };

  const handleGenerateBankSlip = (record: PurchaseExpense) => {
    Modal.confirm({
      title: 'Generate Bank Slip?',
      content: `Generate bank slip for ${record.invoiceNumber || record.expenseId}?`,
      okText: 'Generate',
      onOk: async () => {
        try {
          setSlipGeneratingId(record.expenseId);
          const check = await api.get(`/purchase-expense-payments/check/${record.expenseId}`);
          const paymentId =
            check.data?.payment_id != null ? Number(check.data.payment_id) : null;
          if (!paymentId) {
            message.error('No payment record found. Create payment first.');
            return;
          }
          await api.post(`/purchase-expense-payments/${paymentId}/generate-bank-slip`);
          message.success('Bank slip generated');
          fetchExpenses();
        } catch (err: any) {
          message.error(err?.response?.data?.message || 'Failed to generate bank slip');
        } finally {
          setSlipGeneratingId(null);
        }
      },
    });
  };

  const exportCSV = () => {
    const headers = [
      'Invoice No',
      'Date',
      'Supporting Account',
      'Amount',
      'Currency',
      'FX Rate',
      'Local Value',
      'Payment Method',
      'Transport',
      'Status',
      'Remarks',
    ];
    const rows = filtered.map((e) => {
      const isForeign =
        !!e.currencyCode && !!e.localCurrency && e.currencyCode !== e.localCurrency;
      const fxDisplay =
        !isForeign
          ? ''
          : e.fxRateMissing || e.fxRate == null
            ? 'MISSING'
            : `1 ${e.currencyCode} = ${Number(e.fxRate).toFixed(4)} ${e.localCurrency}`;
      const localDisplay =
        isForeign && e.amountLocal != null
          ? `${e.localCurrency} ${Number(e.amountLocal).toFixed(2)}`
          : '';

      return [
        e.invoiceNumber || e.invoiceOrVoucherNumber || '',
        formatDate(e.date),
        e.supportingAccountName || '',
        Number(e.amount ?? 0).toFixed(2),
        e.currencyCode || '',
        fxDisplay,
        localDisplay,
        e.paymentMethod || '',
        e.transportMode || '',
        e.status || e.paymentStatus || '',
        e.remarks || '',
      ];
    });
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `purchase-expenses-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      ellipsis: true,
      sorter: (a, b) => (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
            {r.invoiceNumber || r.invoiceOrVoucherNumber || '—'}
          </Text>
          {r.containerNo && (
            <div className="text-[11px] text-slate-500">Container: {r.containerNo}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      sorter: (a, b) => new Date(a.date ?? 0).getTime() - new Date(b.date ?? 0).getTime(),
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {formatDate(val)}
        </span>
      ),
    },
    {
      title: 'Supporting Account',
      dataIndex: 'supportingAccountName',
      key: 'supportingAccountName',
      ellipsis: true,
      render: (val) => (
        <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>
          {val || '—'}
        </span>
      ),
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      width: 130,
      sorter: (a, b) => Number(a.amount ?? 0) - Number(b.amount ?? 0),
      render: (val, r) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {r.currencyCode ? `${r.currencyCode} ` : ''}
          {formatAmount(val)}
        </span>
      ),
    },
    // remove the separate Currency column entirely
    {
      title: 'Exchange Rate',
      key: 'fxRate',
      width: 170,
      align: 'left',
      render: (_, r) => {
        const isForeign =
          !!r.currencyCode &&
          !!r.localCurrency &&
          r.currencyCode !== r.localCurrency;

        if (!isForeign) {
          return <span className="text-slate-400" style={{ fontSize: 12 }}>—</span>;
        }
        if (r.fxRateMissing || r.fxRate == null) {
          return (
            <Tag color="error" style={{ fontSize: 11, margin: 0 }}>
              MISSING
            </Tag>
          );
        }
        return (
          <span className="font-mono text-slate-700" style={{ fontSize: 11 }}>
            1 {r.currencyCode} ={' '}
            {Number(r.fxRate).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 6,
            })}{' '}
            {r.localCurrency}
          </span>
        );
      },
    },
    {
      title: 'Local Value',
      key: 'amountLocal',
      width: 130,
      align: 'right',
      render: (_, r) => {
        const isForeign =
          !!r.currencyCode &&
          !!r.localCurrency &&
          r.currencyCode !== r.localCurrency;

        if (!isForeign || (r.amountLocal == null && r.outstandingAmountLocal == null)) {
          return <span className="text-slate-400" style={{ fontSize: 12 }}>—</span>;
        }
        return (
          <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
            {r.localCurrency} {formatAmount(r.amountLocal ?? r.outstandingAmountLocal)}
          </span>
        );
      },
    },
    {
      title: 'Method',
      dataIndex: 'paymentMethod',
      key: 'paymentMethod',
      width: 100,
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {val || '—'}
        </span>
      ),
    },
    {
      title: 'Transport',
      dataIndex: 'transportMode',
      key: 'transportMode',
      width: 100,
      render: (val, r) => (
        <span
          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
            r.isLocal === false || (val ?? '').toLowerCase().match(/sea|air|international/)
              ? 'bg-blue-100 text-blue-800'
              : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {val || (r.isLocal === false ? 'International' : 'Local')}
        </span>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 140,
      align: 'center',
      render: (_, r) => (
        <PurchaseExpenseStatusBadge status={r.paymentStatus || r.status} />
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 220,
      align: 'center',
      render: (_, record) => {
        const isInternational = record.isLocal === false;
        const paymentAlreadyMade = hasPaymentMade(record);
        const hasOutstanding = Number(record.outstandingAmount ?? record.amount ?? 0) > 0;

        const status = record.paymentStatus || record.status;

        // International payments need an explicit "generate bank slip" step
        // between payment creation and confirmation — mirrors AgentInvoices.tsx.
        const canGenerateBankSlip = isInternational && status === 'PAYMENT_CREATED';
        const canDownloadBankSlip =
          isInternational && ['BANK_SLIP_GENERATED', 'PAID'].includes(status || '');
        const canConfirmPayment = isInternational && status === 'BANK_SLIP_GENERATED';

        // Domestic payments have no confirmation/PAID stage, so their voucher
        // PDF must be downloadable as soon as a payment record exists.
        const canDownloadVoucher =
          status === 'PAID' || (!isInternational && paymentAlreadyMade);

        return (
          <Space size={4}>
            <Tooltip title="View Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={() => message.info('Details drawer coming next')}
              />
            </Tooltip>

            {!paymentAlreadyMade && (
              <Tooltip title={!hasOutstanding ? 'No outstanding amount' : 'Create Payment'}>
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

            {isInternational && canGenerateBankSlip && (
              <Tooltip title="Generate Bank Slip">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<BankOutlined />}
                  loading={slipGeneratingId === record.expenseId}
                  style={actionBtnStyle('#FA8C16')}
                  onClick={() => handleGenerateBankSlip(record)}
                />
              </Tooltip>
            )}

            {isInternational && canDownloadBankSlip && (
              <Tooltip title="Download Bank Slip">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FilePdfOutlined />}
                  style={actionBtnStyle('#722ED1')}
                  onClick={async () => {
                    try {
                      const check = await api.get(
                        `/purchase-expense-payments/check/${record.expenseId}`,
                      );
                      const paymentId =
                        check.data?.payment_id != null ? Number(check.data.payment_id) : null;
                      if (!paymentId) return message.error('Payment not found');
                      const res = await api.get(
                        `/purchase-expense-payments/${paymentId}/bank-slip`,
                        { responseType: 'blob' },
                      );
                      const url = window.URL.createObjectURL(new Blob([res.data]));
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = `PE_Bank_Slip_${record.invoiceNumber}.pdf`;
                      link.click();
                      window.URL.revokeObjectURL(url);
                      message.success('Bank Slip downloaded');
                    } catch (err: any) {
                      message.error(err?.response?.data?.message || 'Download failed');
                    }
                  }}
                />
              </Tooltip>
            )}

            {isInternational && canConfirmPayment && (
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
                        `/purchase-expense-payments/check/${record.expenseId}`,
                      );
                      const paymentId =
                        check.data?.payment_id != null ? Number(check.data.payment_id) : null;
                      if (!paymentId) return message.error('Payment record not found');

                      setSelectedPaymentRecord({
                        ...record,
                        payment_id: paymentId,
                      });
                      setConfirmModalOpen(true);
                    } catch {
                      message.error('Payment record not found');
                    }
                  }}
                />
              </Tooltip>
            )}

            {canDownloadVoucher && (
              <Tooltip title="Download Voucher">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileDoneOutlined />}
                  style={actionBtnStyle('#13C2C2')}
                  onClick={async () => {
                    try {
                      const check = await api.get(
                        `/purchase-expense-payments/check/${record.expenseId}`,
                      );
                      const paymentId =
                        check.data?.payment_id != null ? Number(check.data.payment_id) : null;
                      if (!paymentId) return message.error('Payment not found');
                      const res = await api.get(
                        `/purchase-expense-payments/${paymentId}/pdf`,
                        { responseType: 'blob' },
                      );
                      const url = window.URL.createObjectURL(new Blob([res.data]));
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = `PE_Payment_${record.invoiceNumber}.pdf`;
                      link.click();
                      window.URL.revokeObjectURL(url);
                      message.success('Voucher downloaded');
                    } catch {
                      message.error('Failed to download voucher');
                    }
                  }}
                />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  const cashAllocationColumns: ColumnsType<PendingAllocation> = [
    {
      title: 'Invoice',
      key: 'invoice',
      width: 140,
      render: (_, record) => (
        <Text className="font-mono text-blue-600" style={{ fontSize: 12 }}>
          {record.invoiceNumber || `PE-${record.expenseId}`}
        </Text>
      ),
    },
    {
      title: 'Paid on',
      dataIndex: 'paymentDate',
      width: 120,
      render: (value) => <span style={{ fontSize: 12 }}>{formatDate(value)}</span>,
    },
    {
      title: 'Payee',
      dataIndex: 'payeeName',
      ellipsis: true,
      render: (value) => <span style={{ fontSize: 13, fontWeight: 500 }}>{value || '—'}</span>,
    },
    {
      title: 'Foreign',
      align: 'right',
      width: 130,
      render: (_, record) => (
        <span className="font-mono" style={{ fontSize: 12 }}>
          {record.currencyCode ? `${record.currencyCode} ` : ''}
          {formatAmount(record.amount)}
        </span>
      ),
    },
    {
      title: 'Local value',
      align: 'right',
      width: 140,
      render: (_, record) => (
        <span className="font-mono" style={{ fontSize: 12, fontWeight: 600 }}>
          {record.localCurrency || ''} {formatAmount(record.localAmount)}
        </span>
      ),
    },
    {
      title: '',
      width: 130,
      fixed: 'right',
      align: 'center',
      render: (_, record) => (
        <Button type="primary" size="small" onClick={() => setAllocationRow(record)}>
          Add Entries
        </Button>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <PurchaseExpenseToolbar
        total={filtered.length}
        onRefresh={handleRefresh}
        onCreate={() => message.info('Create form will be wired in next task')}
        onExport={exportCSV}
        search={search}
        onSearchChange={setSearch}
        loading={loading}
      />

      <PurchaseExpenseFilters
        filters={filters}
        setFilters={setFilters}
        onReset={resetFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {/* Totals strip */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm flex-shrink-0">
        <Space size="large">
          <span>
            <Text type="secondary">Total Amount: </Text>
            <Text strong>{formatAmount(totals.totalAmount)}</Text>
          </span>
          <span>
            <Text type="secondary">Outstanding: </Text>
            <Text strong>{formatAmount(totals.outstanding)}</Text>
          </span>
        </Space>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {filtered.length} of {expenses.length}
        </Text>
      </div>

      {activeTab === 'bank' && (
        <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-5 gap-y-1 flex-shrink-0">
          {[
            { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
            { icon: <PlusOutlined />, label: 'Create Payment', color: '#1677FF' },
            { icon: <BankOutlined />, label: 'Generate Bank Slip', color: '#FA8C16' },
            { icon: <FilePdfOutlined />, label: 'Download Bank Slip', color: '#722ED1' },
            { icon: <CheckCircleOutlined />, label: 'Confirm Payment', color: '#52C41A' },
            { icon: <FileDoneOutlined />, label: 'Download Voucher', color: '#13C2C2' },
          ].map((item) => (
            <span
              key={item.label}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
            >
              <span style={{ color: item.color, fontSize: 13 }}>{item.icon}</span>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {item.label}
              </Text>
            </span>
          ))}
        </div>
      )}

      {activeTab === 'cash' && (
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-6 text-sm">
          <span>
            <Text type="secondary">Pending allocation: </Text>
            <Text strong>{cashPending.length}</Text>
          </span>
          <span>
            <Text type="secondary">Local total: </Text>
            <Text strong>
              {formatAmount(cashPending.reduce((sum, record) => sum + Number(record.localAmount ?? 0), 0))}
            </Text>
          </span>
        </div>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'bank' | 'cash')}
        items={[
          {
            key: 'bank',
            label: 'Bank / Cheque',
            children: (
              <div style={{ height: 'calc(100vh - 280px)', overflow: 'hidden' }}>
                {filtered.length === 0 && !loading ? (
                  <PurchaseExpenseEmptyState
                    hasFilters={hasActiveFilters || !!search}
                    onReset={() => {
                      resetFilters();
                      setSearch('');
                    }}
                    onCreate={() => message.info('Create form will be wired next')}
                  />
                ) : (
                  <Table<PurchaseExpense>
                    columns={columns}
                    dataSource={filtered}
                    rowKey="expenseId"
                    loading={loading}
                    size="small"
                    tableLayout="fixed"
                    scroll={{ y: 'calc(100vh - 330px)', x: 1280 }}
                    pagination={{ pageSize: 50, showSizeChanger: true, pageSizeOptions: ['20', '50', '100'], showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`, size: 'small', style: { margin: '4px 12px' } }}
                    rowClassName={() => 'hover:bg-slate-50 transition'}
                    className="purchase-expense-table"
                  />
                )}
              </div>
            ),
          },
          {
            key: 'cash',
            label: `Cash Allocation${cashPending.length ? ` (${cashPending.length})` : ''}`,
            children: (
              <Table<PendingAllocation>
                columns={cashAllocationColumns}
                dataSource={cashPending}
                rowKey="paymentId"
                loading={cashPendingLoading}
                size="small"
                tableLayout="fixed"
                scroll={{ y: 'calc(100vh - 330px)', x: 850 }}
                pagination={{ pageSize: 50, showSizeChanger: true }}
                locale={{
                  emptyText: (
                    <div style={{ padding: 40 }}>
                      <Text type="secondary">No cash payments waiting for allocation</Text>
                    </div>
                  ),
                }}
                className="purchase-expense-table"
              />
            ),
          },
        ]}
      />

      <style>{`
        .purchase-expense-table .ant-table-thead > tr > th {
          background: #f1f5f9;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding: 8px 8px;
        }
        .purchase-expense-table .ant-table-tbody > tr > td {
          padding: 6px 8px;
          border-bottom: 1px solid #f1f5f9;
        }
        .purchase-expense-table .ant-table-tbody > tr:hover > td {
          background: rgba(248, 250, 252, 0.7) !important;
        }
      `}</style>

      {/* Payment Modal */}
      <PurchaseExpensePaymentModal
        open={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setSelectedPaymentData(null);
        }}
        paymentData={selectedPaymentData}
        onSuccess={fetchExpenses}
      />

      {/* Payment Confirmation Modal (international only) */}
      <PurchaseExpensePaymentConfirmationModal
        open={confirmModalOpen}
        paymentId={selectedPaymentRecord?.payment_id ?? null}
        invoiceNo={selectedPaymentRecord?.invoiceNumber}
        onClose={() => {
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
        onSuccess={() => {
          fetchExpenses();
          setConfirmModalOpen(false);
          setSelectedPaymentRecord(null);
        }}
      />

      <PurchaseExpenseCashAllocationModal
        open={!!allocationRow}
        row={allocationRow}
        fiscalPeriodId={Number(localStorage.getItem('current_fiscal_period_id')) || null}
        onClose={() => setAllocationRow(null)}
        onSuccess={fetchCashPending}
      />
    </div>
  );
}