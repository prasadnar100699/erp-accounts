import { Modal, Table, Typography, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';

const { Text, Paragraph, Title } = Typography;

type VoucherGuideRow = {
  key: string;
  prefix: string;
  type: string;
  description: string;
  category: 'Receipt' | 'Payment' | 'Contra' | 'Journal' | 'Sales' | 'Purchase' | 'Reversal';
};

const ROWS: VoucherGuideRow[] = [
  {
    key: 'BR',
    prefix: 'BR',
    type: 'Bank Receipt',
    description: 'Money received into a bank ledger (Dr Bank / Cr Party or Income).',
    category: 'Receipt',
  },
  {
    key: 'CR',
    prefix: 'CR',
    type: 'Cash Receipt',
    description: 'Money received in cash (Dr Cash / Cr Party or Income).',
    category: 'Receipt',
  },
  {
    key: 'BP',
    prefix: 'BP',
    type: 'Bank Payment',
    description: 'Payment made from a bank ledger (Dr Expense/Party / Cr Bank).',
    category: 'Payment',
  },
  {
    key: 'CP',
    prefix: 'CP',
    type: 'Cash Payment',
    description: 'Payment made in cash (Dr Expense/Party / Cr Cash).',
    category: 'Payment',
  },
  {
    key: 'CV',
    prefix: 'CV',
    type: 'Contra Voucher',
    description: 'Transfer between cash and bank (or bank to bank). Both sides are cash/bank ledgers.',
    category: 'Contra',
  },
  {
    key: 'JV',
    prefix: 'JV',
    type: 'Journal Voucher',
    description: 'General journal entry (adjustments, accruals, non-cash transfers).',
    category: 'Journal',
  },
  {
    key: 'SV',
    prefix: 'SV',
    type: 'Sales Voucher',
    description: 'Sales invoice posting (system-generated from sales).',
    category: 'Sales',
  },
  {
    key: 'CSH',
    prefix: 'CSH',
    type: 'Cash Sales',
    description: 'Cash sales voucher.',
    category: 'Sales',
  },
  {
    key: 'PV',
    prefix: 'PV',
    type: 'Purchase Voucher',
    description: 'Purchase invoice posting (system-generated from purchases).',
    category: 'Purchase',
  },
  {
    key: 'RV',
    prefix: 'RV',
    type: 'Reversal',
    description: 'Reversing entry of a posted voucher (Dr/Cr swapped).',
    category: 'Reversal',
  },
];

const categoryColor: Record<VoucherGuideRow['category'], string> = {
  Receipt: 'green',
  Payment: 'blue',
  Contra: 'purple',
  Journal: 'cyan',
  Sales: 'orange',
  Purchase: 'geekblue',
  Reversal: 'red',
};

const columns: ColumnsType<VoucherGuideRow> = [
  {
    title: 'Prefix',
    dataIndex: 'prefix',
    key: 'prefix',
    width: 90,
    render: (prefix: string) => (
      <Tag color="default" style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
        {prefix}
      </Tag>
    ),
  },
  {
    title: 'Voucher Type',
    dataIndex: 'type',
    key: 'type',
    width: 150,
    render: (type: string, row) => (
      <div>
        <div style={{ fontWeight: 600 }}>{type}</div>
        <Tag color={categoryColor[row.category]} style={{ fontSize: 10, marginTop: 2 }}>
          {row.category}
        </Tag>
      </div>
    ),
  },
  {
    title: 'Meaning',
    dataIndex: 'description',
    key: 'description',
    render: (text: string) => (
      <Text type="secondary" style={{ fontSize: 13 }}>
        {text}
      </Text>
    ),
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export function VoucherTypeGuideModal({ open, onClose }: Props) {
  return (
    <Modal
      title="Voucher Types & Number Prefixes"
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      destroyOnClose
    >
      <Paragraph type="secondary" style={{ marginBottom: 12 }}>
        Each voucher gets a number in the form{' '}
        <Text code strong>
          PREFIX-000001-YYYY
        </Text>{' '}
        (e.g. <Text code>BP-000042-2026</Text>). The prefix tells you the voucher type:
      </Paragraph>

      <Table<VoucherGuideRow>
        columns={columns}
        dataSource={ROWS}
        pagination={false}
        size="small"
        rowKey="key"
      />

      <div
        style={{
          marginTop: 16,
          padding: 12,
          background: '#f8fafc',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
        }}
      >
        <Title level={5} style={{ margin: '0 0 8px' }}>
          Quick reference
        </Title>
        <Text style={{ fontSize: 13 }}>
          <strong>BP</strong> = Bank Payment · <strong>CP</strong> = Cash Payment ·{' '}
          <strong>CV</strong> = Contra · <strong>BR</strong> = Bank Receipt ·{' '}
          <strong>CR</strong> = Cash Receipt · <strong>JV</strong> = Journal ·{' '}
          <strong>RV</strong> = Reversal · <strong>SV</strong> = Sales ·{' '}
          <strong>PV</strong> = Purchase
        </Text>
      </div>
    </Modal>
  );
}