import { Descriptions, Drawer, Empty, Spin, Table, Tag, Typography } from 'antd';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useMergedStiGroupDetail } from '../api/expenseApi';
import { getAccountingState, STATE_META } from '../utils/accountingState';

const { Text, Title } = Typography;
const dash = '—';

interface Props {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
}

export default function MergedStiDetailsDrawer({ open, groupId, onClose }: Props) {
  const { data, isLoading } = useMergedStiGroupDetail(open ? groupId : null);
  const meta = data ? STATE_META[getAccountingState(data)] : null;

  return (
    <Drawer
      title={data ? `STI Expense – ${data.groupNo}` : 'STI Expense'}
      open={open}
      onClose={onClose}
      width={720}
      destroyOnHidden
    >
      <Spin spinning={isLoading}>
        {!data ? (
          !isLoading && <Empty description="STI expense not found" />
        ) : (
          <>
            <Descriptions
              bordered
              size="small"
              column={1}
              labelStyle={{ width: 190, fontWeight: 500 }}
              items={[
                { key: 'client', label: 'Client', children: data.clientName || dash },
                { key: 'date', label: 'Cashier Paid Date', children: data.paymentDate ? formatDate(data.paymentDate) : dash },
                { key: 'paidBy', label: 'Paid By', children: data.paidByName || dash },
                { key: 'total', label: 'Expense Total', children: <Text strong>{formatCurrency(data.totalAmount)}</Text> },
                { key: 'posted', label: 'Posted Amount', children: formatCurrency(data.postedAmount) },
                { key: 'remaining', label: 'Remaining Amount', children: formatCurrency(data.remainingAmount) },
                { key: 'status', label: 'Status', children: meta && <Tag color={meta.color} style={{ margin: 0 }}>{meta.label}</Tag> },
                { key: 'voucher', label: 'Cash Payment Voucher', children: data.paymentVoucherNumber || 'Not created' },
                { key: 'postedBy', label: 'Posted By', children: data.voucherPostedByName || dash },
                { key: 'narration', label: 'Narration', children: data.narration || dash },
              ]}
            />
            <Title level={5} style={{ marginTop: 20 }}>Invoices in this expense</Title>
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={data.items}
              scroll={{ x: 760 }}
              columns={[
                { title: 'Expense No.', dataIndex: 'expenseNo', width: 140 },
                { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', width: 140, render: (v: string) => v || dash },
                { title: 'Contact', dataIndex: 'contactPerson', width: 130, render: (v: string) => v || dash },
                { title: 'Narration', dataIndex: 'r2', width: 180, ellipsis: true, render: (v: string | null) => v || dash },
                { title: 'Original', dataIndex: 'originalAmount', width: 110, align: 'right' as const,
                  render: (_: unknown, i: { originalAmount?: number | null; amount: number }) => formatCurrency(i.originalAmount ?? i.amount) },
                { title: 'Payable', dataIndex: 'amount', width: 110, align: 'right' as const,
                  render: (v: number) => <Text strong>{formatCurrency(v)}</Text> },
              ]}
            />
          </>
        )}
      </Spin>
    </Drawer>
  );
}