import { Table, Typography, Tooltip, Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { PendingAllocation } from '../types/cashAllocation.types';
import { formatAmount, formatDate } from '../utils/formatters';

const { Text } = Typography;

interface Props {
  data: PendingAllocation[];
  loading: boolean;
  onAddEntries: (record: PendingAllocation) => void;
}

export function PurchaseExpenseCashAllocationTable({ data, loading, onAddEntries }: Props) {
  const columns: ColumnsType<PendingAllocation> = [
    {
      title: 'Invoice',
      key: 'invoice',
      width: 150,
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
      width: 180,
      ellipsis: true,
      render: (value) => (
        <Tooltip title={value || ''}>
          <span style={{ fontSize: 13, fontWeight: 500 }}>{value || '—'}</span>
        </Tooltip>
      ),
    },
    {
      title: 'Foreign',
      align: 'right',
      width: 140,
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
      width: 150,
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
        <Button type="primary" size="small" onClick={() => onAddEntries(record)}>
          Add Entries
        </Button>
      ),
    },
  ];

  return (
    <Table<PendingAllocation>
      columns={columns}
      dataSource={data}
      rowKey="paymentId"
      loading={loading}
      size="small"
      tableLayout="fixed"
      scroll={{ y: 'calc(100vh - 370px)', x: 900 }}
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
  );
}