import React from 'react';
import { Descriptions, Empty, Modal, Spin, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useMergedStiGroupDetail } from '../api/expenseApi';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;
export default function MergedStiDetailsModal({ open, groupId, onClose }: { open: boolean; groupId: number | null; onClose: () => void }) {
  const { data, isLoading } = useMergedStiGroupDetail(open ? groupId : null);
  return <Modal open={open} onCancel={onClose} onOk={onClose} width={1000} centered destroyOnHidden title={data ? `Paid Expense — ${data.groupNo}` : 'Paid Expense'} okText="Close" cancelButtonProps={{ style: { display: 'none' } }}>
    <Spin spinning={isLoading}>
      {!data && !isLoading ? <Empty description="Cashier-paid group not found." /> : data && <>
        <Descriptions bordered size="small" column={3} style={{ marginBottom: 18 }}>
          <Descriptions.Item label="Group No.">{data.groupNo}</Descriptions.Item>
          <Descriptions.Item label="Client">{data.clientName}</Descriptions.Item>
          <Descriptions.Item label="Cashier Paid Date">{data.paymentDate ? dayjs(data.paymentDate).format('DD/MM/YYYY') : '—'}</Descriptions.Item>
          <Descriptions.Item label="Invoices">{data.count}</Descriptions.Item>
          <Descriptions.Item label="Paid By">{data.paidByName || '—'}</Descriptions.Item>
          <Descriptions.Item label="Expense Total"><Text strong>{formatCurrency(data.totalAmount)}</Text></Descriptions.Item>
          <Descriptions.Item label="Posted Amount">{formatCurrency(data.postedAmount)}</Descriptions.Item>
          <Descriptions.Item label="Remaining Amount"><Text strong>{formatCurrency(data.remainingAmount)}</Text></Descriptions.Item>
          <Descriptions.Item label="Accounts Status">{data.voucherJournalId ? <Tag color="green">VOUCHER POSTED</Tag> : <Tag color="orange">PENDING VOUCHER</Tag>}</Descriptions.Item>
          <Descriptions.Item label="Cash Payment Voucher">{data.paymentVoucherNumber || 'Not created'}</Descriptions.Item>
          <Descriptions.Item label="Posted By">{data.voucherPostedByName || '—'}</Descriptions.Item>
        </Descriptions>
        <Title level={5}>Invoices included in this expense</Title>
        <Table size="small" rowKey="id" pagination={false} dataSource={data.items} columns={[
          { title: 'Expense No.', dataIndex: 'expenseNo', width: 180 },
          { title: 'Sales Invoice No.', dataIndex: 'salesInvoiceNo', width: 180, render: (v: string) => v || '—' },
          { title: 'Contact Person', dataIndex: 'contactPerson', width: 180, render: (v: string) => v || '—' },
          { title: 'R2', dataIndex: 'r2', width: 220, ellipsis: true, render: (v: string | null) => v || '—' },
          { title: 'Original Amount', dataIndex: 'originalAmount', align: 'right' as const, render: (_: any, item: any) => formatCurrency(item.originalAmount ?? item.amount) },
          { title: 'Payable Amount', dataIndex: 'amount', align: 'right' as const, render: (v: number) => <Text strong>{formatCurrency(v)}</Text> },
        ]} />
        {data.narration ? <Text type="secondary">R2 / Accounting Remark: {data.narration}</Text> : null}
      </>}
    </Spin>
  </Modal>;
}
