// src/features/cashier/components/CashTransactionDetailModal.tsx
//
// Read-only popup for one settled cash transaction (Cash History -> View).
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Descriptions,
  Divider,
  Modal,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  printCashPaymentVoucherPdf,
  printCashSalesReceiveVoucherPdf,
} from '../api/cashierApi';

const { Text, Title } = Typography;

type FieldType = 'text' | 'amount' | 'date';

interface CashTransactionDetail {
  cashTransactionId: number;
  sourceLabel: string;
  direction: 'IN' | 'OUT';
  receiptNo: string;
  reference: string | null;
  paymentDate: string;
  amount: number;
  currency: string;
  receiverName: string | null;
  cashierName: string | null;
  narration: string | null;
  fields: { label: string; value: string | number | null; type: FieldType }[];
  lines: {
    title: string;
    columns: { key: string; title: string; type: FieldType }[];
    rows: Array<Record<string, string | number | null>>;
  } | null;
}

interface Props {
  /** Null keeps the modal closed. */
  cashTransactionId: number | null;
  onClose: () => void;
}

export const CashTransactionDetailModal: React.FC<Props> = ({
  cashTransactionId,
  onClose,
}) => {
  const open = cashTransactionId != null;

  const { data, isLoading, error } = useQuery({
    queryKey: ['cashier', 'transaction-detail', cashTransactionId],
    enabled: open,
    queryFn: async () => {
      const res = await api.get(
        `/cashier/transactions/${cashTransactionId}/detail`,
      );
      return res.data.data as CashTransactionDetail;
    },
  });

  const isIn = data?.direction === 'IN';

  const format = (value: string | number | null, type: FieldType) => {
    if (value == null || value === '') return '—';
    if (type === 'amount') {
      return formatCurrency(Number(value), { currencyCode: data?.currency });
    }
    if (type === 'date') {
      return dayjs(value).isValid() ? dayjs(value).format('DD/MM/YYYY') : '—';
    }
    return String(value);
  };

  const print = async () => {
    if (!data) return;
    try {
      await (isIn
        ? printCashSalesReceiveVoucherPdf(data.cashTransactionId)
        : printCashPaymentVoucherPdf(data.cashTransactionId));
    } catch (e) {
      message.error(
        e instanceof Error ? e.message : 'Failed to print cash voucher',
      );
    }
  };

  return (
    <Modal
      title={
        <Space>
          <span>{data ? `${data.sourceLabel} Details` : 'Cash Details'}</span>
          {data && (
            <>
              <Tag color="blue" style={{ fontFamily: 'monospace', margin: 0 }}>
                {data.receiptNo}
              </Tag>
              <Tag color="green" style={{ margin: 0 }}>
                {isIn ? 'Received' : 'Paid'}
              </Tag>
            </>
          )}
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={800}
      centered
      destroyOnHidden
      footer={
        <Space>
          {data && (
            <Button type="primary" icon={<PrinterOutlined />} onClick={print}>
              Print Cash Voucher
            </Button>
          )}
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      <Spin spinning={isLoading}>
        <div
          style={{
            minHeight: 120,
            maxHeight: '72vh',
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {error && (
            <Alert
              type="error"
              showIcon
              message="Failed to load cash transaction details."
            />
          )}

          {data && (
            <>
              <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
                Cash {isIn ? 'Receipt' : 'Payment'}
              </Title>
              <Descriptions bordered size="small" column={2}>
                <Descriptions.Item label="Receipt No.">
                  <Text strong style={{ fontFamily: 'monospace' }}>
                    {data.receiptNo}
                  </Text>
                </Descriptions.Item>
                <Descriptions.Item label="Date">
                  {dayjs(data.paymentDate).isValid()
                    ? dayjs(data.paymentDate).format('DD/MM/YYYY HH:mm:ss')
                    : '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Amount">
                  <Text strong style={{ fontFamily: 'monospace' }}>
                    {format(data.amount, 'amount')}
                  </Text>
                </Descriptions.Item>
                <Descriptions.Item label="Reference">
                  {data.reference || '—'}
                </Descriptions.Item>
                <Descriptions.Item label={isIn ? 'Received From' : 'Receiver Name'}>
                  {data.receiverName || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Cashier">
                  {data.cashierName || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Narration" span={2}>
                  {data.narration || '—'}
                </Descriptions.Item>
              </Descriptions>

              {data.fields.length > 0 && (
                <>
                  <Divider style={{ margin: '14px 0 10px' }} />
                  <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
                    {data.sourceLabel} Information
                  </Title>
                  <Descriptions bordered size="small" column={2}>
                    {data.fields.map((f) => (
                      <Descriptions.Item key={f.label} label={f.label}>
                        {format(f.value, f.type)}
                      </Descriptions.Item>
                    ))}
                  </Descriptions>
                </>
              )}

              {data.lines && data.lines.rows.length > 0 && (
                <>
                  <Divider style={{ margin: '14px 0 10px' }} />
                  <Title level={5} style={{ marginTop: 0, marginBottom: 8 }}>
                    {data.lines.title}
                  </Title>
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="id"
                    scroll={{ x: 'max-content' }}
                    dataSource={data.lines.rows}
                    columns={data.lines.columns.map((c) => ({
                      key: c.key,
                      title: c.title,
                      dataIndex: c.key,
                      align: c.type === 'amount' ? ('right' as const) : undefined,
                      render: (v: string | number | null) => format(v, c.type),
                    }))}
                  />
                </>
              )}
            </>
          )}
        </div>
      </Spin>
    </Modal>
  );
};