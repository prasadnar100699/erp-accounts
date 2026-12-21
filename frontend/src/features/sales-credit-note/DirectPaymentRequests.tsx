import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Modal, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleOutlined, EditOutlined, ReloadOutlined, SaveOutlined } from '@ant-design/icons';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

type RequestRow = {
  id: number;
  credit_note_no: string;
  credit_note_voucher_number?: string | null;
  payment_voucher_number?: string | null; // legacy API fallback
  sales_invoice_no?: string;
  client_name?: string;
  amount: number | string;
  payment_mode_code?: string;
  payment_mode_category?: string;
  created_at?: string;
  is_posted?: number | boolean;
  reference_no?: string | null;
  cheque_no?: string | null;
};

type Line = {
  id?: number;
  account_id: number;
  account_code?: string;
  account_name?: string;
  debit: number;
  credit: number;
  narration?: string;
};

type AccountOption = { id: number; code: string; name: string };

const toNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const voucherNo = (row?: RequestRow | null) =>
  row?.credit_note_voucher_number || row?.payment_voucher_number || row?.credit_note_no || '';

export default function DirectPaymentRequests() {
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<RequestRow | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [approving, setApproving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/cashier/credit-note-refunds/accounts/direct-payment-requests');
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to load Credit Note Vouchers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openReview = async (row: RequestRow) => {
    setActive(row);
    setLines([]);
    setAccounts([]);
    try {
      const res = await api.get(`/cashier/credit-note-refunds/accounts/direct-payment-requests/${row.id}/review`);
      const data = res.data ?? {};
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      const journalLines = Array.isArray(data.lines)
        ? data.lines
        : Array.isArray(data.payment_journal_lines) ? data.payment_journal_lines : [];
      setLines(journalLines.map((line: any) => ({
        ...line,
        account_id: toNumber(line.account_id ?? line.accountId),
        debit: toNumber(line.debit),
        credit: toNumber(line.credit),
      })));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to load Credit Note Voucher lines');
      setActive(null);
    }
  };

  const save = async () => {
    if (!active) return;
    setSaving(true);
    try {
      // Ledger IDs are editable; amounts and narration are passed unchanged.
      await api.patch(
        `/cashier/credit-note-refunds/accounts/direct-payment-requests/${active.id}/lines`,
        { lines: lines.map(line => ({
          id: line.id,
          account_id: line.account_id,
          debit: line.debit,
          credit: line.credit,
          narration: line.narration,
        })) },
      );
      toast.success('Credit Note Voucher ledger accounts saved');
      await load();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to save ledger accounts');
    } finally {
      setSaving(false);
    }
  };

  const approve = () => {
    if (!active) return;
    Modal.confirm({
      title: 'Approve Credit Note Voucher',
      content: `Approve ${voucherNo(active)} and post its two-line customer/bank journal to the General Ledger?`,
      okText: 'Approve & Post to GL',
      onOk: async () => {
        setApproving(true);
        try {
          await api.post(`/cashier/credit-note-refunds/accounts/direct-payment-requests/${active.id}/approve`);
          toast.success('Credit Note Voucher approved and posted to GL');
          setActive(null);
          await load();
        } catch (error: any) {
          toast.error(error?.response?.data?.message || 'Approval failed');
        } finally {
          setApproving(false);
        }
      },
    });
  };

  const debitTotal = lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
  const creditTotal = lines.reduce((sum, line) => sum + toNumber(line.credit), 0);

  return (
    <Card
      size="small"
      title={<Space><span>Credit Note Vouchers</span><Tag color="processing">{rows.filter(row => Number(row.is_posted) !== 1).length} Pending</Tag></Space>}
      extra={<Tooltip title="Refresh"><Button size="small" icon={<ReloadOutlined />} onClick={load} /></Tooltip>}
      style={{ marginBottom: 10 }}
    >
      <Table<RequestRow>
        size="small"
        rowKey="id"
        loading={loading}
        dataSource={rows}
        pagination={{ pageSize: 10, showSizeChanger: true }}
        columns={[
          { title: 'Credit Note Voucher No.', render: (_, row) => <Text strong>{voucherNo(row) || '—'}</Text> },
          { title: 'Credit Note', dataIndex: 'credit_note_no' },
          { title: 'Sales Invoice', dataIndex: 'sales_invoice_no' },
          { title: 'Customer', dataIndex: 'client_name' },
          { title: 'Payment Mode', render: (_, row) => `${row.payment_mode_code || ''} ${row.payment_mode_category || ''}`.trim() || '—' },
          { title: 'Amount', dataIndex: 'amount', align: 'right', render: value => formatCurrency(toNumber(value)) },
          { title: 'Status', dataIndex: 'is_posted', render: value => Number(value) === 1 ? <Tag color="success">Posted to GL</Tag> : <Tag color="warning">Pending Approval</Tag> },
          { title: '', key: 'action', width: 72, render: (_, row) => <Tooltip title="Review & approve"><Button size="small" icon={<EditOutlined />} onClick={() => openReview(row)} disabled={Number(row.is_posted) === 1} /></Tooltip> },
        ]}
      />

      <Modal
        open={!!active}
        onCancel={() => setActive(null)}
        title={`Review Credit Note Voucher — ${voucherNo(active)}`}
        width={1050}
        footer={<Space>
          <Button onClick={() => setActive(null)}>Close</Button>
          <Button icon={<SaveOutlined />} loading={saving} onClick={save}>Save Ledger Changes</Button>
          <Button type="primary" icon={<CheckCircleOutlined />} loading={approving} onClick={approve}>Approve & Post to GL</Button>
        </Space>}
      >
        {active && <Space direction="vertical" style={{ width: '100%' }} size="small">
          <Text>
            Credit Note: <b>{active.credit_note_no}</b> · Invoice: <b>{active.sales_invoice_no || '—'}</b> · Customer: <b>{active.client_name || '—'}</b> · Amount: <b>{formatCurrency(toNumber(active.amount))}</b>
          </Text>
          <Card size="small" style={{ width: '100%' }}>
            <Space direction="vertical" size={2} style={{ width: '100%' }}>
              <Text type="secondary">Voucher Details</Text>
              <Text>Voucher Type: <b>Credit Note Voucher (CNV)</b></Text>
              <Text>Payment Mode: <b>{active.payment_mode_code || '—'} {active.payment_mode_category || ''}</b></Text>
              {active.reference_no && <Text>Reference No: <b>{active.reference_no}</b></Text>}
              {active.cheque_no && <Text>Cheque No: <b>{active.cheque_no}</b></Text>}
              <Text type="secondary">Tally-style entry: Debit Cash/Bank and Credit Customer. Only ledger accounts can be changed; amounts and narration are read-only.</Text>
            </Space>
          </Card>

          <Text strong>Credit Note Voucher — Internal GL Entries</Text>
          <Table<Line>
            size="small"
            rowKey={(line, index) => String(line.id ?? index)}
            pagination={false}
            dataSource={lines}
            locale={{ emptyText: 'No Credit Note Voucher journal lines returned by the review API.' }}
            columns={[
              {
                title: 'Ledger',
                render: (_, line, index) => <Select
                  showSearch
                  optionFilterProp="label"
                  style={{ width: 390 }}
                  value={line.account_id}
                  options={accounts.map(account => ({ value: Number(account.id), label: `${account.code} — ${account.name}` }))}
                  onChange={value => {
                    const account = accounts.find(item => Number(item.id) === Number(value));
                    setLines(previous => previous.map((item, itemIndex) => itemIndex === index
                      ? { ...item, account_id: Number(value), account_code: account?.code, account_name: account?.name }
                      : item));
                  }}
                />,
              },
              { title: 'Debit', dataIndex: 'debit', align: 'right', render: value => <Text>{formatCurrency(toNumber(value))}</Text> },
              { title: 'Credit', dataIndex: 'credit', align: 'right', render: value => <Text>{formatCurrency(toNumber(value))}</Text> },
              { title: 'Narration', dataIndex: 'narration', render: value => <Text>{value || '—'}</Text> },
            ]}
          />
          <Text strong>Debit: {formatCurrency(debitTotal)} · Credit: {formatCurrency(creditTotal)}</Text>
        </Space>}
      </Modal>
    </Card>
  );
}
