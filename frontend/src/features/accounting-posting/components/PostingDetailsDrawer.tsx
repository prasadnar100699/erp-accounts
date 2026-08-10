import React, { useEffect, useState } from 'react';
import {
  Alert,
  Card,
  Descriptions,
  Drawer,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { fetchSalesInvoiceDetails } from '../api/accountingPostingApi';
import { postingStatusTag } from '../utils/postingUtils';

const { Text } = Typography;

const fmt = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

interface PostingDetailsDrawerProps {
  open: boolean;
  referenceId: number | null;
  referenceType: 'SALES' | 'PURCHASE' | null;
  onClose: () => void;
}

const previewColumns: ColumnsType<any> = [
  {
    title: 'Type',
    dataIndex: 'entry_type',
    key: 'entry_type',
    width: 80,
    render: (v: string) => (
      <Tag color={v === 'DEBIT' ? 'red' : 'green'} style={{ marginRight: 0 }}>{v}</Tag>
    ),
  },
  {
    title: 'Account',
    dataIndex: 'account',
    key: 'account',
    render: (v: string) => <Text strong style={{ fontSize: 13 }}>{v}</Text>,
  },
  {
    title: 'Description',
    dataIndex: 'description',
    key: 'description',
    render: (v: string) => <Text type="secondary" style={{ fontSize: 12 }}>{v}</Text>,
  },
  {
    title: 'Amount',
    dataIndex: 'amount',
    key: 'amount',
    align: 'right',
    width: 110,
    render: (v: number) => (
      <Text strong style={{ fontFamily: 'monospace', fontSize: 13 }}>
        {fmt(v)}
      </Text>
    ),
  },
];

const PostingDetailsDrawer: React.FC<PostingDetailsDrawerProps> = ({
  open,
  referenceId,
  referenceType,
  onClose,
}) => {
  const [details, setDetails] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && referenceId && referenceType === 'SALES') {
      setLoading(true);
      fetchSalesInvoiceDetails(referenceId)
        .then(setDetails)
        .catch((err) => {
          console.error(err);
          message.error('Failed to load invoice details');
        })
        .finally(() => setLoading(false));
    } else {
      setDetails(null);
    }
  }, [open, referenceId, referenceType]);

  if (!details) {
    return (
      <Drawer open={open} onClose={onClose} width={680} title="Posting Details">
        <Spin spinning={loading}>
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#8c8c8c' }}>
            Loading invoice details...
          </div>
        </Spin>
      </Drawer>
    );
  }

  const { invoice, accountingPreview = [], totals = {} } = details;
  const discountAmount = Number(invoice?.discount_amount ?? 0);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={700}
      styles={{ body: { padding: 16 } }}
      title={
        <Space size={8}>
          <ThunderboltOutlined />
          <Text strong>Sales Invoice — {invoice?.invoice_no}</Text>
          {postingStatusTag(invoice?.posting_status || 'PENDING')}
        </Space>
      }
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Invoice Info + Amount Breakdown combined into one compact card */}
          <Card size="small" bodyStyle={{ padding: 12 }}>
            <Descriptions
              column={3}
              size="small"
              bordered
              labelStyle={{ padding: '4px 8px', fontSize: 12 }}
              contentStyle={{ padding: '4px 8px', fontSize: 12 }}
            >
              <Descriptions.Item label="Customer" span={2}>
                <Text strong>{invoice?.customer_name}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Date">
                {invoice?.invoice_date ? dayjs(invoice.invoice_date).format('DD-MMM-YYYY') : '—'}
              </Descriptions.Item>

              <Descriptions.Item label="Grand Total">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {fmt(invoice?.total_amount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Net Amount">
                <Text style={{ fontFamily: 'monospace', color: '#52c41a' }}>
                  {fmt(invoice?.net_amount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Tax Amount">
                <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
                  {fmt(invoice?.tax_amount)}
                </Text>
              </Descriptions.Item>

              {discountAmount > 0 && (
                <Descriptions.Item label="Discount Amount" span={3}>
                  <Text style={{ fontFamily: 'monospace', color: '#f5222d' }}>
                    {fmt(discountAmount)}
                  </Text>
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>

          {/* Accounting Preview */}
          <Card
            size="small"
            bodyStyle={{ padding: 8 }}
            title={
              <Space size={6}>
                <Text style={{ fontSize: 13 }}>Accounting Preview</Text>
                {totals.isBalanced && <Tag color="success" style={{ marginRight: 0 }}>Balanced</Tag>}
              </Space>
            }
          >
            <Table
              columns={previewColumns}
              dataSource={accountingPreview}
              rowKey={(_, i) => String(i)}
              pagination={false}
              size="small"
              summary={() => (
                <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                  <Table.Summary.Cell index={0} colSpan={2}>
                    <Text strong style={{ fontSize: 12 }}>TOTAL</Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {fmt(totals.totalDebit)}
                    </Text>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right">
                    <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
                      {fmt(totals.totalCredit)}
                    </Text>
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )}
            />
          </Card>

          {!totals.isBalanced && (
            <Alert
              type="warning"
              showIcon
              message="Journal is not perfectly balanced. Please check mapping configuration."
              style={{ padding: '6px 12px' }}
            />
          )}

        </div>
      </Spin>
    </Drawer>
  );
};

export default PostingDetailsDrawer;