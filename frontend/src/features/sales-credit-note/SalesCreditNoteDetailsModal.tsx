import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Modal, Descriptions, Table, Tag, Spin, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  getSalesCreditNoteDetail, getCreditNoteRefundPayment,
  SalesCreditNoteDetail, SalesCreditNoteLine, CreditNoteRefundPaymentView,
} from '../../lib/salesCreditNoteApi';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

function fmt(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  return isNaN(n) ? '—' : formatCurrency(n);
}

function fmtDate(val: string | null | undefined): string {
  if (!val) return '—';
  const d = dayjs(val);
  return d.isValid() ? d.format('DD/MM/YYYY') : val;
}

interface Props {
  creditNoteId: number;
  creditNoteNo: string;
  onClose: () => void;
}

const SalesCreditNoteDetailsModal: React.FC<Props> = ({ creditNoteId, creditNoteNo, onClose }) => {
  const [data, setData] = useState<SalesCreditNoteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refundPayment, setRefundPayment] = useState<CreditNoteRefundPaymentView | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getSalesCreditNoteDetail(creditNoteId)
      .then((res) => { if (!cancelled) setData(res); })
      .catch(() => { if (!cancelled) setData(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [creditNoteId]);

  const columns: ColumnsType<SalesCreditNoteLine> = [
    { title: 'Product ID', dataIndex: 'product_id', key: 'product_id', width: 90 },
    { title: 'Batch', dataIndex: 'batch_name', key: 'batch_name', render: (v) => v || '—' },
    { title: 'Qty', dataIndex: 'quantity', key: 'quantity', align: 'right' },
    { title: 'Inv Qty', dataIndex: 'invoice_quantity', key: 'invoice_quantity', align: 'right' },
    { title: 'Avail Qty', dataIndex: 'available_quantity', key: 'available_quantity', align: 'right' },
    { title: 'Rate', dataIndex: 'product_rate', key: 'product_rate', align: 'right', render: fmt },
    { title: 'Discount', dataIndex: 'discount', key: 'discount', align: 'right', render: fmt },
    { title: 'Tax %', dataIndex: 'tax_percentage', key: 'tax_percentage', align: 'right', render: fmt },
    { title: 'Line Total', dataIndex: 'line_total', key: 'line_total', align: 'right', render: (v) => <Text strong>{fmt(v)}</Text> },
    { title: 'Remark', dataIndex: 'remark', key: 'remark', render: (v) => v || '—' },
  ];

  return (
    <Modal
      open
      onCancel={onClose}
      title={`Credit Note — ${creditNoteNo}`}
      width={960}
      footer={null}
    >
      <Spin spinning={loading}>
        {data && (
          <>
            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Credit Note No">{data.credit_note_no || '—'}</Descriptions.Item>
              <Descriptions.Item label="Credit Note Date">{fmtDate(data.credit_note_date)}</Descriptions.Item>
              <Descriptions.Item label="Sales Invoice No">{data.sales_invoice_no || '—'}</Descriptions.Item>
              <Descriptions.Item label="Invoice Date">{fmtDate(data.invoice_date)}</Descriptions.Item>
              <Descriptions.Item label="Client">{data.client_name || `#${data.client_id ?? '—'}`}</Descriptions.Item>
              <Descriptions.Item label="Payment Mode Category">
                {data.payment_mode_category || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Approval Status">
                <Tag color={data.approval_status === 'APPROVED' ? 'green' : 'orange'}>
                  {data.approval_status || 'PENDING'}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Total Amount">{fmt(data.total_amount)}</Descriptions.Item>
              <Descriptions.Item label="Tax Amount">{fmt(data.tax_amount)}</Descriptions.Item>
              <Descriptions.Item label="Discount Amount">{fmt(data.discount_amount)}</Descriptions.Item>
              <Descriptions.Item label="Final Amount">
                <Text strong>{fmt(data.final_amount)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Return Reason" span={2}>{data.return_reason || '—'}</Descriptions.Item>
              <Descriptions.Item label="Note" span={2}>{data.note || '—'}</Descriptions.Item>
            </Descriptions>

                        {data.payment_mode_category === 'DIRECT_PAYMENT' && (
              <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }} title="Refund Payment (read-only)">
                <Descriptions.Item label="Refund Status">
                  <Tag color={refundPayment?.status === 'PAID' ? 'green' : 'orange'}>
                    {refundPayment?.status || 'Not created'}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Company Key">{refundPayment?.companyKey ?? data.company_key ?? '—'}</Descriptions.Item>
                <Descriptions.Item label="Payment Mode">{refundPayment?.paymentMode || '—'}</Descriptions.Item>
                <Descriptions.Item label="Receiver">{refundPayment?.receiverName || '—'}</Descriptions.Item>
                <Descriptions.Item label="Paid By">{refundPayment?.paidByName || '—'}</Descriptions.Item>
                <Descriptions.Item label="Paid At">{refundPayment?.paidAt ? fmtDate(refundPayment.paidAt) : '—'}</Descriptions.Item>
                <Descriptions.Item label="Payment Narration" span={2}>{refundPayment?.narration || '—'}</Descriptions.Item>
              </Descriptions>
            )}

<Table<SalesCreditNoteLine>
              columns={columns}
              dataSource={data.lines}
              rowKey="credit_note_detail_id"
              size="small"
              pagination={false}
              bordered
            />
          </>
        )}
      </Spin>
    </Modal>
  );
};

export default SalesCreditNoteDetailsModal;