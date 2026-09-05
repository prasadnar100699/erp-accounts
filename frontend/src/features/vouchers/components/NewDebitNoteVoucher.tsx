// src/features/general-ledger/vouchers/NewDebitNoteVoucher.tsx

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Form,
  DatePicker,
  Select,
  Input,
  InputNumber,
  Button,
  Space,
  Typography,
  message,
  Spin,
  Alert,
  Table,
  Checkbox,
  Tag,
  Segmented,
  Badge,
} from 'antd';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import dayjs from 'dayjs';
import {
  ArrowRightOutlined,
  InfoCircleOutlined,
  ShoppingOutlined,
  DollarOutlined,
  FileTextOutlined,
  SearchOutlined,
  InboxOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';

const { Text } = Typography;
const { Option } = Select;
const { TextArea } = Input;

// ─── Types ────────────────────────────────────────────────────────────────────

type TransactionMode = 'FINANCIAL' | 'INVENTORY';

interface CompanyProfile {
  company_key: number;
  default_currency: string;
}

interface CurrencyMaster {
  currency_key: number;
  currency_code: string;
  currency_name: string;
  symbol?: string;
}

interface Supplier {
  id: number;
  name: string;
}

interface SupplierInvoice {
  id: number;
  invoice_number: string;
  invoice_date: string;
  currency_code?: string;
  currency_symbol?: string;
  total_amount: number;
  outstanding_amount: number;
}

interface RawInvoice {
  invoice_id: number;
  invoice_number: string;
  invoice_date: string;
  currency_code?: string;
  currency_symbol?: string;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  payment_status: string;
}

interface RawInvoiceItem {
  invoice_item_id: number;
  product_key: number;
  product_name: string;
  brand_name?: string;
  composition_names?: string;
  inv_qty: number;
  balance_qty: number;
  unit_price: number;
  amount: number;
  tax_per?: number;
  tax_amount?: number;
  net_amount?: number;
  batch_name?: string;
  serial_name?: string;
  expiry_date?: string;
  manufacturing_date?: string;
  current_stock_qty?: number;
  warehouse_name?: string;
}

interface CompanyBank {
  bank_key: number;
  bank_id: number;
  bank_name: string;
  account_number: string;
  account_holder: string;
  branch?: string;
  swift_code?: string;
  iban_code?: string;
  currency_code?: string;
  ledger_account_id?: number;
  ledger_name?: string;
}

/**
 * AdjustmentRow:
 * - `outstanding_amount`  → display-only, NEVER mutated
 * - `adjust_amount`       → what the user enters; drives Note Amount
 */
interface AdjustmentRow extends SupplierInvoice {
  selected: boolean;
  adjust_amount: number;
}

interface InventoryItem {
  _key: string;
  item_id: number | null;
  invoice_item_id: number;
  item_name: string;
  brand_name?: string;
  composition_names?: string;
  quantity: number;
  max_qty: number;
  rate: number;
  tax_per?: number;
  amount: number;
  batch_name?: string;
  serial_name?: string;
  expiry_date?: string;
  manufacturing_date?: string;
  warehouse_name?: string;
}

interface DebitNoteFormValues {
  date: dayjs.Dayjs;
  postingDate: dayjs.Dayjs;
  supplierId: number;
  currency: string;
  fxRate: number;
  amount: number;
  taxCode?: string;
  taxAmount: number;
  totalAmount: number;
  referenceType: 'INVOICE' | 'ON_ACCOUNT';
  remarks: string;
  selectedInvoiceId?: number;
}

interface NewDebitNoteVoucherProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TAX_CODES = [
  { code: 'GST5',   label: 'GST @ 5%',  rate: 0.05 },
  { code: 'GST12',  label: 'GST @ 12%', rate: 0.12 },
  { code: 'GST18',  label: 'GST @ 18%', rate: 0.18 },
  { code: 'GST28',  label: 'GST @ 28%', rate: 0.28 },
  { code: 'EXEMPT', label: 'Exempt',    rate: 0    },
];

// ─── Global Styles (injected once) ───────────────────────────────────────────

const GLOBAL_STYLES = `
  /* Hover effect on inventory item table rows */
  .debit-note-item-table .ant-table-tbody > tr:hover > td {
    background: #e8f4ff !important;
    transition: background 0.15s ease;
  }

  /* Hover effect on adjustment table rows */
  .debit-note-adj-table .ant-table-tbody > tr:hover > td {
    background: #fff7e6 !important;
    transition: background 0.15s ease;
  }

  /* Selected row highlight in adjustment table */
  .debit-note-adj-table .ant-table-row-selected > td {
    background: #fffbe6 !important;
  }

  /* Sticky summary row at bottom of item table */
  .debit-note-item-table .ant-table-summary {
    position: sticky;
    bottom: 0;
    z-index: 2;
    background: #f0f5ff;
    box-shadow: 0 -2px 6px rgba(0,0,0,0.06);
  }

  /* Compact table cells for item table */
  .debit-note-item-table .ant-table-thead > tr > th,
  .debit-note-item-table .ant-table-tbody > tr > td {
    padding: 6px 8px !important;
    font-size: 12.5px;
  }

  /* Compact table cells for adjustment table */
  .debit-note-adj-table .ant-table-thead > tr > th,
  .debit-note-adj-table .ant-table-tbody > tr > td {
    padding: 6px 8px !important;
    font-size: 12.5px;
  }
`;

/** Inject styles once on module load */
if (typeof document !== 'undefined') {
  const styleId = 'debit-note-voucher-styles';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = GLOBAL_STYLES;
    document.head.appendChild(style);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmt = (value: number | undefined | null, currency?: string) => {
  const num = Number(value) || 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: currency ? 'currency' : 'decimal',
      currency: currency || undefined,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return Number(num).toFixed(2);
  }
};

const mapInvoice = (inv: RawInvoice): SupplierInvoice => ({
  id: inv.invoice_id,
  invoice_number: inv.invoice_number,
  invoice_date: inv.invoice_date,
  currency_code: inv.currency_code,
  currency_symbol: inv.currency_symbol,
  total_amount: Number(inv.total_amount) || 0,
  outstanding_amount: Number(inv.outstanding_amount) || 0,
});

const mapInvoiceItem = (item: RawInvoiceItem): InventoryItem => ({
  _key: String(item.invoice_item_id),
  item_id: item.product_key,
  invoice_item_id: item.invoice_item_id,
  item_name: item.product_name,
  brand_name: item.brand_name,
  composition_names: item.composition_names,
  quantity: 0,
  max_qty: item.balance_qty,
  rate: item.unit_price,
  tax_per: item.tax_per || 0,
  amount: 0,
  batch_name: item.batch_name,
  serial_name: item.serial_name,
  expiry_date: item.expiry_date,
  manufacturing_date: item.manufacturing_date,
  warehouse_name: item.warehouse_name,
});

// ─── LedgerPreview ────────────────────────────────────────────────────────────

interface LedgerPreviewProps {
  supplierName: string;
  adjustAmount: number;
  taxAmount: number;
  currency?: string;
}

const LedgerPreview: React.FC<LedgerPreviewProps> = ({
  supplierName,
  adjustAmount,
  taxAmount,
}) => {
  const fmtINR = (v: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(v);

  const totalGL = parseFloat((adjustAmount + taxAmount).toFixed(2));

  return (
    <div
      style={{
        padding: '12px 16px',
        background: '#f0f5ff',
        borderRadius: 6,
        fontSize: 13,
        border: '1px solid #d6e4ff',
      }}
    >
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
        <InfoCircleOutlined style={{ marginRight: 4 }} />
        Accounting Impact Preview (GL posting based on Debit Note Amount)
      </Text>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #d6e4ff' }}>
            <th style={{ textAlign: 'left', padding: '4px 0', fontWeight: 600 }}>Account</th>
            <th style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>Debit</th>
            <th style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>Credit</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ padding: '4px 0' }}>{supplierName} (AP)</td>
            <td style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>
              {fmtINR(totalGL)}
            </td>
            <td style={{ textAlign: 'right', padding: '4px 0' }}>—</td>
          </tr>
          <tr>
            <td style={{ padding: '4px 0' }}>Purchase Return A/c</td>
            <td style={{ textAlign: 'right', padding: '4px 0' }}>—</td>
            <td style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>
              {fmtINR(adjustAmount)}
            </td>
          </tr>
          {taxAmount > 0 && (
            <tr>
              <td style={{ padding: '4px 0' }}>Input Tax (Reversal)</td>
              <td style={{ textAlign: 'right' }}>—</td>
              <td style={{ textAlign: 'right' }}>{fmtINR(taxAmount)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

// ─── AdjustmentTable ──────────────────────────────────────────────────────────

interface AdjustmentTableProps {
  rows: AdjustmentRow[];
  onToggleRow: (id: number, checked: boolean) => void;
  onAdjustChange: (id: number, value: number) => void;
}

const AdjustmentTable: React.FC<AdjustmentTableProps> = ({
  rows,
  onToggleRow,
  onAdjustChange,
}) => {
  const columns = [
    {
      title: '',
      dataIndex: 'selected',
      width: 36,
      render: (_: any, record: AdjustmentRow) => (
        <Checkbox
          checked={record.selected}
          onChange={(e) => onToggleRow(record.id, e.target.checked)}
        />
      ),
    },
    {
      title: 'Invoice No.',
      dataIndex: 'invoice_number',
      render: (val: string) => <Text strong>{val}</Text>,
    },
    {
      title: 'Date',
      dataIndex: 'invoice_date',
      render: (val: string) => dayjs(val).format('DD-MMM-YY'),
    },
    {
      title: 'Total Amount',
      dataIndex: 'total_amount',
      align: 'right' as const,
      render: (val: number, record: AdjustmentRow) => (
        <Text>{fmt(val, record.currency_code)}</Text>
      ),
    },
    {
      title: 'Requested to Pay',
      dataIndex: 'outstanding_amount',
      align: 'right' as const,
      render: (val: number, record: AdjustmentRow) => (
        <Tag color={(Number(val) || 0) > 0 ? 'orange' : 'green'}>
          {fmt(Number(val) || 0, record.currency_code)}
        </Tag>
      ),
    },
    {
      title: 'Adjust Amount (Note Amount)',
      dataIndex: 'adjust_amount',
      align: 'right' as const,
      width: 220,
      render: (val: number, record: AdjustmentRow) => (
        <InputNumber
          size="small"
          style={{ width: '100%' }}
          value={record.selected ? val : undefined}
          disabled={!record.selected}
          min={0}
          precision={2}
          formatter={(v) => (v ? ` ${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '')}
          parser={(v) => v!.replace(/\s?|(,*)/g, '')}
          onChange={(newVal) => onAdjustChange(record.id, newVal ?? 0)}
          placeholder="Enter adjust amount"
        />
      ),
    },
  ];

  return (
    <div style={{ marginBottom: 12 }}>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 8, fontSize: 12 }}
        message={
          <span>
            <b>Note:</b> Invoice <b>Requested to Pay</b> amounts are shown for reference only
            and will <b>not</b> be reduced by this Debit Note. Enter the <b>Adjust Amount</b>{' '}
            to set the Debit Note value.
          </span>
        }
      />
      <Table
        className="debit-note-adj-table"
        size="small"
        columns={columns}
        dataSource={rows}
        rowKey="id"
        pagination={false}
        rowClassName={(r) => (r.selected ? 'ant-table-row-selected' : '')}
      />
    </div>
  );
};

// ─── ItemTable ────────────────────────────────────────────────────────────────

interface ItemTableProps {
  items: InventoryItem[];
  onItemChange: (key: string, field: keyof InventoryItem, value: any) => void;
  onAddRow: () => void;
  onRemoveRow: (key: string) => void;
  currency?: string;
  /** Pre-filtered items passed from parent for display */
  filteredItems?: InventoryItem[];
}

const ItemTable: React.FC<ItemTableProps> = ({
  items,
  onItemChange,
  currency,
  filteredItems,
}) => {
  const displayItems = filteredItems ?? items;

  const columns = [
    {
      title: 'Item / Product',
      dataIndex: 'item_name',
      width: '20%',
      render: (_: any, record: InventoryItem) => (
        <div>
          <Text strong style={{ fontSize: 12 }}>{record.item_name}</Text>
          {record.brand_name && <div style={{ fontSize: '11px', color: '#555' }}>{record.brand_name}</div>}
          {record.composition_names && (
            <div style={{ fontSize: '10px', color: '#888', lineHeight: 1.3 }}>{record.composition_names}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Batch No.',
      dataIndex: 'batch_name',
      width: '12%',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v || '-'}</Text>,
    },
    {
      title: 'Mfg Date',
      dataIndex: 'manufacturing_date',
      width: '11%',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v ? dayjs(v).format('DD/MM/YYYY') : '-'}</Text>,
    },
    {
      title: 'Exp. Date',
      dataIndex: 'expiry_date',
      width: '11%',
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v ? dayjs(v).format('DD/MM/YYYY') : '-'}</Text>,
    },
    {
      title: 'Bal.',
      dataIndex: 'max_qty',
      width: '7%',
      align: 'right' as const,
      render: (val: number) => <Text type="secondary" style={{ fontSize: 12 }}>{val}</Text>,
    },
    {
      title: 'Ret. Qty',
      dataIndex: 'quantity',
      width: '9%',
      render: (_: any, record: InventoryItem) => (
        <InputNumber
          size="small"
          style={{ width: '100%', fontSize: 12 }}
          min={0}
          max={record.max_qty}
          precision={3}
          value={record.quantity}
          onChange={(val) => {
            const qty = val ?? 0;
            if (qty > record.max_qty) {
              message.error('Return quantity cannot exceed balance quantity');
              return;
            }
            onItemChange(record._key, 'quantity', qty);
          }}
        />
      ),
    },
    {
      title: 'Rate',
      dataIndex: 'rate',
      width: '8%',
      render: (_: any, record: InventoryItem) => (
        <Text strong style={{ fontSize: 12 }}>{record.rate ? record.rate.toFixed(2) : '0.00'}</Text>
      ),
    },
    {
      title: 'Tax %',
      dataIndex: 'tax_per',
      width: '7%',
      render: (tax: number) => <Text style={{ fontSize: 12 }}>{tax ? tax.toFixed(2) : '0.00'}%</Text>,
    },
    {
      title: 'Tax Amt',
      key: 'tax_amount',
      width: '9%',
      align: 'right' as const,
      render: (_: any, record: InventoryItem) => {
        const taxAmt = (record.amount || 0) * ((record.tax_per || 0) / 100);
        return <Text style={{ fontSize: 12, color: '#faad14' }}>{fmt(taxAmt, currency)}</Text>;
      },
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      align: 'right' as const,
      width: '11%',
      render: (_: any, record: InventoryItem) => (
        <Text strong style={{ color: '#1677ff', fontSize: 12 }}>
          {fmt(record.amount, currency)}
        </Text>
      ),
    },
  ];

  const totalItemsAmount = items.reduce((sum, it) => sum + (it.amount || 0), 0);

  return (
    <Table
      className="debit-note-item-table"
      size="small"
      columns={columns}
      dataSource={displayItems}
      rowKey="_key"
      pagination={false}
      scroll={{ x: 900, y: 280 }}
      style={{ marginBottom: 0 }}
      summary={() => (
        <Table.Summary fixed="bottom">
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={9}>
              <Text strong style={{ fontSize: 12 }}>Total (Items)</Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={9} align="right">
              <Text strong style={{ color: '#1677ff', fontSize: 13 }}>
                {fmt(totalItemsAmount, currency)}
              </Text>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        </Table.Summary>
      )}
    />
  );
};

// ─── ItemDetailsBox ──────────────────────────────────────────────────────────

interface ItemDetailsBoxProps {
  items: InventoryItem[];
  onItemChange: (key: string, field: keyof InventoryItem, value: any) => void;
  onAddRow: () => void;
  onRemoveRow: (key: string) => void;
  currency?: string;
  loading?: boolean;
}

const ItemDetailsBox: React.FC<ItemDetailsBoxProps> = ({
  items,
  onItemChange,
  onAddRow,
  onRemoveRow,
  currency,
  loading = false,
}) => {
  const [searchText, setSearchText] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.item_name.toLowerCase().includes(q) ||
        (it.brand_name || '').toLowerCase().includes(q) ||
        (it.batch_name || '').toLowerCase().includes(q) ||
        (it.composition_names || '').toLowerCase().includes(q)
    );
  }, [items, searchText]);

  useEffect(() => {
    setSearchText('');
  }, [items.length]);

  return (
    <div
      style={{
        border: '1px solid #d9e8ff',
        borderRadius: 8,
        background: '#f8faff',
        marginBottom: 12,
        overflow: 'hidden',
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          borderBottom: '1px solid #d9e8ff',
          background: '#edf3ff',
        }}
      >
        <Space size={8} align="center">
          <ShoppingOutlined style={{ color: '#1677ff', fontSize: 14 }} />
          <Text strong style={{ fontSize: 13, color: '#1d3557' }}>
            Item Details
          </Text>
          <Text type="secondary" style={{ fontSize: 11 }}>(Batch-wise Return)</Text>
          <Badge
            count={items.length}
            showZero
            style={{
              backgroundColor: items.length > 0 ? '#1677ff' : '#bfbfbf',
              fontSize: 10,
              lineHeight: '16px',
              height: 16,
              minWidth: 16,
            }}
            title={`${items.length} item${items.length !== 1 ? 's' : ''} loaded`}
          />
          {items.length > 0 && (
            <Text type="secondary" style={{ fontSize: 11 }}>
              {items.length} item{items.length !== 1 ? 's' : ''} loaded
            </Text>
          )}
        </Space>

        {items.length > 0 && (
          <Input
            size="small"
            prefix={<SearchOutlined style={{ color: '#8c8c8c', fontSize: 12 }} />}
            placeholder="Filter by name, brand, or batch…"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            allowClear
            style={{ width: 240, fontSize: 12 }}
          />
        )}
      </div>

      {/* ── Content ── */}
      <Spin spinning={loading} tip="Loading invoice items...">
        {items.length === 0 && !loading ? (
          <div
            style={{
              padding: '32px 0',
              textAlign: 'center',
              color: '#bfbfbf',
            }}
          >
            <InboxOutlined style={{ fontSize: 32, marginBottom: 8, display: 'block' }} />
            <Text type="secondary" style={{ fontSize: 13 }}>
              Select an invoice above to load its line items.
            </Text>
          </div>
        ) : (
          <div
            style={{
              maxHeight: 420,
              overflowY: 'hidden',
            }}
          >
            {filteredItems.length === 0 && searchText ? (
              <div style={{ padding: '20px', textAlign: 'center' }}>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  No items match "{searchText}". Clear the filter to see all items.
                </Text>
              </div>
            ) : (
              <ItemTable
                items={items}
                filteredItems={filteredItems}
                onItemChange={onItemChange}
                onAddRow={onAddRow}
                onRemoveRow={onRemoveRow}
                currency={currency}
              />
            )}
          </div>
        )}
      </Spin>
    </div>
  );
};

// ─── InvoiceSummaryBadge ──────────────────────────────────────────────────────

interface InvoiceSummaryBadgeProps {
  invoice: SupplierInvoice;
}

const InvoiceSummaryBadge: React.FC<InvoiceSummaryBadgeProps> = ({ invoice }) => (
  <div
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 12,
      padding: '4px 10px',
      background: '#f6ffed',
      border: '1px solid #b7eb8f',
      borderRadius: 4,
      fontSize: 12,
      marginTop: 4,
    }}
  >
    <span>
      <FileTextOutlined style={{ color: '#52c41a', marginRight: 4 }} />
      <Text strong style={{ fontSize: 12 }}>{invoice.invoice_number}</Text>
    </span>
    <Text type="secondary" style={{ fontSize: 12 }}>
      {dayjs(invoice.invoice_date).format('DD-MMM-YYYY')}
    </Text>
    <span>
      <Text type="secondary" style={{ fontSize: 12 }}>Total: </Text>
      <Text strong style={{ fontSize: 12 }}>
        {fmt(invoice.total_amount, invoice.currency_code)}
      </Text>
    </span>
    <span>
      <Text type="secondary" style={{ fontSize: 12 }}>Requested to Pay: </Text>
      <Text strong style={{ fontSize: 12, color: '#fa8c16' }}>
        {fmt(Number(invoice.outstanding_amount) || 0, invoice.currency_code)}
      </Text>
    </span>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

const NewDebitNoteVoucher: React.FC<NewDebitNoteVoucherProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [form] = Form.useForm<DebitNoteFormValues>();
  const { user } = useAuth();
  const fiscalPeriodId = Number(
    localStorage.getItem('current_fiscal_period_id')
  );
const companyKey = user?.company?.company_key;
  const [transactionMode, setTransactionMode] = useState<TransactionMode>('FINANCIAL');
  const [inventoryItems, setInventoryItems]   = useState<InventoryItem[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [itemsLoading, setItemsLoading]       = useState(false);
  const [adjustmentRows, setAdjustmentRows]   = useState<AdjustmentRow[]>([]);

  // ── NEW: Description & Bank state ─────────────────────────────────────────
  const [description, setDescription]       = useState<string>('');
  const [selectedBankKey, setSelectedBankKey] = useState<number | null>(null);

  // Watched fields
  const supplierId    = Form.useWatch('supplierId',    form);
  const currency      = Form.useWatch('currency',      form);
  const taxCode       = Form.useWatch('taxCode',       form);
  const referenceType = Form.useWatch('referenceType', form);
  const date          = Form.useWatch('date',          form);

  // ── Company profile ───────────────────────────────────────────────────────

  const { data: companyProfile } = useQuery<CompanyProfile>({
    queryKey: ['company-profile'],
    queryFn: async () => {
      const res = await api.get('/company/profile');
      return res.data;
    },
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });

  const baseCurrency = companyProfile?.default_currency || '';

  // ── Currency master ───────────────────────────────────────────────────────

  const { data: currencies = [] } = useQuery<CurrencyMaster[]>({
    queryKey: ['currencies'],
    queryFn: async () => {
      const res = await api.get('/currencies');
      return res.data;
    },
    enabled: open,
    staleTime: 60 * 60 * 1000,
  });

  // ── NEW: Company bank accounts ────────────────────────────────────────────

  const { data: companyBanks = [] } = useQuery<CompanyBank[]>({
    queryKey: ['debit-note-banks'],
    queryFn: () => api.get('/ap/notes/debit-note/banks-with-ledger').then(r => r.data),
    enabled: open,
  });

  // ── Derived values ────────────────────────────────────────────────────────

  const isMultiCurrency =
    Boolean(currency) &&
    Boolean(baseCurrency) &&
    currency !== baseCurrency;

  const voucherNumber = useMemo(() => {
    if (!date) return 'Auto-generated (DN/YYYY/XXXX)';
    return `DN/${dayjs(date).format('YYYY')}/XXXX`;
  }, [date]);

  const taxRate = useMemo(
    () => TAX_CODES.find((t) => t.code === taxCode)?.rate ?? 0,
    [taxCode]
  );

  const inventoryBaseAmount = useMemo(
    () => inventoryItems.reduce((sum, it) => sum + (it.amount || 0), 0),
    [inventoryItems]
  );

  const inventoryTaxAmount = useMemo(() => {
    return inventoryItems.reduce((sum, it) => {
      const taxPer = it.tax_per || 0;
      return sum + ((it.amount || 0) * taxPer) / 100;
    }, 0);
  }, [inventoryItems]);

  const inventoryTotalAmount = useMemo(() => {
    return inventoryBaseAmount + inventoryTaxAmount;
  }, [inventoryBaseAmount, inventoryTaxAmount]);

  const adjustAmount = useMemo(() => {
    if (transactionMode === 'INVENTORY') return inventoryBaseAmount;
    const selectedRow = adjustmentRows.find((r) => r.selected);
    return selectedRow ? selectedRow.adjust_amount : (form.getFieldValue('amount') || 0);
  }, [transactionMode, inventoryBaseAmount, adjustmentRows, form]);

  const taxAmount = useMemo(() => {
    if (transactionMode === 'INVENTORY') {
      return parseFloat(inventoryTaxAmount.toFixed(2));
    }
    return adjustAmount && taxRate
      ? parseFloat((adjustAmount * taxRate).toFixed(2))
      : 0;
  }, [transactionMode, inventoryTaxAmount, adjustAmount, taxRate]);

  const totalAmount = useMemo(() => {
    if (transactionMode === 'INVENTORY') {
      return parseFloat(inventoryTotalAmount.toFixed(2));
    }
    return adjustAmount
      ? parseFloat((adjustAmount + taxAmount).toFixed(2))
      : 0;
  }, [transactionMode, inventoryTotalAmount, adjustAmount, taxAmount]);

  // Sync calculated fields into form whenever they change
  useEffect(() => {
    form.setFieldsValue({
      amount:      adjustAmount,
      taxAmount,
      totalAmount,
    });
  }, [adjustAmount, taxAmount, totalAmount, form]);

  // Force referenceType = INVOICE in INVENTORY mode
  useEffect(() => {
    if (transactionMode === 'INVENTORY') {
      form.setFieldsValue({ referenceType: 'INVOICE' });
    }
  }, [transactionMode, form]);

  // Sync base currency into form on first load
  useEffect(() => {
    if (baseCurrency && !form.getFieldValue('currency')) {
      form.setFieldsValue({ currency: baseCurrency });
    }
  }, [baseCurrency, form]);

  // ── Supplier query ────────────────────────────────────────────────────────

  const { data: suppliers = [], isLoading: suppliersLoading } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: async () => {
      const res = await api.get('/ap/notes/suppliers');
      return res.data;
    },
    enabled: open,
    retry: false,
  });

  // ── Invoice query ─────────────────────────────────────────────────────────

  const { data: invoices = [], isLoading: invoicesLoading } = useQuery<SupplierInvoice[]>({
    queryKey: ['supplier-invoices', supplierId],
    queryFn: async () => {
      if (!supplierId) return [];
      const res = await api.get(`/ap/notes/suppliers/${supplierId}/invoices`);
      return (res.data as RawInvoice[]).map(mapInvoice);
    },
    enabled: Boolean(supplierId) && referenceType === 'INVOICE',
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // Build adjustment rows from fetched invoices (preserve existing user input)
  useEffect(() => {
    if (!invoices.length) return;
    setAdjustmentRows((prev) =>
      invoices.map((inv) => {
        const existing = prev.find((p) => p.id === inv.id);
        return (
          existing || {
            ...inv,
            outstanding_amount: Number(inv.outstanding_amount) || 0,
            selected: false,
            adjust_amount: 0,
          }
        );
      })
    );
  }, [invoices]);

  // Reset when supplier changes
  useEffect(() => {
    if (!supplierId) return;
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    setInventoryItems([]);
    setSelectedInvoiceId(null);
    setAdjustmentRows([]);
    form.setFieldsValue({
      currency:          baseCurrency || undefined,
      remarks:           `Debit note issued to ${sup.name}`,
      selectedInvoiceId: undefined,
      amount:            undefined,
      taxAmount:         0,
      totalAmount:       0,
    });
  }, [supplierId, suppliers, form, baseCurrency]);

  // ── Invoice items fetch ───────────────────────────────────────────────────

  const fetchInvoiceItems = async (invoiceId: number) => {
    if (invoiceId === selectedInvoiceId) return;
    try {
      setItemsLoading(true);
      const res = await api.get(`/ap/notes/invoices/${invoiceId}/items`);
      const mapped = (res.data as RawInvoiceItem[]).map(mapInvoiceItem);
      setInventoryItems(mapped);
      setSelectedInvoiceId(invoiceId);
    } catch (err: any) {
      message.error(err.response?.data?.detail || 'Failed to load invoice items');
    } finally {
      setItemsLoading(false);
    }
  };

  const handleInvoiceSelect = (invoiceId: number) => {
    const invoice = invoices.find((inv) => inv.id === invoiceId);
    if (!invoice) return;

    if (invoice.currency_code) {
      form.setFieldsValue({ currency: invoice.currency_code });
    }

    setAdjustmentRows([
      {
        ...invoice,
        outstanding_amount: Number(invoice.outstanding_amount) || 0,
        selected: true,
        adjust_amount: 0,
      },
    ]);

    fetchInvoiceItems(invoiceId);
  };

  // ── Item handlers ─────────────────────────────────────────────────────────

  const handleItemChange = (key: string, field: keyof InventoryItem, value: any) => {
    setInventoryItems((prev) =>
      prev.map((item) => {
        if (item._key !== key) return item;

        const updated = { ...item, [field]: value };

        if (field === 'quantity') {
          updated.amount = parseFloat(
            ((updated.quantity || 0) * (updated.rate || 0)).toFixed(2)
          );
        }

        return updated;
      })
    );
  };

  const handleAddItemRow    = () => {};
  const handleRemoveItemRow = (_key: string) => {};

  // ── Adjustment handlers ───────────────────────────────────────────────────

  const handleToggleRow = (id: number, checked: boolean) => {
    if (transactionMode === 'INVENTORY') {
      setAdjustmentRows((prev) =>
        prev.map((r) => ({
          ...r,
          selected: r.id === id ? checked : false,
          adjust_amount: r.id === id && checked ? 0 : 0,
        }))
      );
      if (checked) {
        fetchInvoiceItems(id);
      } else {
        setInventoryItems([]);
        setSelectedInvoiceId(null);
      }
    } else {
      setAdjustmentRows((prev) =>
        prev.map((r) => ({
          ...r,
          selected: r.id === id ? checked : r.selected,
          adjust_amount: r.id === id && !checked ? 0 : r.adjust_amount,
        }))
      );

      if (checked) fetchInvoiceItems(id);
    }
  };

  const handleAdjustChange = (id: number, value: number) => {
    setAdjustmentRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const newAdjust = Math.max(0, value);
        return { ...r, adjust_amount: newAdjust, selected: true };
      })
    );
  };

  // ── Ledger preview data ───────────────────────────────────────────────────

  const selectedSupplierName = suppliers.find((s) => s.id === supplierId)?.name;

  const ledgerPreviewData = useMemo(() => {
    if (!adjustAmount || !selectedSupplierName) return null;
    return {
      supplierName: selectedSupplierName,
      adjustAmount,
      taxAmount,
    };
  }, [adjustAmount, selectedSupplierName, taxAmount]);

  // ── Selected invoice object ───────────────────────────────────────────────

  const selectedInvoice = useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) ?? null,
    [invoices, selectedInvoiceId]
  );

  const showInvoiceDropdown =
    transactionMode === 'INVENTORY' ||
    (transactionMode === 'FINANCIAL' && referenceType === 'INVOICE');

  // ── Mutation ──────────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: async (values: DebitNoteFormValues & { isDraft: boolean }) => {
      const selectedRows = adjustmentRows.filter((r) => r.selected);

      const selectedAdjustments = selectedRows.map((r) => ({
        invoice_id:      r.id,
        adjusted_amount: Number(r.adjust_amount) || 0,
      }));

      const payload = {

        status: values.isDraft ? 'DRAFT' : 'POSTED',

        company_key:          companyKey,
        fiscal_period_id:     fiscalPeriodId,
        note_type:            'DEBIT',
        transaction_mode:     transactionMode,
        supplier_id:          values.supplierId,

        reference_type:       values.referenceType,

        reference_invoice_id:
          values.referenceType === 'INVOICE'
            ? selectedInvoiceId
            : null,

        description: description.trim(),

        bank_key: selectedBankKey || null,

        amount: adjustAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,

        currency: values.currency,

        fx_rate: isMultiCurrency ? values.fxRate : 1,

        base_amount: adjustAmount,

        document_date: values.date.format('YYYY-MM-DD'),

        posting_date:
          values.isDraft
            ? null
            : values.postingDate.format('YYYY-MM-DD'),

        remarks: values.remarks,

        adjustments:
          values.referenceType === 'INVOICE'
            ? selectedAdjustments
            : [],

        items:
          transactionMode === 'INVENTORY'
            ? inventoryItems
                .filter((it) => it.item_id && it.quantity > 0)
                .map((item) => ({
                  item_id: item.item_id,
                  quantity: item.quantity,
                  rate: item.rate,
                  amount: item.amount,
                  invoice_item_id: Number(item._key),
                }))
            : [],
      };

      console.log('🚀 Debit Note Payload:', JSON.stringify(payload, null, 2));
      const res = await api.post('/ap/notes/', payload);
      return res.data;
    },
    onSuccess: (data) => {
      message.success(`Debit Note posted successfully – ${data.voucher_number}`);
      handleClose();
      onSuccess?.();
    },
    onError: (err: any) => {
      message.error(err.response?.data?.detail || 'Failed to create Debit Note');
    },
  });

  // ── Submit handler ────────────────────────────────────────────────────────

  const handleSubmit = (isDraft: boolean) => {
    form
      .validateFields()
      .then((values) => {
        if (!fiscalPeriodId) {
          message.error('Please select fiscal period');
          return;
        }

        if (!companyKey) {
          message.error('Company context missing');
          return;
        }
        if (transactionMode === 'FINANCIAL') {
          if (!adjustAmount || adjustAmount <= 0) {
            message.error(
              'Enter an Adjust Amount in the invoice table (or a Base Amount) greater than 0.'
            );
            return;
          }
        } else {
          if (!selectedInvoiceId) {
            message.error('Please select an invoice to load items.');
            return;
          }
          const validItems = inventoryItems.filter((it) => it.item_id && it.quantity > 0);
          if (validItems.length === 0) {
            message.error('Please enter a return quantity for at least one item.');
            return;
          }
          if (inventoryBaseAmount <= 0) {
            message.error('Total item amount must be greater than 0.');
            return;
          }
          if (inventoryItems.some((it) => it.quantity > it.max_qty)) {
            message.error('Return quantity cannot exceed balance quantity for one or more items.');
            return;
          }
        }

        if (values.referenceType === 'INVOICE') {
          const selectedRows = adjustmentRows.filter((r) => r.selected);
          if (selectedRows.length === 0) {
            message.warning('Please select at least one invoice to adjust against.');
            return;
          }
          if (transactionMode === 'FINANCIAL') {
            const totalAdjust = selectedRows.reduce(
              (sum, r) => sum + Number(r.adjust_amount || 0),
              0
            );
            if (totalAdjust <= 0) {
              message.error('Adjustment amount must be greater than 0.');
              return;
            }
          }
        }

        if (transactionMode === 'INVENTORY' && values.referenceType !== 'INVOICE') {
          message.error('Purchase Return (Inventory) mode requires linking to an invoice.');
          return;
        }

        // Validate description
        if (!description.trim()) {
          message.error('Description is required.');
          return;
        }

        createMutation.mutate({ ...values, isDraft });
      })
      .catch(() => {});
  };

  // ── Reset on close ────────────────────────────────────────────────────────

  const handleClose = () => {
    form.resetFields();
    setDescription('');
    setSelectedBankKey(null);
    setAdjustmentRows([]);
    setInventoryItems([]);
    setSelectedInvoiceId(null);
    setTransactionMode('FINANCIAL');
    onClose();
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const isLoading = createMutation.isPending;

  return (
    <Modal
      title={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>
            Supplier / Purchase Debit Note Voucher
          </span>
          <span style={{ fontWeight: 400, color: '#888', fontSize: 12, marginRight: 32 }}>
            Voucher Type: <b style={{ color: '#555' }}>Debit Note</b>
          </span>
        </div>
      }
      open={open}
      onCancel={handleClose}
      width={1160}
      centered
      destroyOnHidden
      maskClosable={false}
      keyboard
      styles={{
        body: {
          padding: '16px 20px',
          maxHeight: 'calc(90vh - 110px)',
          overflowY: 'auto',
          overflowX: 'hidden',
        },
        header: {
          padding: '12px 20px',
          borderBottom: '1px solid #f0f0f0',
        },
        footer: {
          padding: '10px 20px',
          borderTop: '1px solid #f0f0f0',
        },
      }}
      footer={
        <Space>
          <Button onClick={handleClose} disabled={isLoading}>
            Cancel (Esc)
          </Button>
          <Button onClick={() => handleSubmit(true)} loading={isLoading}>
            Save Draft
          </Button>
          <Button
            type="primary"
            icon={<ArrowRightOutlined />}
            onClick={() => handleSubmit(false)}
            loading={isLoading}
          >
            Post
          </Button>
        </Space>
      }
    >
      <Spin spinning={suppliersLoading} tip="Loading suppliers...">
        <Form
          form={form}
          layout="vertical"
          size="middle"
          initialValues={{
            date:          dayjs(),
            postingDate:   dayjs(),
            currency:      baseCurrency || undefined,
            fxRate:        1,
            referenceType: 'INVOICE',
            taxAmount:     0,
            totalAmount:   0,
          }}
          style={{ marginBottom: -8 }}
        >

          {/* ── 1. HEADER ROW ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 12,
              marginBottom: 8,
            }}
          >
            <Form.Item label="Voucher Type" style={{ marginBottom: 4 }}>
              <Input value="Debit Note" disabled />
            </Form.Item>
            <Form.Item label="Voucher No." style={{ marginBottom: 4 }}>
              <Input value={voucherNumber} disabled />
            </Form.Item>
            <Form.Item
              name="date"
              label="Document Date"
              rules={[{ required: true, message: 'Required' }]}
              style={{ marginBottom: 4 }}
            >
              <DatePicker format="DD-MMM-YYYY" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="postingDate"
              label="Posting Date"
              rules={[{ required: true, message: 'Required' }]}
              style={{ marginBottom: 4 }}
            >
              <DatePicker format="DD-MMM-YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </div>

          {/* ── 2. CONTROL BAR ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '3fr 1.4fr 1.4fr 1.4fr',
              gap: 12,
              marginBottom: 8,
              alignItems: 'end',
            }}
          >
            <Form.Item
              name="supplierId"
              label="Supplier"
              rules={[{ required: true, message: 'Select a supplier' }]}
              style={{ marginBottom: 4 }}
            >
              <Select
                showSearch
                placeholder="Select supplier"
                loading={suppliersLoading}
                disabled={suppliersLoading}
                filterOption={(input, option) =>
                  (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
                }
                options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
              />
            </Form.Item>

            <Form.Item label="Transaction Mode" style={{ marginBottom: 4 }}>
              <Segmented
                value={transactionMode}
                onChange={(val) => {
                  setTransactionMode(val as TransactionMode);
                  setInventoryItems([]);
                  setSelectedInvoiceId(null);
                  setAdjustmentRows([]);
                  form.setFieldsValue({
                    selectedInvoiceId: undefined,
                    amount:            undefined,
                    taxAmount:         0,
                    totalAmount:       0,
                  });
                }}
                options={[
                  {
                    label: (
                      <span title="Financial Adjustment">
                        <DollarOutlined /> Financial
                      </span>
                    ),
                    value: 'FINANCIAL',
                  },
                  {
                    label: (
                      <span title="Purchase Return (Inventory)">
                        <ShoppingOutlined /> Inventory
                      </span>
                    ),
                    value: 'INVENTORY',
                  },
                ]}
                style={{ width: '100%' }}
              />
            </Form.Item>

            <Form.Item
              name="referenceType"
              label="Reference Type"
              rules={[{ required: true }]}
              style={{ marginBottom: 4 }}
            >
              <Select disabled={transactionMode === 'INVENTORY'}>
                <Option value="INVOICE">Against Invoice</Option>
                <Option value="ON_ACCOUNT" disabled={transactionMode === 'INVENTORY'}>
                  On Account
                </Option>
              </Select>
            </Form.Item>

            <Form.Item
              name="currency"
              label="Currency"
              rules={[{ required: false }]}
              style={{ marginBottom: 4 }}
            >
              <Select
                disabled={
                  !supplierId ||
                  (referenceType === 'INVOICE' && !!selectedInvoiceId)
                }
                showSearch
                optionFilterProp="label"
                options={currencies.map((c) => ({
                  value: c.currency_code,
                  label: `${c.currency_code} - ${c.currency_name}`,
                }))}
              />
            </Form.Item>
          </div>

          {/* FX Rate – only shown for multi-currency */}
          {isMultiCurrency && (
            <Form.Item
              name="fxRate"
              label={`FX Rate (1 ${currency} = ? ${baseCurrency})`}
              rules={[{ required: true, message: 'FX rate is required' }]}
              style={{ marginBottom: 8, maxWidth: 240 }}
            >
              <InputNumber
                style={{ width: '100%' }}
                min={0.0001}
                precision={4}
                placeholder="e.g. 83.5000"
              />
            </Form.Item>
          )}

          {/* ── 3. INVOICE DROPDOWN ── */}
          {showInvoiceDropdown && (
            <div style={{ marginBottom: 10 }}>
              <Spin spinning={invoicesLoading} tip="Loading invoices...">
                {!supplierId ? (
                  <Alert
                    type="info"
                    message="Select a supplier to see outstanding invoices"
                    showIcon
                    style={{ marginBottom: 0 }}
                  />
                ) : invoices.length === 0 && !invoicesLoading ? (
                  <Alert
                    type="warning"
                    message="No outstanding invoices found for this supplier"
                    showIcon
                    style={{ marginBottom: 0 }}
                  />
                ) : (
                  <>
                    <Form.Item
                      name="selectedInvoiceId"
                      label="Invoice"
                      rules={
                        transactionMode === 'INVENTORY'
                          ? [{ required: true, message: 'Select an invoice' }]
                          : []
                      }
                      style={{ marginBottom: 4 }}
                    >
                      <Select
                        showSearch
                        allowClear
                        placeholder="Select invoice..."
                        disabled={!supplierId || invoicesLoading}
                        loading={invoicesLoading}
                        optionFilterProp="label"
                        options={invoices.map((inv) => ({
                          value: inv.id,
                          label: `${inv.invoice_number}  |  ${dayjs(inv.invoice_date).format(
                            'DD-MMM-YYYY'
                          )}  |  Requested to Pay: ${fmt(
                            Number(inv.outstanding_amount) || 0,
                            inv.currency_code
                          )}`,
                        }))}
                        onChange={(val: number | undefined) => {
                          if (val) {
                            handleInvoiceSelect(val);
                          } else {
                            setInventoryItems([]);
                            setSelectedInvoiceId(null);
                            setAdjustmentRows([]);
                          }
                        }}
                      />
                    </Form.Item>

                    {selectedInvoice && (
                      <InvoiceSummaryBadge invoice={selectedInvoice} />
                    )}
                  </>
                )}
              </Spin>
            </div>
          )}

          {/* ── 4a. INVENTORY: Item Details Box ── */}
          {transactionMode === 'INVENTORY' && (
            <ItemDetailsBox
              items={inventoryItems}
              onItemChange={handleItemChange}
              onAddRow={handleAddItemRow}
              onRemoveRow={handleRemoveItemRow}
              currency={currency}
              loading={itemsLoading}
            />
          )}

          {/* ── 4b. FINANCIAL: Adjustment Table ── */}
          {transactionMode === 'FINANCIAL' && referenceType === 'INVOICE' && (
            <Spin spinning={invoicesLoading} tip="Loading invoices...">
              {adjustmentRows.length > 0 && (
                <AdjustmentTable
                  rows={adjustmentRows}
                  onToggleRow={handleToggleRow}
                  onAdjustChange={handleAdjustChange}
                />
              )}
            </Spin>
          )}

                    {/* ── 6. DESCRIPTION & BANK ACCOUNT ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 12,
              marginTop: 12,
            }}
          >
            {/* Description */}
            <Form.Item
              label={
                <span>
                  Description{' '}
                  <span style={{ color: '#ff4d4f' }}>*</span>{' '}
                  <span style={{ color: '#8c8c8c', fontWeight: 400, fontSize: 12 }}>
                    (Detailed Reason)
                  </span>
                </span>
              }
              required
              style={{ marginBottom: 0 }}
            >
              <TextArea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={5}
                placeholder="Service charges (Administrative fees) towards registration of: Sacuzac 50, Sacuzac 100..."
                maxLength={1000}
                showCount
              />
            </Form.Item>

            {/* Bank Account */}
            <div>
              <Form.Item
                label="Bank Account"
                style={{ marginBottom: 8 }}
                tooltip="Debit note amount should be reflected / paid into this account"
              >
                <Select
                  placeholder="Select bank account"
                  value={selectedBankKey ?? undefined}
                  onChange={(val) => setSelectedBankKey(val as number)}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  filterOption={(input, option) =>
                    (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                  }
                  options={companyBanks.map((bank) => ({
                    value: bank.bank_key,
                    label: `${bank.bank_name} — ${bank.account_number}`,
                  }))}
                  optionRender={(option) => {
                    const bank = companyBanks.find((b) => b.bank_key === option.value);
                    if (!bank) return null;

                    return (
                      <div style={{ padding: '6px 0', lineHeight: 1.4 }}>
                        <div style={{ fontWeight: 600 }}>
                          {bank.bank_name} — {bank.account_number}
                        </div>
                        {bank.account_holder && (
                          <div style={{ fontSize: '12.5px', color: '#434343' }}>
                            {bank.account_holder}
                          </div>
                        )}
                        {bank.swift_code && (
                          <div style={{ fontSize: '11.5px', color: '#666' }}>
                            SWIFT: {bank.swift_code}
                          </div>
                        )}
                        {bank.branch && (
                          <div style={{ fontSize: '11.5px', color: '#666' }}>
                            Branch: {bank.branch}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              </Form.Item>
                    
              {selectedBankKey && (() => {
                console.log('Selected Bank Key:', selectedBankKey);
                const selectedBank = companyBanks.find(
                  (b) => b.bank_key === selectedBankKey
                );
                console.log('Selected Bank Key:', selectedBankKey);  
                if (!selectedBank) return null;

                return (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '12px 14px',
                      border: '1px solid #d6e4ff',
                      borderRadius: 8,
                      background: '#f5f9ff',
                    }}
                  >
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: 12,
                      }}
                    >
                      {/* Left */}
                      <div>
                        <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                          Bank Name
                        </div>

                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            marginBottom: 4,
                          }}
                        >
                          {selectedBank.bank_name}
                        </div>

                        <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                          Account Holder
                        </div>

                        <div style={{ fontSize: 12.5 }}>
                          {selectedBank.account_holder || '-'}
                        </div>
                      </div>

                      {/* Right */}
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                          Account Number
                        </div>

                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: '#1677ff',
                            fontFamily: 'monospace',
                            marginBottom: 8,
                          }}
                        >
                          {selectedBank.account_number}
                        </div>

                        <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                          Branch
                        </div>

                        <div style={{ fontSize: 12.5 }}>
                          {selectedBank.branch || '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* ── 7. LEDGER PREVIEW + NARRATION ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: ledgerPreviewData ? '1fr 1fr' : '1fr',
              gap: 12,
              alignItems: 'start',
              marginTop: 16,
            }}
          >
            {/* Accounting Impact Preview */}
            {ledgerPreviewData && (
              <LedgerPreview
                supplierName={ledgerPreviewData.supplierName}
                adjustAmount={ledgerPreviewData.adjustAmount}
                taxAmount={ledgerPreviewData.taxAmount}
                currency={currency}
              />
            )}

            {/* Narration / Remarks */}
            <Form.Item
              name="remarks"
              label="Narration"
              rules={[
                { required: true, message: 'Narration is required' },
                { max: 500 },
              ]}
              style={{ marginBottom: 0 }}
            >
              <TextArea
                rows={ledgerPreviewData ? 4 : 2}
                placeholder="Debit note issued to SUPPLIER NAME..."
                maxLength={500}
                showCount
              />
            </Form.Item>
          </div>

        </Form>
      </Spin>
    </Modal>
  );
};

export default NewDebitNoteVoucher;