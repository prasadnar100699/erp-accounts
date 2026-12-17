import React, { useMemo, useState } from 'react';
import { Alert, Button, Card, Empty, Input, Space, Table, Tag, Typography } from 'antd';
import { EyeOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useMergedStiGroups, type MergedStiGroup } from '../api/expenseApi';
import MergedStiDetailsModal from './MergedStiDetailsModal';
import CashierStiVoucherModal from './CashierStiVoucherModal';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const MergedStiTab: React.FC = () => {
  const [search, setSearch] = useState('');
  const [viewId, setViewId] = useState<number | null>(null);
  const [voucherGroup, setVoucherGroup] = useState<MergedStiGroup | null>(null);
  const query = useMergedStiGroups({ search: search.trim() });
  const rows = useMemo(() => (query.data || []).filter(r => r.sourceType === 'CASHIER'), [query.data]);

  const columns: ColumnsType<MergedStiGroup> = [
    { title: 'Expense No.', dataIndex: 'groupNo', width: 155, fixed: 'left', render: (v: string) => <Text strong code>{v}</Text> },
    { title: 'Cashier Paid Date', dataIndex: 'paymentDate', width: 145, render: (v: string) => v ? v.slice(0, 10) : '—' },
    { title: 'Payment Status', dataIndex: 'paymentStatus', width: 135, render: (v: string | null | undefined, r) => ((v || '').toUpperCase() === 'PAID' || r.sourceType === 'CASHIER') ? <Tag color="green">Cash Paid</Tag> : <Tag color="orange">Pending</Tag> },
    { title: 'Expense Invoices', dataIndex: 'count', width: 95, align: 'center' },
    { title: 'Expense Total', dataIndex: 'totalAmount', width: 150, align: 'right', render: (v: number) => <Text strong>{formatCurrency(v)}</Text> },
    { title: 'Posted', dataIndex: 'postedAmount', width: 130, align: 'right', render: (v: number) => formatCurrency(Number(v || 0)) },
    { title: 'Remaining', dataIndex: 'remainingAmount', width: 140, align: 'right', render: (v: number) => <Text strong type={Number(v) > 0.01 ? 'warning' : 'success'}>{formatCurrency(Number(v || 0))}</Text> },
    { title: 'Cashier', dataIndex: 'paidByName', width: 145, render: (v: string) => v || '—' },
    { title: 'Accounts Status', width: 155, render: (_: any, r) => Number(r.remainingAmount) <= 0.01
      ? <Tag color="green">FULLY POSTED</Tag> : Number(r.postedAmount) > 0 ? <Tag color="blue">PARTIALLY POSTED</Tag> : <Tag color="orange">PENDING VOUCHER</Tag> },
    { title: 'Voucher No.', dataIndex: 'paymentVoucherNumber', width: 155, render: (v: string) => v || '—' },
    { title: 'Actions', fixed: 'right', width: 180, render: (_: any, r) => <Space>
      <Button size="small" icon={<EyeOutlined />} onClick={() => setViewId(r.id)}>Invoices</Button>
      <Button size="small" type="primary" icon={<PlusOutlined />} disabled={Number(r.remainingAmount) <= 0.01} onClick={() => setVoucherGroup(r)}>{Number(r.postedAmount) > 0 ? 'Continue Voucher' : 'Create Voucher'}</Button>
    </Space> },
  ];
  return <>
    <Card size="small" style={{ borderRadius: 8 }}>
      <Alert type="info" showIcon style={{ marginBottom: 12 }}
        message="Cashier-paid STI payments are treated as expenses."
        description="Create one or more Payment Vouchers against the remaining expense amount. Add multiple expense debit lines and one locked Cash in Hand credit line." />
      <Space style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <Input allowClear prefix={<SearchOutlined />} placeholder="Search group, client or STI invoice" value={search} onChange={e => setSearch(e.target.value)} style={{ maxWidth: 360 }} />
        <Button icon={<ReloadOutlined />} onClick={() => query.refetch()} loading={query.isFetching}>Refresh</Button>
      </Space>
      <Table rowKey="id" size="small" loading={query.isLoading} columns={columns} dataSource={rows}
        scroll={{ x: 1180 }} pagination={{ pageSize: 10, showSizeChanger: true }}
        locale={{ emptyText: <Empty description="No cashier-paid STI expenses found." /> }} />
    </Card>
    <MergedStiDetailsModal open={viewId !== null} groupId={viewId} onClose={() => setViewId(null)} />
    <CashierStiVoucherModal open={!!voucherGroup} group={voucherGroup} onClose={() => setVoucherGroup(null)}
      onSuccess={() => { setVoucherGroup(null); query.refetch(); }} />
  </>;
};
export default MergedStiTab;
