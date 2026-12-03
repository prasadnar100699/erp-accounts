// Credit Client Payment: view page
import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Card, Descriptions, Space, Spin, Table, Tag, Typography, message } from 'antd';
import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import { formatCurrency } from '@/lib/currencyFormatting';
import { printCashSalesReceiveVoucherPdf } from '../api/cashierApi';
import {
  CREDIT_PAYMENT_BASE,
  modeLabel,
  paymentTypeLabel,
  statusColor,
  statusLabel,
  useCreditClientPayment,
  type CreditClientPaymentDetail,
} from './creditClientPaymentApi';

const { Title, Text } = Typography;
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');

const CreditClientPaymentViewPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const q = useCreditClientPayment(Number(id) || undefined);
  const d = q.data;

  const print = async () => {
    if (!d?.cash_transaction_id) return;
    try {
      await printCashSalesReceiveVoucherPdf(d.cash_transaction_id);
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Failed to print receipt voucher');
    }
  };

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Space>
            <Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate(CREDIT_PAYMENT_BASE)}>
              Back
            </Button>
            <Title level={5} style={{ margin: 0 }}>Credit Client Payment</Title>
            {d && <Tag color="blue" style={{ fontFamily: 'monospace', margin: 0 }}>{d.receipt_no}</Tag>}
            {d && <Tag color={statusColor(d.receipt_status)} style={{ margin: 0 }}>{statusLabel(d.receipt_status)}</Tag>}
          </Space>
          <Button size="small" type="primary" icon={<PrinterOutlined />} disabled={!d?.cash_transaction_id} onClick={print}>
            Print Receipt Voucher
          </Button>
        </div>
      </Card>

      <Spin spinning={q.isLoading}>
        {q.isError && <Alert type="error" showIcon message="Could not load this payment." style={{ marginBottom: 4 }} />}
        {d && <Body d={d} />}
      </Spin>
    </div>
  );
};

const Body: React.FC<{ d: CreditClientPaymentDetail }> = ({ d }) => (
  <Space direction="vertical" size={4} style={{ width: '100%' }}>
    <Card size="small" title="Payment" style={{ borderRadius: 8 }}>
      <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
        <Descriptions.Item label="Payment No.">
          <Text strong style={{ fontFamily: 'monospace' }}>{d.receipt_no}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Date">{fmtDate(d.receipt_date)}</Descriptions.Item>
        <Descriptions.Item label="Client">{d.client_name}</Descriptions.Item>
        <Descriptions.Item label="Payment type">{paymentTypeLabel(d.payment_type)}</Descriptions.Item>
        <Descriptions.Item label="Amount received">
          <Text strong>{formatCurrency(d.receipt_amount)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Allocated to invoices">{formatCurrency(d.allocated_amount)}</Descriptions.Item>
        <Descriptions.Item label="On account / advance">{formatCurrency(d.unallocated_amount)}</Descriptions.Item>
        <Descriptions.Item label="Payment mode"><Tag>{modeLabel(d.receipt_mode)}</Tag></Descriptions.Item>
        <Descriptions.Item label="Ledger">
          {d.ledger_name ? `${d.ledger_code ?? ''} — ${d.ledger_name}` : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Bank">{d.bank_name || '—'}</Descriptions.Item>
        <Descriptions.Item label="Reference">{d.bank_reference || '—'}</Descriptions.Item>
        <Descriptions.Item label="Cheque no. / date">
          {d.cheque_number ? `${d.cheque_number} / ${fmtDate(d.cheque_date)}` : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Created by">{d.created_by || '—'}</Descriptions.Item>
        <Descriptions.Item label="Approved by">{d.confirmed_by || '—'}</Descriptions.Item>
        <Descriptions.Item label="Narration" span={2}>{d.remarks || '—'}</Descriptions.Item>
      </Descriptions>
      {d.clearance_status && (
        <Alert
          style={{ marginTop: 8 }}
          showIcon
          type={d.clearance_status === 'BOUNCED' ? 'error' : 'info'}
          message={`Cheque clearance: ${d.clearance_status}`}
          description={d.clearance_remarks || undefined}
        />
      )}
    </Card>

    <Card size="small" title="Credit Sales Invoices Paid" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
      <Table
        size="small"
        rowKey="invoice_state_id"
        pagination={false}
        dataSource={d.allocations}
        columns={[
          { title: 'Invoice No.', dataIndex: 'invoice_no' },
          { title: 'Invoice date', dataIndex: 'invoice_date', render: fmtDate },
          { title: 'Amount applied', dataIndex: 'allocated_amount', align: 'right', render: (v: number) => formatCurrency(v) },
        ]}
        locale={{ emptyText: 'No invoice allocation. The full amount is held on account / advance.' }}
      />
    </Card>
  </Space>
);

export default CreditClientPaymentViewPage;