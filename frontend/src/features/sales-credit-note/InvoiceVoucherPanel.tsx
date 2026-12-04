import { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Descriptions, Spin, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { FileTextOutlined } from '@ant-design/icons';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  getCreditNoteInvoiceVoucher, InvoiceVoucher, InvoiceVoucherLine,
} from '../../lib/salesCreditNoteApi';

const { Text } = Typography;
const fmt = (n?: number | null) => formatCurrency(Number(n ?? 0));
const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');

interface Props {
  /** Pass an already-loaded voucher (Accounting modal)… */
  voucher?: InvoiceVoucher | null;
  /** …or an id and the panel fetches it (cashier drawer). */
  creditNoteId?: number;
  invoiceNo?: string | null;
}

/** Read-only reference: the Sales Invoice voucher a credit note is raised against. */
const InvoiceVoucherPanel: React.FC<Props> = ({ voucher, creditNoteId, invoiceNo }) => {
  const [fetched, setFetched] = useState<InvoiceVoucher | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (voucher !== undefined || !creditNoteId) return;
    setLoading(true);
    getCreditNoteInvoiceVoucher(creditNoteId)
      .then(setFetched)
      .catch(() => setError('Could not load the sales invoice voucher.'))
      .finally(() => setLoading(false));
  }, [voucher, creditNoteId]);

  const v = voucher !== undefined ? voucher : fetched;
  const lines = v?.lines ?? [];
  const totalDr = useMemo(() => lines.reduce((s, l) => s + Number(l.debit || 0), 0), [lines]);
  const totalCr = useMemo(() => lines.reduce((s, l) => s + Number(l.credit || 0), 0), [lines]);

  const columns: ColumnsType<InvoiceVoucherLine> = [
    { title: 'Sr.', width: 44, render: (_: any, __: any, i: number) => i + 1 },
    { title: 'Account', render: (_: any, l) => `${l.account_code ? l.account_code + ' - ' : ''}${l.account_name ?? '—'}` },
    { title: 'Debit', width: 130, align: 'right', render: (_: any, l) => (l.debit > 0 ? fmt(l.debit) : '') },
    { title: 'Credit', width: 130, align: 'right', render: (_: any, l) => (l.credit > 0 ? fmt(l.credit) : '') },
    { title: 'Description', render: (_: any, l) => l.description || '—' },
  ];

  if (loading) return <Spin />;
  if (error) return <Alert type="error" showIcon message={error} />;
  if (!v) return <Alert type="info" showIcon message="No sales invoice is linked to this credit note." />;
  if (!v.exists) {
    return <Alert type="warning" showIcon message={`Invoice ${invoiceNo ?? ''} has no accounting voucher yet.`} />;
  }

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, background: '#fafcff' }}>
      <Text strong style={{ fontSize: 13 }}><FileTextOutlined /> Sales Invoice Voucher (reference)</Text>
      <Descriptions size="small" bordered column={3} style={{ margin: '8px 0' }}>
        <Descriptions.Item label="Voucher No">
          <Text strong style={{ fontFamily: 'monospace' }}>{v.voucher_number ?? '—'}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Voucher Date">{fmtDate(v.voucher_date)}</Descriptions.Item>
        <Descriptions.Item label="Status">
          <Tag color={v.is_posted ? 'blue' : 'gold'}>{v.is_posted ? 'Posted' : 'Draft'}</Tag>
        </Descriptions.Item>
        {v.narration && <Descriptions.Item label="Narration" span={3}>{v.narration}</Descriptions.Item>}
      </Descriptions>
      <Table<InvoiceVoucherLine>
        size="small" bordered pagination={false} columns={columns}
        dataSource={lines} rowKey={(_, i) => String(i)}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={2}><Text strong>Total</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right"><Text strong>{fmt(totalDr)}</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right"><Text strong>{fmt(totalCr)}</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={3} />
          </Table.Summary.Row>
        )}
      />
    </div>
  );
};

export default InvoiceVoucherPanel;