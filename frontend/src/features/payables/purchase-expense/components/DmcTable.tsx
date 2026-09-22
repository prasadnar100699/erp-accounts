import { Table, Typography, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Dmc } from '../types/dmc.types';
import { formatAmount, formatDate } from '../utils/formatters';
import { getReimbursementTagColor } from '../utils/purchaseExpense.utils';

const { Text } = Typography;

interface Props {
  data: Dmc[];
  loading: boolean;
}

const columns: ColumnsType<Dmc> = [
  {
    title: 'DMC No',
    key: 'dmcNumber',
    width: 140,
    fixed: 'left',
    render: (_, r) => (
      <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
        {r.dmcNumber || `DMC-${r.dmcId}`}
      </Text>
    ),
  },
  {
    title: 'Date',
    key: 'date',
    width: 110,
    render: (_, r) => <span style={{ fontSize: 12 }}>{formatDate(r.dmcDate || r.entryDate)}</span>,
  },
  {
    title: 'Purpose',
    dataIndex: 'paymentPurpose',
    width: 180,
    ellipsis: true,
    render: (val) => <span style={{ fontSize: 13 }}>{val || '—'}</span>,
  },
  {
    title: 'Total Amount',
    dataIndex: 'totalAmount',
    align: 'right',
    width: 130,
    sorter: (a, b) => Number(a.totalAmount ?? 0) - Number(b.totalAmount ?? 0),
    render: (val) => (
      <span className="font-mono" style={{ fontSize: 12 }}>
        {formatAmount(val)}
      </span>
    ),
  },
  {
    title: 'Reimbursable',
    dataIndex: 'reimbursableAmount',
    align: 'right',
    width: 130,
    render: (val) => (
      <span className="font-mono" style={{ fontSize: 12, fontWeight: 600 }}>
        {formatAmount(val)}
      </span>
    ),
  },
  {
    title: 'Reimbursement',
    key: 'reimbursementStatus',
    width: 150,
    align: 'center',
    render: (_, r) => {
      const value = r.reimbursementStatus || 'No Reimbursable';
      return (
        <Tag color={getReimbursementTagColor(value)} style={{ fontSize: 11, margin: 0 }}>
          {value}
        </Tag>
      );
    },
  },
  {
    title: 'Mode',
    dataIndex: 'modeOfPayment',
    width: 100,
    render: (val) => <span style={{ fontSize: 12 }}>{val || '—'}</span>,
  },
  {
    title: 'Cheque No',
    dataIndex: 'chequeNumber',
    width: 110,
    render: (val) => <span style={{ fontSize: 12 }}>{val || '—'}</span>,
  },
  {
    title: 'Voucher',
    dataIndex: 'voucherNumber',
    width: 120,
    ellipsis: true,
    render: (val) => <span style={{ fontSize: 12 }}>{val || '—'}</span>,
  },
];

export function DmcTable({ data, loading }: Props) {
  return (
    <Table<Dmc>
      columns={columns}
      dataSource={data}
      rowKey="dmcId"
      loading={loading}
      size="small"
      tableLayout="fixed"
      scroll={{ y: 'calc(100vh - 280px)', x: 1200 }}
      pagination={{
        pageSize: 50,
        showSizeChanger: true,
        showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
        size: 'small',
      }}
      className="purchase-expense-table"
    />
  );
}