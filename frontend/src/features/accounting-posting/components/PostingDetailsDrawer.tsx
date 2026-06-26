import React, { useEffect, useState } from 'react';
import {
  Alert,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { fetchSalesInvoiceDetails } from '../api/accountingPostingApi';   // ← New import
import { postingStatusTag } from '../utils/postingUtils';

const { Text, Title } = Typography;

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
    width: 100,
    render: (v: string) => (
      <Tag color={v === 'DEBIT' ? 'red' : 'green'}>{v}</Tag>
    ),
  },
  {
    title: 'Account',
    dataIndex: 'account',
    key: 'account',
    render: (v: string) => <Text strong>{v}</Text>,
  },
  {
    title: 'Description',
    dataIndex: 'description',
    key: 'description',
    render: (v: string) => <Text type="secondary">{v}</Text>,
  },
  {
    title: 'Amount',
    dataIndex: 'amount',
    key: 'amount',
    align: 'right',
    render: (v: number) => (
      <Text strong style={{ fontFamily: 'monospace' }}>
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
      <Drawer open={open} onClose={onClose} width={620} title="Posting Details">
        <Spin spinning={loading}>
          <div style={{ textAlign: 'center', padding: '80px 0', color: '#8c8c8c' }}>
            Loading invoice details...
          </div>
        </Spin>
      </Drawer>
    );
  }

  const { invoice, accountingPreview = [], totals = {} } = details;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={680}
      title={
        <Space>
          <ThunderboltOutlined />
          Sales Invoice Details — {invoice?.invoice_no}
        </Space>
      }
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Basic Info */}
          <Card size="small" title="Invoice Information">
            <Descriptions column={2} bordered size="small">
              <Descriptions.Item label="Invoice No" span={2}>
                <Text code strong>{invoice?.invoice_no}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Customer">
                <Text strong>{invoice?.customer_name}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Date">
                {dayjs(invoice?.invoice_date).format('DD-MMM-YYYY')}
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                {postingStatusTag(invoice?.posting_status || 'PENDING')}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          {/* Amount Breakdown */}
          <Card size="small" title="Amount Breakdown">
            <Descriptions column={1} bordered>
              <Descriptions.Item label="Grand Total (Invoice Amount)">
                <Text strong style={{ fontSize: 16, fontFamily: 'monospace' }}>
                  USD {fmt(invoice?.total_amount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Net Amount">
                <Text style={{ fontFamily: 'monospace', color: '#52c41a' }}>
                  USD {fmt(invoice?.net_amount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Tax Amount">
                <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
                  USD {fmt(invoice?.tax_amount)}
                </Text>
              </Descriptions.Item>
            </Descriptions>
          </Card>

          {/* Accounting Preview */}
          <Card 
            size="small" 
            title={
              <Space>
                Accounting Preview (Expected Journal Entry)
                {totals.isBalanced && <Tag color="success">Balanced</Tag>}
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
                <Table.Summary.Row style={{ background: '#f0f0f0', fontWeight: 600 }}>
                  <Table.Summary.Cell index={0} colSpan={2}>
                    <strong>TOTAL</strong>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} align="right">
                    <strong>USD {fmt(totals.totalDebit)}</strong>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} align="right">
                    <strong>USD {fmt(totals.totalCredit)}</strong>
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )}
            />
          </Card>

          {/* Warning if not balanced */}
          {!totals.isBalanced && (
            <Alert
              type="warning"
              showIcon
              message="Journal is not perfectly balanced. Please check mapping configuration."
            />
          )}

        </div>
      </Spin>
    </Drawer>
  );
};

export default PostingDetailsDrawer;