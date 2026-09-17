import React, { useMemo, useState } from 'react';
import {
  Table, Card, Input, Button, Space, Row, Col, Tag, message, Typography, Popconfirm,
} from 'antd';
import {
  SearchOutlined, ReloadOutlined, DollarOutlined, EyeOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompany } from '@/context/CompanyContext';
import {
  confirmCashPayment,
  getPurchaseCashExpenses,
  type PurchaseCashExpense,
} from './api/purchaseCashExpenseApi';

const { Title, Text } = Typography;

function formatDate(val: string | null | undefined) {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch {
    return val;
  }
}

function formatAmount(val: string | number | null | undefined) {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const PurchaseCashExpenses: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const queryClient = useQueryClient();

  const cashPaidMutation = useMutation({
    mutationFn: confirmCashPayment,
    onSuccess: () => {
      message.success('Cash payment recorded');
      queryClient.invalidateQueries({ queryKey: ['cashier', 'purchase-cash-expenses'] });
    },
    onError: (err: any) => {
      message.error(err?.response?.data?.message || 'Failed to record cash payment');
    },
  });

  const { data: rows = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['cashier', 'purchase-cash-expenses', companyKey],
    queryFn: () => getPurchaseCashExpenses(companyKey),
    enabled: companyKey != null,
    staleTime: 20_000,
  });

  const filtered = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (e: PurchaseCashExpense) =>
        e.invoiceNumber?.toLowerCase().includes(q) ||
        e.invoiceOrVoucherNumber?.toLowerCase().includes(q) ||
        e.supportingAccountName?.toLowerCase().includes(q) ||
        e.containerNo?.toLowerCase().includes(q) ||
        e.remarks?.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const totalCash = filtered.reduce(
    (s: number, e: PurchaseCashExpense) => s + Number(e.amount ?? 0),
    0,
  );

  const columns: ColumnsType<PurchaseCashExpense> = [
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      render: (_, r) => (
        <div>
          <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
            {r.invoiceNumber || r.invoiceOrVoucherNumber || '—'}
          </Text>
          {r.containerNo && (
            <div style={{ fontSize: 11, color: '#888' }}>Container: {r.containerNo}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      width: 110,
      render: (v) => formatDate(v),
    },
    {
      title: 'Pay To',
      dataIndex: 'supportingAccountName',
      ellipsis: true,
      render: (v) => v || '—',
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      align: 'right',
      width: 140,
      render: (v, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {r.currencyCode ? `${r.currencyCode} ` : ''}
          {formatAmount(v)}
        </Text>
      ),
    },
    {
      title: 'Method',
      dataIndex: 'paymentMethod',
      width: 90,
      render: () => <Tag color="green">Cash</Tag>,
    },
    {
      title: 'Status',
      width: 120,
      render: (_, r) => (
        <Tag color={r.paymentStatus === 'PAID' || r.status === 'PAID' ? 'success' : 'processing'}>
          {r.paymentStatus || r.status || 'POSTED'}
        </Tag>
      ),
    },
    {
      title: 'Actions',
      width: 160,
      align: 'center',
      render: (_, r) => {
        const alreadyPaid =
          !!r.paymentId || r.paymentStatus === 'PAID' || r.paymentStatus === 'PAYMENT_CREATED';

        return (
          <Space size="small">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => message.info('Details coming next')}
            />
            {!alreadyPaid && (
              <Popconfirm
                title="Confirm cash paid?"
                description="Records cash payment only. Ledger posting is done later by accounts."
                okText="Cash Paid"
                onConfirm={() => {
                  setBusyId(r.expenseId);
                  cashPaidMutation.mutate(
                    {
                      expense_id: r.expenseId,
                      payment_date: new Date().toISOString().slice(0, 10),
                    },
                    { onSettled: () => setBusyId(null) },
                  );
                }}
              >
                <Button
                  size="small"
                  type="primary"
                  icon={<DollarOutlined />}
                  loading={busyId === r.expenseId}
                >
                  Cash Paid
                </Button>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      <Title level={5} style={{ margin: '0 0 4px' }}>
        Purchase Cash Expense
      </Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
        Purchase expenses paid in cash. Non-cash methods stay under Payables → Purchase Expenses.
      </Text>

      <Row gutter={8} style={{ marginBottom: 8 }}>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <DollarOutlined style={{ color: '#1677ff', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>Total Cash Amount</Text>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{formatAmount(totalCash)}</div>
              </div>
            </Space>
          </Card>
        </Col>
        <Col span={8}>
          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
            <Space size={8} align="center">
              <DollarOutlined style={{ color: '#52c41a', fontSize: 16 }} />
              <div>
                <Text type="secondary" style={{ fontSize: 12 }}>Entries</Text>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{filtered.length}</div>
              </div>
            </Space>
          </Card>
        </Col>
      </Row>

      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={8}>
          <Input
            placeholder="Invoice, account, container, remarks…"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 280 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={filtered}
          rowKey="expenseId"
          loading={isLoading}
          size="small"
          scroll={{ x: 900 }}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          locale={{ emptyText: 'No cash purchase expenses found' }}
        />
      </Card>
    </div>
  );
};

export default PurchaseCashExpenses;