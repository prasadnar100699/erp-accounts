import React, { useMemo, useState } from 'react';
import {
  Table,
  Card,
  Input,
  Button,
  Space,
  Row,
  Col,
  Tag,
  message,
  Typography,
  Popconfirm,
  Tabs,
  Select,
  Tooltip,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  DollarOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/context/CompanyContext';
import {
  confirmCashPayment,
  getPurchaseCashExpenses,
  type PurchaseCashExpense,
} from './api/purchaseCashExpenseApi';
import {
  confirmDmcCashPayment,
  getCashDmcs,
  type CashDmc,
} from './api/dmcApi';
import PaymentReceiptPrint from './components/PaymentReceiptPrint';
import type { SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;

type PaidFilter = 'ALL' | 'UNPAID' | 'PAID';

function formatDate(val: string | null | undefined) {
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

function formatAmount(val: string | number | null | undefined) {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

function currentUserName(): string {
  try {
    const u = JSON.parse(localStorage.getItem('user') || '{}');
    return u.name || u.full_name || u.username || '';
  } catch {
    return '';
  }
}

const today = () => new Date().toISOString().slice(0, 10);

/** Map a purchase cash expense row into the SIExpense shape expected by PaymentReceiptPrint. */
function toReceiptFromPe(r: PurchaseCashExpense): SIExpense {
  return {
    id: r.expenseId,
    expenseNo: r.invoiceNumber || `PE-${r.expenseId}`,
    salesInvoice: r.invoiceNumber || '',
    client: r.payeeName || '',
    contactPerson: '',
    expenseAmount: Number(r.localAmount ?? r.amount ?? 0),
    expenseType: 'PURCHASE_EXPENSE',
    status: 'Paid',
    createdDate: r.invoiceDate || r.paymentDate || '',
    paymentDate: r.paymentDate ?? null,
    remarks: r.narration ?? null,
    cashierName: currentUserName() || null,
    receiptNo: r.cashTransactionId ? `CT-${r.cashTransactionId}` : null,
  };
}

/** Map a cash DMC row into the SIExpense shape expected by PaymentReceiptPrint. */
function toReceiptFromDmc(r: CashDmc): SIExpense {
  return {
    id: r.dmcId,
    expenseNo: r.dmcNumber || `DMC-${r.dmcId}`,
    salesInvoice: r.voucherNumber || '',
    client: r.paymentPurpose || 'DMC',
    contactPerson: '',
    expenseAmount: Number(r.totalAmount ?? 0),
    expenseType: 'DMC',
    status: 'Paid',
    createdDate: r.dmcDate || r.cashPaidDate || '',
    paymentDate: r.cashPaidDate ?? null,
    remarks: r.paymentPurpose ?? null,
    cashierName: r.cashPaidByName || currentUserName() || null,
    receiptNo: r.cashTransactionId ? `CT-${r.cashTransactionId}` : null,
  };
}

const PurchaseCashExpenses: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;
  const [activeTab, setActiveTab] = useState<'purchase' | 'dmc'>('purchase');
  const [search, setSearch] = useState('');
  const [paidFilter, setPaidFilter] = useState<PaidFilter>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [receiptExpense, setReceiptExpense] = useState<SIExpense | null>(null);
  const queryClient = useQueryClient();

  // ── Mutations ─────────────────────────────────────────────────
  const peCashPaid = useMutation({
    mutationFn: confirmCashPayment,
    onSuccess: () => {
      message.success('Cash payment recorded');
      queryClient.invalidateQueries({
        queryKey: ['cashier', 'purchase-cash-expenses'],
      });
    },
    onError: (err: any) =>
      message.error(
        err?.response?.data?.message || 'Failed to record cash payment',
      ),
  });

  const dmcCashPaid = useMutation({
    mutationFn: confirmDmcCashPayment,
    onSuccess: () => {
      message.success('DMC cash payment recorded');
      queryClient.invalidateQueries({ queryKey: ['cashier', 'dmc-cash'] });
    },
    onError: (err: any) =>
      message.error(
        err?.response?.data?.message || 'Failed to record DMC cash payment',
      ),
  });

  // ── Queries ───────────────────────────────────────────────────
  const {
    data: peRows = [],
    isLoading: peLoading,
    isFetching: peFetching,
    refetch: refetchPe,
  } = useQuery({
    queryKey: ['cashier', 'purchase-cash-expenses', companyKey],
    queryFn: () => getPurchaseCashExpenses(companyKey as number),
    enabled: companyKey != null && activeTab === 'purchase',
    staleTime: 20_000,
  });

  const {
    data: dmcRows = [],
    isLoading: dmcLoading,
    isFetching: dmcFetching,
    refetch: refetchDmc,
  } = useQuery({
    queryKey: ['cashier', 'dmc-cash', companyKey],
    queryFn: () => getCashDmcs(companyKey),
    enabled: companyKey != null && activeTab === 'dmc',
    staleTime: 20_000,
  });

  // ── Filtering ─────────────────────────────────────────────────
  const peIsPaid = (r: PurchaseCashExpense) => r.status !== 'NOT_PAID';
  const dmcIsPaid = (r: CashDmc) => !!r.cashPaid;

  const peFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return peRows.filter((e) => {
      if (paidFilter === 'PAID' && !peIsPaid(e)) return false;
      if (paidFilter === 'UNPAID' && peIsPaid(e)) return false;
      if (!q) return true;
      return (
        e.invoiceNumber?.toLowerCase().includes(q) ||
        e.payeeName?.toLowerCase().includes(q) ||
        e.narration?.toLowerCase().includes(q)
      );
    });
  }, [peRows, search, paidFilter]);

  const dmcFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dmcRows.filter((d) => {
      if (paidFilter === 'PAID' && !dmcIsPaid(d)) return false;
      if (paidFilter === 'UNPAID' && dmcIsPaid(d)) return false;
      if (!q) return true;
      return (
        d.dmcNumber?.toLowerCase().includes(q) ||
        d.chequeNumber?.toLowerCase().includes(q) ||
        d.paymentPurpose?.toLowerCase().includes(q) ||
        d.voucherNumber?.toLowerCase().includes(q) ||
        String(d.dmcId).includes(q)
      );
    });
  }, [dmcRows, search, paidFilter]);

  const list = activeTab === 'purchase' ? peFiltered : dmcFiltered;
  const totalAmount =
    activeTab === 'purchase'
      ? peFiltered.reduce((s, e) => s + Number(e.localAmount ?? e.amount ?? 0), 0)
      : dmcFiltered.reduce((s, d) => s + Number(d.totalAmount ?? 0), 0);
  const paidCount =
    activeTab === 'purchase'
      ? peFiltered.filter(peIsPaid).length
      : dmcFiltered.filter(dmcIsPaid).length;
  const unpaidCount = list.length - paidCount;

  // ── Voucher printers (same PaymentReceiptPrint as SI Expenses) ─
  const printPeVoucher = (r: PurchaseCashExpense) => {
    if (!r.cashTransactionId) {
      message.error('Cash payment record not found');
      return;
    }
    setReceiptExpense(toReceiptFromPe(r));
  };

  const printDmcVoucher = (r: CashDmc) => {
    if (!r.cashTransactionId) {
      message.error('Cash payment record not found');
      return;
    }
    setReceiptExpense(toReceiptFromDmc(r));
  };

  // ── Columns: Purchase ─────────────────────────────────────────
  const peColumns: ColumnsType<PurchaseCashExpense> = [
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      render: (_, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {r.invoiceNumber || `PE-${r.expenseId}`}
        </Text>
      ),
    },
    {
      title: 'Invoice Date',
      dataIndex: 'invoiceDate',
      width: 115,
      render: (v) => formatDate(v),
    },
    {
      title: 'Pay To',
      dataIndex: 'payeeName',
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Amount',
      key: 'amount',
      align: 'right',
      width: 150,
      render: (_, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {r.localAmount != null
            ? `${r.localCurrency || ''} ${formatAmount(r.localAmount)}`
            : `${r.currencyCode || ''} ${formatAmount(r.amount)}`}
        </Text>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 150,
      render: (_, r) =>
        r.status === 'NOT_PAID' ? (
          <Tag color="orange">Not Paid</Tag>
        ) : (
          <Space direction="vertical" size={0}>
            <Tag color="green" style={{ margin: 0 }}>
              Cash Paid
            </Tag>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {formatDate(r.paymentDate)}
            </Text>
          </Space>
        ),
    },
    {
      title: 'Accounting',
      key: 'acc',
      width: 130,
      render: (_, r) =>
        r.status === 'PAID' ? (
          <Tag color="success">Allocated</Tag>
        ) : r.expenseBooked ? (
          <Tag color="purple">Expense Booked</Tag>
        ) : (
          <Tag>Not Booked</Tag>
        ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 190,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        const key = `pe-${r.expenseId}`;
        return (
          <Space size="small">
            {r.status === 'NOT_PAID' ? (
              <Popconfirm
                title="Confirm cash paid?"
                description="Records the cash payment. Ledger posting is done later by accounts."
                okText="Cash Paid"
                onConfirm={() => {
                  setBusyKey(key);
                  peCashPaid.mutate(
                    { expense_id: r.expenseId, payment_date: today() },
                    { onSettled: () => setBusyKey(null) },
                  );
                }}
              >
                <Button
                  size="small"
                  type="primary"
                  icon={<DollarOutlined />}
                  loading={busyKey === key}
                >
                  Cash Paid
                </Button>
              </Popconfirm>
            ) : (
              <>
                <Tag icon={<CheckCircleOutlined />} color="success" style={{ margin: 0 }}>
                  Paid
                </Tag>
                <Tooltip title="Payment Receipt (PDF)">
                  <Button
                    size="small"
                    icon={<FilePdfOutlined />}
                    onClick={() => printPeVoucher(r)}
                  >
                    Voucher
                  </Button>
                </Tooltip>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  // ── Columns: DMC ──────────────────────────────────────────────
  const dmcColumns: ColumnsType<CashDmc> = [
    {
      title: 'DMC No',
      key: 'dmcNumber',
      render: (_, r) => (
        <div>
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {r.dmcNumber || `DMC-${r.dmcId}`}
          </Text>
          {r.chequeNumber && (
            <div style={{ fontSize: 11, color: '#888' }}>
              Cheque: {r.chequeNumber}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'dmcDate',
      width: 110,
      render: (v) => formatDate(v),
    },
    {
      title: 'Purpose',
      dataIndex: 'paymentPurpose',
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Amount',
      dataIndex: 'totalAmount',
      align: 'right',
      width: 140,
      render: (v) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {formatAmount(v)}
        </Text>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 150,
      render: (_, r) =>
        r.cashPaid ? (
          <Space direction="vertical" size={0}>
            <Tag color="green" style={{ margin: 0 }}>
              Cash Paid
            </Tag>
            <Text type="secondary" style={{ fontSize: 11 }}>
              {formatDate(r.cashPaidDate)}
            </Text>
          </Space>
        ) : (
          <Tag color="orange">Not Paid</Tag>
        ),
    },
    {
      title: 'Accounting',
      width: 150,
      render: (_, r) => {
        const s = r.accountingStatus || 'NOT_BOOKED';
        const color =
          s === 'REIMBURSED' || s === 'PAYMENT_ALLOCATED'
            ? 'success'
            : s === 'EXPENSE_BOOKED'
              ? 'processing'
              : 'default';
        return <Tag color={color}>{s.replace(/_/g, ' ')}</Tag>;
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 190,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        const key = `dmc-${r.dmcId}`;
        return (
          <Space size="small">
            {!r.cashPaid ? (
              <Popconfirm
                title="Confirm cash paid?"
                description="Records the DMC cash payment. Ledger posting is done later by accounts."
                okText="Cash Paid"
                onConfirm={() => {
                  setBusyKey(key);
                  dmcCashPaid.mutate(
                    { dmc_id: r.dmcId, payment_date: today() },
                    { onSettled: () => setBusyKey(null) },
                  );
                }}
              >
                <Button
                  size="small"
                  type="primary"
                  icon={<DollarOutlined />}
                  loading={busyKey === key}
                >
                  Cash Paid
                </Button>
              </Popconfirm>
            ) : (
              <>
                <Tag icon={<CheckCircleOutlined />} color="success" style={{ margin: 0 }}>
                  Paid
                </Tag>
                <Tooltip title="Payment Receipt (PDF)">
                  <Button
                    size="small"
                    icon={<FilePdfOutlined />}
                    onClick={() => printDmcVoucher(r)}
                  >
                    Voucher
                  </Button>
                </Tooltip>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  const isFetching = activeTab === 'purchase' ? peFetching : dmcFetching;
  const onRefresh = () =>
    activeTab === 'purchase' ? refetchPe() : refetchDmc();

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col span={6}>
      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <Space size={8} align="center">
          <DollarOutlined style={{ color, fontSize: 16 }} />
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {label}
            </Text>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
          </div>
        </Space>
      </Card>
    </Col>
  );

  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      <Title level={5} style={{ margin: '0 0 4px' }}>
        Purchase Cash Expense
      </Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
        All cash importation expenses and cash DMCs. Mark them Cash Paid and
        print the Payment Receipt.
      </Text>

      <Row gutter={8} style={{ marginBottom: 8 }}>
        {kpi('Total Cash Amount', formatAmount(totalAmount), '#1677ff')}
        {kpi('Entries', list.length, '#722ed1')}
        {kpi('Not Paid', unpaidCount, '#fa8c16')}
        {kpi('Cash Paid', paidCount, '#52c41a')}
      </Row>

      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={8}>
          <Input
            placeholder={
              activeTab === 'purchase'
                ? 'Invoice, payee, narration…'
                : 'DMC no, cheque, purpose…'
            }
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 280 }}
          />
          <Select
            value={paidFilter}
            onChange={setPaidFilter}
            style={{ width: 150 }}
            options={[
              { value: 'ALL', label: 'All' },
              { value: 'UNPAID', label: 'Not Paid' },
              { value: 'PAID', label: 'Cash Paid' },
            ]}
          />
          <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          activeKey={activeTab}
          onChange={(k) => {
            setActiveTab(k as 'purchase' | 'dmc');
            setSearch('');
            setPaidFilter('ALL');
          }}
          style={{ padding: '0 12px' }}
          items={[
            {
              key: 'purchase',
              label: 'Importation Expenses',
              children: (
                <Table
                  columns={peColumns}
                  dataSource={peFiltered}
                  rowKey="expenseId"
                  loading={peLoading}
                  size="small"
                  scroll={{ x: 1000 }}
                  pagination={{ pageSize: 20, showSizeChanger: true }}
                  locale={{ emptyText: 'No cash importation expenses found' }}
                />
              ),
            },
            {
              key: 'dmc',
              label: 'DMC',
              children: (
                <Table
                  columns={dmcColumns}
                  dataSource={dmcFiltered}
                  rowKey="dmcId"
                  loading={dmcLoading}
                  size="small"
                  scroll={{ x: 1000 }}
                  pagination={{ pageSize: 20, showSizeChanger: true }}
                  locale={{ emptyText: 'No cash DMC entries found' }}
                />
              ),
            },
          ]}
        />
      </Card>

      {/* Same printable receipt used by SI Expenses */}
      <PaymentReceiptPrint
        open={!!receiptExpense}
        expense={receiptExpense}
        onClose={() => setReceiptExpense(null)}
      />
    </div>
  );
};

export default PurchaseCashExpenses;