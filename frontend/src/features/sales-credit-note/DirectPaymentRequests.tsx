import React, { useCallback, useEffect, useState } from 'react';
import {
  Button, Collapse, Descriptions, Input, InputNumber, Modal, Select,
  Space, Table, Tag, Typography,
} from 'antd';
import {
  CheckCircleOutlined, DeleteOutlined, PlusOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import { formatCurrency } from '@/lib/currencyFormatting';
import InvoiceVoucherPanel from './InvoiceVoucherPanel';

const { Text } = Typography;

type RequestRow = {
  id: number;
  credit_note_id?: number;
  credit_note_no: string;
  credit_note_voucher_number?: string | null;
  payment_voucher_number?: string | null;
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
type ReviewDetails = {
  request?: RequestRow & Record<string, any>;
  lines?: Line[];
  accounts?: AccountOption[];
  credit_note?: {
    credit_note_id?: number;
    credit_note_no?: string;
    credit_note_date?: string;
    sales_invoice_no?: string;
    client_name?: string;
    amount?: number;
    payment_mode_code?: string;
    payment_mode_category?: string;
    receiver_name?: string;
    bank_name?: string;
    reference_no?: string;
    cheque_no?: string;
    cheque_date?: string;
    narration?: string;
  };
  invoice_voucher?: any;
};

const toNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const voucherNo = (row?: RequestRow | null) =>
  row?.credit_note_voucher_number || row?.payment_voucher_number || row?.credit_note_no || '';

const fmtDate = (value?: string | null) =>
  value && dayjs(value).isValid() ? dayjs(value).format('DD/MM/YYYY') : '—';

export default function DirectPaymentRequests({ reviewRow, onDone }: { reviewRow: any; onDone: () => void }) {
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<RequestRow | null>(null);
  const [reviewDetails, setReviewDetails] = useState<ReviewDetails | null>(null);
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

  void rows; void loading;

  const openReview = async (row: RequestRow) => {
    setActive(row);
    setReviewDetails(null);
    setLines([]);
    setAccounts([]);
    try {
      const res = await api.get(`/cashier/credit-note-refunds/accounts/direct-payment-requests/${row.id}/review`);
      const data: ReviewDetails = res.data ?? {};
      setReviewDetails(data);
      if (data.request) setActive({ ...row, ...data.request });
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      const journalLines = Array.isArray(data.lines)
        ? data.lines
        : Array.isArray((data as any).payment_journal_lines) ? (data as any).payment_journal_lines : [];
      setLines(journalLines.map((line: any) => ({
        ...line,
        account_id: toNumber(line.account_id ?? line.accountId),
        debit: toNumber(line.debit),
        credit: toNumber(line.credit),
      })));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to load Credit Note Voucher details');
      setActive(null);
      onDone();
    }
  };

  useEffect(() => { void openReview(reviewRow); }, [reviewRow.id]);

  const save = async (): Promise<boolean> => {
    if (!active) return false;
    if (lines.length < 2) {
      toast.error('At least two accounting lines are required.');
      return false;
    }
    const debit = lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
    const credit = lines.reduce((sum, line) => sum + toNumber(line.credit), 0);
    if (lines.some(line => !line.account_id || (toNumber(line.debit) <= 0 && toNumber(line.credit) <= 0) || (toNumber(line.debit) > 0 && toNumber(line.credit) > 0))) {
      toast.error('Each line needs a ledger and either a debit or a credit amount.');
      return false;
    }
    if (Math.abs(debit - credit) > 0.01) {
      toast.error('Debit and credit totals must balance before saving.');
      return false;
    }
    setSaving(true);
    try {
      await api.patch(
        `/cashier/credit-note-refunds/accounts/direct-payment-requests/${active.id}/lines`,
        { lines: lines.map(line => ({
          id: line.id,
          account_id: line.account_id,
          debit: toNumber(line.debit),
          credit: toNumber(line.credit),
          narration: line.narration || '',
        })) },
      );
      toast.success('All accounting lines saved');
      await load();
      return true;
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Unable to save accounting lines');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const approve = () => {
    if (!active) return;
    Modal.confirm({
      title: 'Approve Credit Note Voucher',
      content: `Approve ${voucherNo(active)} and post all saved accounting lines to the General Ledger?`,
      okText: 'Approve & Post to GL',
      onOk: async () => {
        const saved = await save();
        if (!saved) return;
        setApproving(true);
        try {
          await api.post(`/cashier/credit-note-refunds/accounts/direct-payment-requests/${active.id}/approve`);
          toast.success('Credit Note Voucher approved and posted to GL');
          setActive(null);
          setReviewDetails(null);
          onDone();
        } catch (error: any) {
          toast.error(error?.response?.data?.message || 'Approval failed');
        } finally {
          setApproving(false);
        }
      },
    });
  };

  const addLine = () => {
    const first = accounts[0];
    setLines(previous => [...previous, {
      account_id: first ? Number(first.id) : 0,
      account_code: first?.code,
      account_name: first?.name,
      debit: 0,
      credit: 0,
      narration: '',
    }]);
  };

  const debitTotal = lines.reduce((sum, line) => sum + toNumber(line.debit), 0);
  const creditTotal = lines.reduce((sum, line) => sum + toNumber(line.credit), 0);
  const source = reviewDetails?.credit_note;
  const invoiceVoucher = reviewDetails?.invoice_voucher;

  return (
    <>
      <Modal
        open={!!active}
        onCancel={() => { setActive(null); setReviewDetails(null); onDone(); }}
        title={`Review Credit Note Voucher — ${voucherNo(active)}`}
        width={960}
        centered
        styles={{ body: { maxHeight: 'calc(100vh - 170px)', overflowY: 'auto' } }}
        footer={<Space>
          <Button onClick={() => { setActive(null); setReviewDetails(null); onDone(); }}>Close</Button>
          <Button icon={<SaveOutlined />} loading={saving} onClick={save}>Save Ledger Changes</Button>
          <Button type="primary" icon={<CheckCircleOutlined />} loading={approving} onClick={approve}>Approve & Post to GL</Button>
        </Space>}
      >
        {active && <Space direction="vertical" style={{ width: '100%' }} size="small">
          <Descriptions
            size="small" bordered column={4}
            labelStyle={{ fontSize: 11, padding: '3px 8px', whiteSpace: 'nowrap' }}
            contentStyle={{ fontSize: 12, padding: '3px 8px' }}
          >
            <Descriptions.Item label="Credit note"><Text strong>{source?.credit_note_no || active.credit_note_no || '—'}</Text></Descriptions.Item>
            <Descriptions.Item label="Note date">{fmtDate(source?.credit_note_date)}</Descriptions.Item>
            <Descriptions.Item label="Amount"><Text strong>{formatCurrency(toNumber(source?.amount ?? active.amount))}</Text></Descriptions.Item>
            <Descriptions.Item label="Status"><Tag color={Number(active.is_posted) === 1 ? 'success' : 'warning'} style={{ margin: 0 }}>{Number(active.is_posted) === 1 ? 'Posted' : 'Pending approval'}</Tag></Descriptions.Item>
            <Descriptions.Item label="Customer" span={2}>{source?.client_name || active.client_name || '—'}</Descriptions.Item>
            <Descriptions.Item label="Sales invoice"><Text strong>{source?.sales_invoice_no || active.sales_invoice_no || '—'}</Text></Descriptions.Item>
            <Descriptions.Item label="Voucher date">{fmtDate((active as any).voucher_date)}</Descriptions.Item>
            <Descriptions.Item label="Mode">{active.payment_mode_code || active.payment_mode_category || '—'}</Descriptions.Item>
            <Descriptions.Item label="Receiver">{(active as any).receiver_name || '—'}</Descriptions.Item>
            <Descriptions.Item label="Bank / wallet">{(active as any).bank_name || '—'}</Descriptions.Item>
            <Descriptions.Item label="Reference">{active.reference_no || '—'}</Descriptions.Item>
            {active.cheque_no && <Descriptions.Item label="Cheque no.">{active.cheque_no}</Descriptions.Item>}
            {active.cheque_no && <Descriptions.Item label="Cheque date">{fmtDate((active as any).cheque_date)}</Descriptions.Item>}
            <Descriptions.Item label="Narration" span={4}>{(active as any).narration || (active as any).voucher_description || '—'}</Descriptions.Item>
          </Descriptions>
          <Collapse
            size="small"
            items={[{
              key: 'invoice-accounting',
              label: `Sales invoice accounting${invoiceVoucher?.voucher_number ? ` (${invoiceVoucher.voucher_number})` : ''}`,
              children: <InvoiceVoucherPanel voucher={invoiceVoucher ?? null} invoiceNo={source?.sales_invoice_no || active.sales_invoice_no} />,
            }]}
          />

          {/* {(invoiceVoucher?.journalLines?.length || invoiceVoucher?.lines?.length) ? (
            <>
              <Text strong>Posted Sales Invoice Voucher Accounting Lines</Text>
              <Table
                size="small" bordered pagination={false}
                rowKey={(line: any, index: number) => String(line.id ?? `invoice-line-${index}`)}
                dataSource={invoiceVoucher.journalLines || invoiceVoucher.lines}
                columns={[
                  { title: 'Ledger Code', dataIndex: 'accountCode', render: (value: string) => value || '—' },
                  { title: 'Ledger Account', dataIndex: 'accountName', render: (value: string) => value || '—' },
                  { title: 'Debit', dataIndex: 'debit', align: 'right' as const, render: (value: number) => formatCurrency(toNumber(value)) },
                  { title: 'Credit', dataIndex: 'credit', align: 'right' as const, render: (value: number) => formatCurrency(toNumber(value)) },
                  { title: 'Narration', dataIndex: 'narration', render: (value: string) => value || '—' },
                ]}
              />
            </>
          ) : null} */}

          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
            <Text strong>Credit Note Voucher — Accounting Lines / GL Posting Details</Text>
            <Button size="small" icon={<PlusOutlined />} onClick={addLine}>Add Line</Button>
          </Space>
          <Table<Line>
            size="small"
            rowKey={(line, index) => String(line.id ?? `new-${index}`)}
            pagination={false}
            dataSource={lines}
            locale={{ emptyText: 'No journal lines. Add accounting lines to continue.' }}
            columns={[
              {
                title: 'Ledger',
                width: 300,
                render: (_, line, index) => <Select size="small"
                  showSearch
                  optionFilterProp="label"
                  style={{ width: '100%' }}
                  value={line.account_id || undefined}
                  options={accounts.map(account => ({ value: Number(account.id), label: `${account.code} — ${account.name}` }))}
                  onChange={value => {
                    const account = accounts.find(item => Number(item.id) === Number(value));
                    setLines(previous => previous.map((item, itemIndex) => itemIndex === index
                      ? { ...item, account_id: Number(value), account_code: account?.code, account_name: account?.name }
                      : item));
                  }}
                />,
              },
              {
                title: 'Debit',
                width: 145,
                render: (_, line, index) => <InputNumber size="small"
                  min={0} precision={2} style={{ width: '100%' }} value={toNumber(line.debit)}
                  onChange={value => setLines(previous => previous.map((item, itemIndex) => itemIndex === index
                    ? { ...item, debit: toNumber(value), credit: toNumber(value) > 0 ? 0 : item.credit }
                    : item))}
                />,
              },
              {
                title: 'Credit',
                width: 145,
                render: (_, line, index) => <InputNumber size="small"
                  min={0} precision={2} style={{ width: '100%' }} value={toNumber(line.credit)}
                  onChange={value => setLines(previous => previous.map((item, itemIndex) => itemIndex === index
                    ? { ...item, credit: toNumber(value), debit: toNumber(value) > 0 ? 0 : item.debit }
                    : item))}
                />,
              },
              {
                title: 'Narration',
                render: (_, line, index) => <Input size="small"
                  value={line.narration || ''}
                  onChange={event => setLines(previous => previous.map((item, itemIndex) => itemIndex === index
                    ? { ...item, narration: event.target.value }
                    : item))}
                />,
              },
              {
                title: '',
                width: 55,
                render: (_, __, index) => <Button danger type="text" size="small" icon={<DeleteOutlined />}
                  onClick={() => setLines(previous => previous.filter((_, itemIndex) => itemIndex !== index))} />,
              },
            ]}
          />
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Text strong>Debit: {formatCurrency(debitTotal)}</Text>
            <Text strong>Credit: {formatCurrency(creditTotal)}</Text>
            <Tag color={Math.abs(debitTotal - creditTotal) <= 0.01 ? 'success' : 'error'}>
              {Math.abs(debitTotal - creditTotal) <= 0.01 ? 'Balanced' : 'Unbalanced'}
            </Tag>
          </Space>
        </Space>}
      </Modal>
    </>
  );
}
