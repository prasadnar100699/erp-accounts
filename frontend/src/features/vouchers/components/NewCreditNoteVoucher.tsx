// src/features/general-ledger/vouchers/NewCreditNoteVoucher.tsx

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
  Divider,
  message,
  Spin,
  Alert,
  Radio,
  Table,
  Checkbox,
  Tag,
} from 'antd';
import { useMutation, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { ArrowRightOutlined, InfoCircleOutlined } from '@ant-design/icons';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const { Option } = Select;
const { TextArea } = Input;

// ─── Types ────────────────────────────────────────────────────────────────────

interface Supplier {
  id: number;
  code: string;
  name: string;
  currency: string;
}

interface CurrencyMaster {
  currency_key: number;
  currency_code: string;
  currency_name: string;
  symbol?: string;
}

interface SupplierInvoice {
  id: number;
  invoice_number: string;
  invoice_date: string;
  total_amount: number;
  outstanding_amount: number;
}

interface AdjustmentRow extends SupplierInvoice {
  selected: boolean;
  adjust_amount: number;
}

interface CreditNoteFormValues {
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
}

interface NewCreditNoteVoucherProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

// ─── Mock data (swap queryFn bodies for real api.get calls) ───────────────────

const MOCK_SUPPLIERS: Supplier[] = [
  { id: 1, code: 'SUP001', name: 'Tata Steel Ltd',      currency: 'BIF' },
  { id: 2, code: 'SUP002', name: 'Reliance Industries', currency: 'BIF' },
  { id: 3, code: 'SUP003', name: 'Infosys Limited',     currency: 'BIF' },
  { id: 4, code: 'SUP004', name: 'Hindustan Unilever',  currency: 'BIF' },
];

const MOCK_INVOICES: Record<number, SupplierInvoice[]> = {
  1: [
    { id: 101, invoice_number: 'INV-2024-0011', invoice_date: '2024-03-01', total_amount:  50000, outstanding_amount: 50000 },
    { id: 102, invoice_number: 'INV-2024-0019', invoice_date: '2024-03-15', total_amount:  75000, outstanding_amount: 30000 },
    { id: 103, invoice_number: 'INV-2024-0027', invoice_date: '2024-04-02', total_amount:  20000, outstanding_amount: 20000 },
  ],
  2: [
    { id: 201, invoice_number: 'INV-2024-0034', invoice_date: '2024-02-20', total_amount: 120000, outstanding_amount: 60000 },
    { id: 202, invoice_number: 'INV-2024-0041', invoice_date: '2024-03-10', total_amount:  85000, outstanding_amount: 85000 },
  ],
  3: [
    { id: 301, invoice_number: 'INV-2024-0056', invoice_date: '2024-04-01', total_amount: 5000, outstanding_amount: 5000 },
  ],
  4: [],
};

const TAX_CODES = [
  { code: 'GST5',   label: 'GST @ 5%',  rate: 0.05 },
  { code: 'GST12',  label: 'GST @ 12%', rate: 0.12 },
  { code: 'GST18',  label: 'GST @ 18%', rate: 0.18 },
  { code: 'GST28',  label: 'GST @ 28%', rate: 0.28 },
  { code: 'EXEMPT', label: 'Exempt',     rate: 0    },
];

const BASE_CURRENCY = 'BIF';

// ─── Ledger Preview Sub-component ─────────────────────────────────────────────
// FIX: Extracted from useMemo into a proper component to prevent the
// "Maximum update depth exceeded" infinite loop caused by returning JSX
// (a new object reference every render) from useMemo.
//
// Credit NOTE accounting entry:
//   Dr  Expense / Purchase A/c   (increases cost)
//   Cr  Supplier (AP)            (increases payable)

interface LedgerPreviewProps {
  supplierName: string;
  totalAmount: number;
  taxAmount: number;
  amount: number;
  currencyCode: string;
}

const LedgerPreview: React.FC<LedgerPreviewProps> = ({
  supplierName,
  totalAmount,
  taxAmount,
  amount,
  currencyCode,
}) => {
  const fmt = (v: number) => formatCurrency(v, { currencyCode });

  return (
    <div style={{ padding: '12px 16px', background: '#f8f9fa', borderRadius: 6, fontSize: 13 }}>
      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 8 }}>
        <InfoCircleOutlined style={{ marginRight: 4 }} />
        Accounting Impact Preview
      </Text>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ borderBottom: '1px solid #e8e8e8' }}>
            <th style={{ textAlign: 'left', padding: '4px 0', fontWeight: 600 }}>Account</th>
            <th style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>Debit</th>
            <th style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>Debit</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ padding: '4px 0' }}>{supplierName} (AP)</td>
            <td style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>
              {fmt(totalAmount)}
            </td>
            <td style={{ textAlign: 'right', padding: '4px 0' }}>—</td>
          </tr>

          <tr>
            <td style={{ padding: '4px 0' }}>Purchase Return A/c</td>
            <td style={{ textAlign: 'right', padding: '4px 0' }}>—</td>
            <td style={{ textAlign: 'right', padding: '4px 0', fontWeight: 600 }}>
              {fmt(totalAmount)}
            </td>
          </tr>

          {taxAmount > 0 && (
            <tr>
              <td style={{ padding: '4px 0' }}>Input Tax (Reversal)</td>
              <td style={{ textAlign: 'right' }}>—</td>
              <td style={{ textAlign: 'right' }}>{fmt(taxAmount)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

// ─── Adjustment Table Sub-component ──────────────────────────────────────────

interface AdjustmentTableProps {
  rows: AdjustmentRow[];
  noteAmount: number;
  currencyCode: string;
  onToggleRow: (id: number, checked: boolean) => void;
  onAdjustChange: (id: number, value: number) => void;
}

const AdjustmentTable: React.FC<AdjustmentTableProps> = ({
  rows,
  noteAmount,
  currencyCode,
  onToggleRow,
  onAdjustChange,
}) => {
  const fmt = (v: number) => formatCurrency(v, { currencyCode });

  const allocated = rows
    .filter((r) => r.selected)
    .reduce((sum, r) => sum + (r.adjust_amount || 0), 0);

  const remaining = noteAmount - allocated;

  const columns = [
    {
      title: '',
      dataIndex: 'selected',
      width: 40,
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
      title: 'Invoice Date',
      dataIndex: 'invoice_date',
      render: (val: string) => dayjs(val).format('DD/MM/YYYY'),
    },
    {
      title: 'Total Amount',
      dataIndex: 'total_amount',
      align: 'right' as const,
      render: (val: number) => fmt(val),
    },
    {
      title: 'Outstanding',
      dataIndex: 'outstanding_amount',
      align: 'right' as const,
      render: (val: number) => (
        <Tag color={val > 0 ? 'orange' : 'green'}>{fmt(val)}</Tag>
      ),
    },
    {
      title: 'Adjust Amount',
      dataIndex: 'adjust_amount',
      align: 'right' as const,
      width: 160,
      render: (val: number, record: AdjustmentRow) => (
        <InputNumber
          size="small"
          style={{ width: '100%' }}
          value={record.selected ? val : undefined}
          disabled={!record.selected}
          min={0}
          max={record.outstanding_amount}
          precision={2}
          formatter={(v) => (v ? ` ${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '')}
          parser={(v) => v!.replace(/\s?|(,*)/g, '')}
          onChange={(newVal) => onAdjustChange(record.id, newVal ?? 0)}
          status={
            record.selected && (val ?? 0) > record.outstanding_amount
              ? 'error'
              : undefined
          }
        />
      ),
    },
  ];

  return (
    <div>
      <Table
        size="small"
        columns={columns}
        dataSource={rows}
        rowKey="id"
        pagination={false}
        rowClassName={(r) => (r.selected ? 'ant-table-row-selected' : '')}
        style={{ marginBottom: 10 }}
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 8,
          padding: '10px 14px',
          background: '#f8f9fa',
          borderRadius: 6,
          fontSize: 13,
        }}
      >
        <div>
          <Text type="secondary">Note Amount</Text>
          <br />
          <Text strong>{fmt(noteAmount)}</Text>
        </div>
        <div>
          <Text type="secondary">Allocated</Text>
          <br />
          <Text strong style={{ color: '#1677ff' }}>{fmt(allocated)}</Text>
        </div>
        <div>
          <Text type="secondary">Remaining</Text>
          <br />
          <Text
            strong
            style={{
              color: remaining < 0 ? '#ff4d4f' : remaining === 0 ? '#52c41a' : '#faad14',
            }}
          >
            {fmt(remaining)}
          </Text>
          {remaining < 0 && (
            <Text type="danger" style={{ fontSize: 11, display: 'block' }}>
              Over-allocated!
            </Text>
          )}
        </div>
      </div>
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const NewCreditNoteVoucher: React.FC<NewCreditNoteVoucherProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [form] = Form.useForm<CreditNoteFormValues>();

  const supplierId    = Form.useWatch('supplierId',    form);
  const currency      = Form.useWatch('currency',      form);
  const amount        = Form.useWatch('amount',        form);
  const taxCode       = Form.useWatch('taxCode',       form);
  const referenceType = Form.useWatch('referenceType', form);
  const date          = Form.useWatch('date',          form);

  const [adjustmentRows, setAdjustmentRows] = useState<AdjustmentRow[]>([]);

  const { data: currencies = [], isLoading: currenciesLoading } = useQuery<CurrencyMaster[]>({
    queryKey: ['currencies'],
    queryFn: async () => {
      const res = await api.get('/accounting/currencies');
      return res.data?.data || res.data || [];
    },
    enabled: open,
    staleTime: 60 * 60 * 1000,
  });

  // ── Derived values ────────────────────────────────────────────────────────

  const isMultiCurrency = currency && currency !== BASE_CURRENCY;

  const voucherNumber = useMemo(() => {
    if (!date) return 'Auto-generated (DN/YYYY/XXXX)';
    return `DN/${dayjs(date).format('YYYY')}/XXXX`;
  }, [date]);

  const taxRate = useMemo(
    () => TAX_CODES.find((t) => t.code === taxCode)?.rate ?? 0,
    [taxCode]
  );

  const taxAmount = useMemo(
    () => (amount && taxRate ? parseFloat((amount * taxRate).toFixed(2)) : 0),
    [amount, taxRate]
  );

  const totalAmount = useMemo(
    () => (amount ? parseFloat((amount + taxAmount).toFixed(2)) : 0),
    [amount, taxAmount]
  );

  useEffect(() => {
    form.setFieldsValue({ taxAmount, totalAmount });
  }, [taxAmount, totalAmount, form]);

  // ── Supplier query ────────────────────────────────────────────────────────

  const { data: suppliers = [], isLoading: suppliersLoading } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: async () => {
      // Replace with: const res = await api.get('/accounting/suppliers'); return res.data;
      return new Promise<Supplier[]>((res) =>
        setTimeout(() => res(MOCK_SUPPLIERS), 300)
      );
    },
    enabled: open,
    retry: false,
  });

  // ── Invoice query ─────────────────────────────────────────────────────────

  const { data: invoices = [], isLoading: invoicesLoading } = useQuery<SupplierInvoice[]>({
    queryKey: ['supplier-invoices', supplierId],
    queryFn: async () => {
      if (!supplierId) return [];
      // Replace with: const res = await api.get(`/accounting/suppliers/${supplierId}/invoices`, { params: { outstanding: true } }); return res.data;
      return new Promise<SupplierInvoice[]>((res) =>
        setTimeout(() => res(MOCK_INVOICES[supplierId] ?? []), 300)
      );
    },
    enabled: Boolean(supplierId) && referenceType === 'INVOICE',
    staleTime: 5 * 60 * 1000, // 🔥 prevent refetch spam
    retry: false,
  });

  useEffect(() => {
    if (!invoices.length) return;

    setAdjustmentRows((prev) =>
      invoices.map((inv) => {
        const existing = prev.find((p) => p.id === inv.id);
        return existing || { ...inv, selected: false, adjust_amount: 0 };
      })
    );
  }, [invoices]);

  // FIX: Merged two separate useEffects (currency + remarks) that watched the
  // same dependencies into one, and removed the stale separate effects.
  useEffect(() => {
    if (!supplierId) return;

    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) return;

    const currentCurrency = form.getFieldValue('currency');
    const currentRemarks = form.getFieldValue('remarks');

    // ✅ Prevent unnecessary updates
    if (
      currentCurrency !== sup.currency ||
      currentRemarks !== `Credit note issued to ${sup.name}`
    ) {
      form.setFieldsValue({
        currency: sup.currency,
        remarks: `Credit note issued to ${sup.name}`,
      });
    }
  }, [supplierId, suppliers]);

  // ── Ledger preview data ───────────────────────────────────────────────────
  // FIX: useMemo now returns plain data, NOT JSX. Returning JSX from useMemo
  // creates a new object reference on every render, causing React to loop
  // infinitely → "Maximum update depth exceeded".

  const selectedSupplierName = suppliers.find((s) => s.id === supplierId)?.name;

  const ledgerPreviewData = useMemo(() => {
    if (!totalAmount || !selectedSupplierName) return null;
    return {
      supplierName: selectedSupplierName,
      totalAmount,
      taxAmount,
      amount: amount || 0,
    };
  }, [totalAmount, selectedSupplierName, taxAmount, amount]);

  // ── Adjustment handlers ───────────────────────────────────────────────────

  const handleToggleRow = (id: number, checked: boolean) => {
    setAdjustmentRows((prev) => {
      const allocated = prev
        .filter((r) => r.selected && r.id !== id)
        .reduce((sum, r) => sum + (r.adjust_amount || 0), 0);

      const remaining = (totalAmount || 0) - allocated;

      return prev.map((r) => {
        if (r.id !== id) return r;

        const autoFill = checked
          ? Math.min(r.outstanding_amount, remaining)
          : 0;

        return {
          ...r,
          selected: checked,
          adjust_amount: checked ? autoFill : 0,
        };
      });
    });
  };

  const handleAdjustChange = (id: number, value: number) => {
    setAdjustmentRows((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, adjust_amount: Math.min(value, r.outstanding_amount) } : r
      )
    );
  };

  const allocated = adjustmentRows
    .filter((r) => r.selected)
    .reduce((sum, r) => sum + (r.adjust_amount || 0), 0);

  // ── Mutation ──────────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: async (values: CreditNoteFormValues & { isDraft: boolean }) => {
      const selectedAdjustments = adjustmentRows
        .filter((r) => r.selected)
        .map((r) => ({ invoice_id: r.id, adjust_amount: r.adjust_amount }));

      const payload = {
        date:           values.date.format('YYYY-MM-DD'),
        posting_date:   values.postingDate.format('YYYY-MM-DD'),
        supplier_id:    values.supplierId,
        currency:       values.currency,
        fx_rate:        isMultiCurrency ? values.fxRate : 1,
        amount:         values.amount,
        tax_code:       values.taxCode || null,
        tax_amount:     taxAmount,
        total_amount:   totalAmount,
        reference_type: values.referenceType,
        adjustments:    values.referenceType === 'INVOICE' ? selectedAdjustments : [],
        remarks:        values.remarks,
        status:         values.isDraft ? 'DRAFT' : 'POSTED',
      };

      // Replace with: const res = await api.post('/accounting/vouchers/Credit-note', payload); return res.data;
      return new Promise<{ voucher_number: string }>((res) =>
        setTimeout(
          () => res({ voucher_number: `DN/2024/${Math.floor(1000 + Math.random() * 9000)}` }),
          600
        )
      );
    },
    onSuccess: (data, variables) => {
      message.success(
        `Credit Note ${variables.isDraft ? 'saved as draft' : 'posted'} – ${data.voucher_number}`
      );
      form.resetFields();
      setAdjustmentRows([]);
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      message.error(err.response?.data?.detail || 'Failed to create Credit note');
    },
  });

  // ── Validation & submit ───────────────────────────────────────────────────

  const handleSubmit = (isDraft: boolean) => {
    form
      .validateFields()
      .then((values) => {
        if (!values.amount || Number(values.amount) <= 0) {
          form.setFields([{ name: 'amount', errors: ['Amount must be greater than 0'] }]);
          return;
        }
        if (values.referenceType === 'INVOICE') {
          const selectedRows = adjustmentRows.filter((r) => r.selected);
          if (selectedRows.length === 0) {
            message.warning('Please select at least one invoice to adjust against.');
            return;
          }
          const overAllocated = adjustmentRows.some(
            (r) => r.selected && r.adjust_amount > r.outstanding_amount
          );
          if (overAllocated) {
            message.error('One or more invoices have over-allocated amounts.');
            return;
          }
          if (!isDraft && allocated > totalAmount) {
            message.error('Total allocated amount exceeds the Credit note amount.');
            return;
          }
        }
        createMutation.mutate({ ...values, isDraft });
      })
      .catch(() => {});
  };

  // ── Render ────────────────────────────────────────────────────────────────

  // FIX: isLoading → isPending (renamed in TanStack Query v5)
  const isLoading = createMutation.isPending;

  return (
    <Modal
      title={
        <>
          <span>Credit Note Voucher</span>
          <span style={{ float: 'right', fontWeight: 400, color: '#888', fontSize: 14 }}>
            Voucher Type: <b>Credit Note</b>
          </span>
        </>
      }
      open={open}
      onCancel={onClose}
      width={780}
      centered
      destroyOnClose={true}
      afterClose={onClose}
      maskClosable={false}
      keyboard
      footer={
        <Space>
          <Button onClick={onClose} disabled={isLoading}>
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
            date:          dayjs(todayYmd()),
            postingDate:   dayjs(todayYmd()),
            currency:      BASE_CURRENCY,
            fxRate:        1,
            referenceType: 'INVOICE',
          }}
          style={{ marginBottom: -8 }}
        >
          {/* ── Header row ── */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <Form.Item label="Voucher Type">
              <Input value="Credit Note" disabled />
            </Form.Item>
            <Form.Item label="Voucher No.">
              <Input value={voucherNumber} disabled />
            </Form.Item>
            <Form.Item
              name="date"
              label="Document Date"
              rules={[{ required: true, message: 'Date is required' }]}
            >
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
            <Form.Item
              name="supplierId"
              label="Supplier"
              rules={[{ required: true, message: 'Please select a supplier' }]}
            >
              <Select
                showSearch
                placeholder="Select supplier"
                loading={suppliersLoading}
                disabled={suppliersLoading}
                filterOption={(input, option) =>
                  (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
                }
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: `${s.name} (${s.code})`,
                }))}
              />
            </Form.Item>

            <Form.Item
              name="postingDate"
              label="Posting Date"
              rules={[{ required: true, message: 'Posting date is required' }]}
            >
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>

            <Form.Item name="currency" label="Currency" rules={[{ required: true }]}>
              <Select disabled={!supplierId} loading={currenciesLoading}>
                {currencies.map((currency) => (
                  <Option key={currency.currency_key} value={currency.currency_code}>
                    {currency.currency_code} - {currency.currency_name}
                    {currency.symbol ? ` (${currency.symbol})` : ''}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          </div>

          {isMultiCurrency && (
            <Form.Item
              name="fxRate"
              label={`FX Rate (1 ${currency} = ? ${BASE_CURRENCY})`}
              rules={[{ required: true, message: 'FX rate is required' }]}
            >
              <InputNumber
                style={{ width: 200 }}
                min={0.0001}
                precision={4}
                placeholder="e.g. 83.5000"
              />
            </Form.Item>
          )}

          <Divider style={{ margin: '10px 0' }} />

          {/* ── Amount section ── */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10 }}>
            <Form.Item
              name="amount"
              label="Base Amount"
              rules={[
                { required: true, message: 'Amount is required' },
                { type: 'number', min: 0.01, message: 'Must be > 0' },
              ]}
            >
              <InputNumber
                style={{ width: '100%' }}
                formatter={(v) => (v ? ` ${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '')}
                parser={(v) => v!.replace(/\s?|(,*)/g, '')}
                min={0.01}
                precision={2}
              />
            </Form.Item>

            <Form.Item name="taxCode" label="Tax Code">
              <Select allowClear placeholder="Select GST...">
                {TAX_CODES.map((t) => (
                  <Option key={t.code} value={t.code}>
                    {t.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>

            <Form.Item name="taxAmount" label="Tax Amount">
              <InputNumber
                style={{ width: '100%' }}
                disabled
                formatter={(v) => (v ? ` ${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ' 0.00')}
                parser={(v) => v!.replace(/\s?|(,*)/g, '')}
                precision={2}
              />
            </Form.Item>

            <Form.Item name="totalAmount" label="Total Amount">
              <InputNumber
                style={{ width: '100%', fontWeight: 700 }}
                disabled
                formatter={(v) => (v ? ` ${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ' 0.00')}
                parser={(v) => v!.replace(/\s?|(,*)/g, '')}
                precision={2}
              />
            </Form.Item>
          </div>

          <Divider style={{ margin: '10px 0' }} />

          {/* ── Reference type ── */}
          <Form.Item name="referenceType" label="Reference Type" rules={[{ required: true }]}>
            <Radio.Group>
              <Radio value="INVOICE">Against Invoice</Radio>
              <Radio value="ON_ACCOUNT">On Account</Radio>
            </Radio.Group>
          </Form.Item>

          {/* ── Adjustment table ── */}
          {referenceType === 'INVOICE' && (
            <>
              <Spin spinning={invoicesLoading} tip="Loading invoices...">
                {!supplierId ? (
                  <Alert
                    type="info"
                    message="Select a supplier to load outstanding invoices"
                    showIcon
                    style={{ marginBottom: 12 }}
                  />
                ) : invoices.length === 0 && !invoicesLoading ? (
                  <Alert
                    type="warning"
                    message="No outstanding invoices found for this supplier"
                    showIcon
                    style={{ marginBottom: 12 }}
                  />
                ) : (
                  <AdjustmentTable
                    rows={adjustmentRows}
                    noteAmount={totalAmount || 0}
                    currencyCode={currency || BASE_CURRENCY}
                    onToggleRow={handleToggleRow}
                    onAdjustChange={handleAdjustChange}
                  />
                )}
              </Spin>
              <Divider style={{ margin: '10px 0' }} />
            </>
          )}

          {/* ── Ledger preview ── */}
          {/* FIX: Render LedgerPreview component directly from plain data
              instead of storing JSX in useMemo. JSX in useMemo = new object
              reference every render = infinite "Maximum update depth exceeded". */}
          {ledgerPreviewData && (
            <>
              <LedgerPreview {...ledgerPreviewData} currencyCode={currency || BASE_CURRENCY} />
              <Divider style={{ margin: '10px 0' }} />
            </>
          )}

          {/* ── Remarks ── */}
          <Form.Item
            name="remarks"
            label="Remarks"
            rules={[{ required: true, message: 'Remarks are required' }, { max: 500 }]}
            style={{ marginBottom: 0 }}
          >
            <TextArea
              rows={2}
              placeholder="Credit note issued for additional charges / short supply..."
              maxLength={500}
              showCount
            />
          </Form.Item>
        </Form>
      </Spin>
    </Modal>
  );
};

export default NewCreditNoteVoucher;