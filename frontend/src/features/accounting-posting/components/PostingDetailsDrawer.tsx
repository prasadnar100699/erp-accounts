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
import {
  fetchSalesInvoiceDetails,
  fetchPurchaseInvoiceDetails, // add this in your API module
} from '../api/accountingPostingApi';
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
    if (!open || !referenceId || !referenceType) {
      setDetails(null);
      return;
    }

    setLoading(true);
    setDetails(null);

    const load = async () => {
      try {
        if (referenceType === 'SALES') {
          const data = await fetchSalesInvoiceDetails(referenceId);
          setDetails(data);
        } else if (referenceType === 'PURCHASE') {
          const data = await fetchPurchaseInvoiceDetails(referenceId);
          setDetails(data);
        }
      } catch (err) {
        console.error(err);
        message.error('Failed to load invoice details');
        setDetails(null);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [open, referenceId, referenceType]);

  // Loading / empty state
  if (!details) {
    return (
      <Drawer open={open} onClose={onClose} width={680} title="Posting Details">
        <Spin spinning={loading}>
          <div style={{ textAlign: 'center', padding: '60px 0', color: '#8c8c8c' }}>
            {loading ? 'Loading invoice details...' : 'No details available'}
          </div>
        </Spin>
      </Drawer>
    );
  }

  // Normalise fields so both SALES and PURCHASE work
  const invoice = details.invoice ?? details;
  const accountingPreview = details.accountingPreview ?? details.ledger_lines ?? [];
  const totals = details.totals ?? {
    totalDebit: details.debit_total,
    totalCredit: details.credit_total,
    isBalanced: details.debit_total === details.credit_total,
  };

  const isPurchase = referenceType === 'PURCHASE';
  const partyLabel = isPurchase ? 'Supplier' : 'Customer';
  const partyName = isPurchase
    ? (invoice?.supplier_name ?? invoice?.supplierName ?? '—')
    : (invoice?.customer_name ?? invoice?.customerName ?? '—');
  const invoiceNo = invoice?.invoice_no ?? invoice?.invoiceNumber ?? invoice?.invoice_number ?? '—';
  const invoiceDate = invoice?.invoice_date ?? invoice?.invoiceDate;
  const discountAmount = Number(invoice?.discount_amount ?? invoice?.discountAmount ?? 0);

  const grandTotal = invoice?.total_amount ?? invoice?.grossAmount ?? invoice?.totalAmount;
  const netAmount = invoice?.net_amount ?? invoice?.netAmount;
  const taxAmount = invoice?.tax_amount ?? invoice?.taxAmount;
  const status = invoice?.posting_status ?? (invoice?.accountingPosted ? 'POSTED' : 'PENDING');

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={700}
      styles={{ body: { padding: 16 } }}
      title={
        <Space size={8}>
          <ThunderboltOutlined />
          <Text strong>
            {isPurchase ? 'Purchase' : 'Sales'} Invoice — {invoiceNo}
          </Text>
          {postingStatusTag(status || 'PENDING')}
        </Space>
      }
    >
      <Spin spinning={loading}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          <Card size="small" bodyStyle={{ padding: 12 }}>
            <Descriptions
              column={3}
              size="small"
              bordered
              labelStyle={{ padding: '4px 8px', fontSize: 12 }}
              contentStyle={{ padding: '4px 8px', fontSize: 12 }}
            >
              <Descriptions.Item label={partyLabel} span={2}>
                <Text strong>{partyName}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Date">
                {invoiceDate ? dayjs(invoiceDate).format('DD-MMM-YYYY') : '—'}
              </Descriptions.Item>

              <Descriptions.Item label="Grand Total">
                <Text strong style={{ fontFamily: 'monospace' }}>
                  {fmt(grandTotal)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Net Amount">
                <Text style={{ fontFamily: 'monospace', color: '#52c41a' }}>
                  {fmt(netAmount)}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Tax Amount">
                <Text style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
                  {fmt(taxAmount)}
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

          <Card
            size="small"
            bodyStyle={{ padding: 8 }}
            title={
              <Space size={6}>
                <Text style={{ fontSize: 13 }}>Accounting Preview</Text>
                {totals.isBalanced && (
                  <Tag color="success" style={{ marginRight: 0 }}>Balanced</Tag>
                )}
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