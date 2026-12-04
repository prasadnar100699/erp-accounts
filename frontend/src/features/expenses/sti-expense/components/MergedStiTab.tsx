import React, { useState } from 'react';
import { Alert, Button, Card, ConfigProvider, Input, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { EyeOutlined, FileTextOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMergedStiGroups, type MergedStiGroup } from '../api/expenseApi';
import MergedStiDetailsModal from './MergedStiDetailsModal';
import StiGroupJournalModal from './StiGroupJournalModal';
import StiGroupPaymentModal from './StiGroupPaymentModal';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

/** Payment voucher is allowed only once every group amount is booked in JVs. */
const paymentBlockedReason = (row: MergedStiGroup): string | null => {
  if (row.paymentPosted) return 'Payment voucher already posted';
  if (row.status !== 'ACTIVE') return 'Group is not active';
  if (row.accountingStatus !== 'POSTED' || row.remainingAmount > 0.01)
    return 'Create the JV for the full group amount before creating the payment voucher';
  if (Number(row.totalAmount) <= 0) return 'Group amount must be greater than zero';
  return null;
};

const MergedStiTab: React.FC = () => {
  const [search, setSearch] = useState('');
  const [viewGroupId, setViewGroupId] = useState<number | null>(null);
  const [bookGroupId, setBookGroupId] = useState<number | null>(null);
  const [payGroupId, setPayGroupId] = useState<number | null>(null);
  const query = useMergedStiGroups({ search: search.trim() });

  const columns: ColumnsType<MergedStiGroup> = [
    {
      title: 'Group No.',
      dataIndex: 'groupNo',
      width: 160,
      fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace' }}>{v}</Text>,
    },
    { title: 'Created Date', dataIndex: 'paymentDate', width: 120, render: (v: string) => v?.slice(0, 10) || '—' },
    { title: 'Client', dataIndex: 'clientName', width: 200, ellipsis: true },
    { title: 'Invoices', dataIndex: 'count', width: 85, align: 'center' },
    {
      title: 'Group Amount',
      dataIndex: 'totalAmount',
      width: 145,
      align: 'right',
      render: (v: number) => <Text strong>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Group JV Posted',
      dataIndex: 'postedAmount',
      width: 145,
      align: 'right',
      render: (v: number) => formatCurrency(v),
    },
    {
      title: 'Group JV Remaining',
      dataIndex: 'remainingAmount',
      width: 145,
      align: 'right',
      render: (v: number) => <Text strong type={v > 0 ? 'warning' : 'success'}>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Accounting',
      dataIndex: 'accountingStatus',
      width: 115,
      align: 'center',
      render: (status: string) => (
        <Tag color={status === 'POSTED' ? 'green' : status === 'PARTIAL' ? 'blue' : 'orange'}>
          {status}
        </Tag>
      ),
    },
    {
      title: 'Payment',
      key: 'payment',
      width: 150,
      align: 'center',
      render: (_: unknown, row) =>
        row.paymentPosted ? (
          <Tooltip title={row.paymentStatus === 'PENDING_APPROVAL' ? 'Payment voucher pending approval' : 'Payment voucher'}>
            <Tag
              color={row.paymentStatus === 'PENDING_APPROVAL' ? 'orange' : 'green'}
              style={{ margin: 0 }}
            >
              {row.paymentStatus === 'PENDING_APPROVAL'
                ? `Pending · ${row.paymentVoucherNumber || 'Approval'}`
                : row.paymentVoucherNumber || 'Paid'}
            </Tag>
          </Tooltip>
        ) : (
          <Tag style={{ margin: 0 }}>Not paid</Tag>
        ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 100,
      align: 'center',
      render: (status: string) => <Tag color={status === 'ACTIVE' ? 'green' : 'default'}>{status}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 130,
      fixed: 'right',
      align: 'center',
      render: (_: unknown, row) => {
        const jvDisabled = row.remainingAmount <= 0.01 || row.status !== 'ACTIVE';
        const payReason = paymentBlockedReason(row);
        return (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <Tooltip title="View group and JV history">
              <Button
                type="text" shape="circle" size="small"
                icon={<EyeOutlined />}
                style={{ color: '#64748B' }}
                onClick={() => setViewGroupId(row.id)}
              />
            </Tooltip>
            <Tooltip title={row.remainingAmount <= 0.01 ? 'Group fully accounted' : 'Create JV'}>
              <Button
                type="text" shape="circle" size="small"
                icon={<FileTextOutlined />}
                disabled={jvDisabled}
                style={{ color: jvDisabled ? undefined : '#722ED1' }}
                onClick={() => setBookGroupId(row.id)}
              />
            </Tooltip>
            <Tooltip title={payReason ?? 'Create Payment Voucher'}>
              <Button
                type="text" shape="circle" size="small"
                icon={<PlusOutlined />}
                disabled={!!payReason}
                style={{ color: payReason ? undefined : '#1677FF' }}
                onClick={() => setPayGroupId(row.id)}
              />
            </Tooltip>
          </div>
        );
      },
    },
  ];

  return (
    <>
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} bodyStyle={{ padding: 10 }}>
        <Space wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search group no, client or STI no"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{ width: 290 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      {query.error && <Alert type="error" showIcon message="Unable to load merged STI groups." style={{ marginBottom: 8 }} />}

      <Card size="small" style={{ borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 4, cellPaddingInlineSM: 8, cellFontSizeSM: 12 } } }}>
          <Table<MergedStiGroup>
            rowKey="id"
            size="small"
            loading={query.isLoading}
            dataSource={query.data ?? []}
            columns={columns}
            scroll={{ x: 1400 }}
            pagination={{ pageSize: 20, showSizeChanger: true, size: 'small' }}
            locale={{ emptyText: 'No merged STI groups found.' }}
          />
        </ConfigProvider>
      </Card>

      <MergedStiDetailsModal
        open={viewGroupId != null}
        groupId={viewGroupId}
        onClose={() => setViewGroupId(null)}
      />
      <StiGroupJournalModal
        open={bookGroupId != null}
        groupId={bookGroupId}
        onClose={() => setBookGroupId(null)}
        onSuccess={() => {
          setBookGroupId(null);
          query.refetch();
        }}
      />
      <StiGroupPaymentModal
        open={payGroupId != null}
        groupId={payGroupId}
        onClose={() => setPayGroupId(null)}
        onSuccess={() => {
          setPayGroupId(null);
          query.refetch();
        }}
      />
    </>
  );
};

export default MergedStiTab;