import React, { useState } from 'react';
import {
  Alert, Button, Card, Input, message, Modal, Space, Table, Tabs, Tag, Typography,
} from 'antd';
import { CheckCircleOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { formatCurrency } from '@/lib/currencyFormatting';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';
import {
  useMarkStiInvoicePaid,
  useStiInvoicesForPayment,
  type StiCashInvoice,
  type StiCashPaymentStatus,
} from './api/stiCashApi';

const { Text } = Typography;

const StiCash: React.FC = () => {
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[string, string]>(['2000-01-01', dayjs().format('YYYY-MM-DD')]);
  const [status, setStatus] = useState<StiCashPaymentStatus | 'ALL'>('PENDING');
  const query = useStiInvoicesForPayment(search.trim(), range, status);
  const markPaid = useMarkStiInvoicePaid();

  const confirmPaid = (row: StiCashInvoice) => {
    Modal.confirm({
      title: 'Confirm STI invoice payment',
      content: (
        <div>
          <p>Mark <strong>{row.expenseNo}</strong> as Paid?</p>
          <p>Client: {row.clientName || '—'}</p>
          <p>Group item amount: <strong>{formatCurrency(row.groupAmount)}</strong></p>
          <p>Group JV total: <strong>{formatCurrency(row.groupJvTotal)}</strong></p>
          <Text type="secondary">
            This updates only the STI invoice payment status. It does not create a cash transaction or accounting entry.
          </Text>
        </div>
      ),
      okText: 'Mark Paid',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          await markPaid.mutateAsync({
            expenseId: row.id,
            paymentDate: dayjs().format('YYYY-MM-DD'),
          });
          message.success(`${row.expenseNo} marked as Paid.`);
        } catch (error: any) {
          message.error(error?.response?.data?.message ?? 'Could not update STI payment status.');
          throw error;
        }
      },
    });
  };

  const columns: ColumnsType<StiCashInvoice> = [
    {
      title: 'STI No.',
      dataIndex: 'expenseNo',
      width: 145,
      fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace' }}>{v}</Text>,
    },
    { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 150 },
    { title: 'Client', dataIndex: 'clientName', width: 190, ellipsis: true },
    { title: 'Contact Person', dataIndex: 'contactPerson', width: 150, render: (v: string) => v || '—' },
    {
      title: 'Group Amount',
      dataIndex: 'groupAmount',
      width: 140,
      align: 'right',
      render: (v: number) => <Text strong>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Group JV Total',
      dataIndex: 'groupJvTotal',
      width: 140,
      align: 'right',
      render: (v: number) => formatCurrency(v),
    },
    { title: 'No. of JVs', dataIndex: 'jvCount', width: 90, align: 'center' },
    {
      title: 'Payment Status',
      dataIndex: 'paymentStatus',
      width: 120,
      align: 'center',
      render: (v: string) => <Tag color={v === 'PAID' ? 'green' : v === 'CANCELLED' ? 'red' : 'orange'}>{v}</Tag>,
    },
    { title: 'Paid Date', dataIndex: 'paidAt', width: 125, render: (v: string | null) => v ? dayjs(v).format('DD-MMM-YYYY') : '—' },
    { title: 'Paid By', dataIndex: 'paidByName', width: 140, render: (v: string | null) => v || '—' },
    {
      title: 'Action',
      key: 'action',
      width: 115,
      fixed: 'right',
      align: 'center',
      render: (_: unknown, row) => row.paymentStatus === 'PENDING' ? (
        <Button
          size="small"
          type="primary"
          icon={<CheckCircleOutlined />}
          loading={markPaid.isPending}
          onClick={() => confirmPaid(row)}
        >
          Mark Paid
        </Button>
      ) : <Tag color="green">Completed</Tag>,
    },
  ];

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} bodyStyle={{ padding: 10 }}>
        <Space wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search STI, invoice or client"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{ width: 280 }}
          />
          <CashierDateRangeFilter value={range} onChange={setRange} />
          <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <Tabs
          size="small"
          activeKey={status}
          onChange={(key) => setStatus(key as StiCashPaymentStatus | 'ALL')}
          tabBarStyle={{ margin: 0, padding: '0 12px' }}
          items={[
            { key: 'PENDING', label: 'Pending Payment' },
            { key: 'PAID', label: 'Paid' },
            { key: 'ALL', label: 'All JV-linked STIs' },
          ]}
        />
      </Card>

      {query.error && <Alert type="error" showIcon message="Unable to load JV-linked STI invoices." style={{ marginBottom: 8 }} />}
      <Card size="small" style={{ borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <Table<StiCashInvoice>
          rowKey="id"
          size="small"
          loading={query.isLoading}
          dataSource={query.data ?? []}
          columns={columns}
          scroll={{ x: 1450 }}
          pagination={{ pageSize: 20, size: 'small', showSizeChanger: true }}
          locale={{ emptyText: 'No STI invoices in groups with posted JVs found.' }}
        />
      </Card>
    </div>
  );
};

export default StiCash;
