// frontend/src/features/sales-credit-note/SalesCreditNoteAccountingModal.tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Modal,
  Descriptions,
  Table,
  Tag,
  Spin,
  Typography,
  Button,
  Alert,
  Space,
  message,
  Select,
  InputNumber,
  Input,
  Popconfirm,
  Row,
  Col,
  Form,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleFilled,
  ArrowRightOutlined,
  FileTextOutlined,
  PlusOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import api from '../../lib/api';
import { todayYmd } from '@/lib/dateFormat';
import {
  getCreditNoteAccountingPreview,
  postCreditNoteToAccounting,
  CreditNoteAccountingPreview,
  InvoiceVoucherLine,
} from '../../lib/salesCreditNoteApi';
import { formatCurrency } from '@/lib/currencyFormatting';
import InvoiceVoucherPanel from './InvoiceVoucherPanel';
import CreditNoteRefundFields, { refundIsValid, toRefundPayload, RefundFormState } from './CreditNoteRefundFields';
import { useAccountingPaymentModes } from '@/features/cashier/api/cashierReceiptApi';

const { Text } = Typography;

function fmt(val: number | null | undefined): string {
  const n = Number(val ?? 0);
  return isNaN(n) ? '—' : formatCurrency(n);
}

function fmtDate(val: string | null | undefined): string {
  if (!val) return '—';
  const d = dayjs(val);
  return d.isValid() ? d.format('DD/MM/YYYY') : val;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
  currency?: string;
}

/** Editable line — same shape/semantics as NewJournalVoucher's JournalLine */
interface JVLine {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
}

interface Props {
  creditNoteId: number;
  onClose: () => void;
  onPosted?: (result: { journalEntryId?: number }) => void;
}

let lineKeySeq = 1;
const nextKey = () => String(lineKeySeq++);

/**
 * Resolve a COA account from a preview line.
 * Priority:
 *  1. account_id (exact match from invoice voucher)
 *  2. account_code (exact match)
 *  3. code extracted from display string, e.g. "5310 - Discount Allowed" or "Discount Allowed (5310)"
 *  4. name substring match (last resort)
 */
function resolveAccount(
  p: { account_id?: number | null; account_code?: string | null; account?: string },
  accounts: AccountOption[],
): AccountOption | null {
  if (p.account_id != null) {
    const byId = accounts.find((a) => a.id === String(p.account_id));
    if (byId) return byId;
  }

  if (p.account_code) {
    const byCode = accounts.find((a) => a.code === String(p.account_code));
    if (byCode) return byCode;
  }

  const label = (p.account || '').trim();
  if (label) {
    // "4110 - Sales Account" or "4110 Sales Account"
    const leading = label.match(/^(\d{3,})\s*[-–]?\s*/);
    if (leading) {
      const byLeading = accounts.find((a) => a.code === leading[1]);
      if (byLeading) return byLeading;
    }

    // "Discount Allowed (5310)"
    const paren = label.match(/\((\d{3,})\)/);
    if (paren) {
      const byParen = accounts.find((a) => a.code === paren[1]);
      if (byParen) return byParen;
    }

    // Fuzzy name match
    const lower = label.toLowerCase();
    const byName = accounts.find(
      (a) =>
        a.name.toLowerCase() === lower ||
        lower.includes(a.name.toLowerCase()) ||
        a.name.toLowerCase().includes(lower.replace(/\s*\(\d+\)\s*/g, '').trim()),
    );
    if (byName) return byName;
  }

  return null;
}

const SalesCreditNoteAccountingModal: React.FC<Props> = ({ creditNoteId, onClose, onPosted }) => {
  const [data, setData] = useState<CreditNoteAccountingPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [lines, setLines] = useState<JVLine[]>([]);
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [date, setDate] = useState<string>(todayYmd);

  const inputRefs = useRef<any[]>([]);
  const initializedRef = useRef(false);

  const [refund, setRefund] = useState<RefundFormState>({});
  const modesQ = useAccountingPaymentModes();
  const refundMode = (modesQ.data ?? []).find((m) => m.id === refund.modeId);

  const isDirect = data?.credit_note.payment_mode_category === 'DIRECT_PAYMENT';

  // ── Load accounts (same source as NewJournalVoucher) ──────────────────────
  useEffect(() => {
    (async () => {
      try {
        setAccountsLoading(true);
        setAccountsError(null);
        const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));
        const res = await api.get('/general-ledger/coa/flat', {
          params: { is_active: true, fiscal_period_id: fiscalPeriodId },
        });
        const list: AccountOption[] = (Array.isArray(res.data) ? res.data : res.data?.data || []).map(
          (a: any) => ({
            ...a,
            id: String(a.id),
            code: a.code != null ? String(a.code) : '',
            balance: Number(a.balance || 0),
            currency: a.currency || 'INR',
          }),
        );
        setAccounts(list);
      } catch {
        setAccountsError('Failed to load accounts. Please check your connection or contact admin.');
        setAccounts([]);
      } finally {
        setAccountsLoading(false);
      }
    })();
  }, []);

  // ── Load preview ───────────────────────────────────────────────────────────
  const fetchPreview = () => {
    setLoading(true);
    setError(null);
    initializedRef.current = false;
    getCreditNoteAccountingPreview(creditNoteId)
      .then(setData)
      .catch((err) => {
        console.error('Failed to load accounting preview:', err);
        setError(err?.response?.data?.message || 'Failed to load accounting preview.');
        setData(null);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditNoteId]);

  // ── Seed editable lines from the suggested preview once both preview & accounts are ready ──
  useEffect(() => {
    if (initializedRef.current) return;
    if (!data || accountsLoading) return;

    const seeded: JVLine[] = (data.accountingPreview || []).map((p) => {
      const matched = resolveAccount(p, accounts);

      return {
        key: nextKey(),
        drCr: p.entry_type === 'DEBIT' ? 'Dr' : 'Cr',
        accountId: matched ? matched.id : '',
        accountName: matched ? matched.name : p.account || '',
        accountCode: matched ? matched.code : p.account_code || '',
        amount: Number(p.amount) || 0,
        narration: p.description || '',
      };
    });

    setLines(
      seeded.length >= 2
        ? seeded
        : [
            ...seeded,
            { key: nextKey(), drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
            { key: nextKey(), drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
          ],
    );

    setNarration(
      data.credit_note.return_reason
        ? `Credit Note ${data.credit_note.credit_note_no} — ${data.credit_note.return_reason}`
        : `Credit Note ${data.credit_note.credit_note_no}`,
    );
    setReference(data.credit_note.credit_note_no || '');
    setDate(
      data.credit_note.credit_note_date
        ? String(data.credit_note.credit_note_date).slice(0, 10)
        : todayYmd(),
    );

    initializedRef.current = true;
  }, [data, accounts, accountsLoading]);

  const totalDebit = useMemo(
    () => lines.reduce((s, l) => s + (l.drCr === 'Dr' ? l.amount : 0), 0),
    [lines],
  );
  const totalCredit = useMemo(
    () => lines.reduce((s, l) => s + (l.drCr === 'Cr' ? l.amount : 0), 0),
    [lines],
  );
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const alreadyPosted = data?.credit_note.posting_status === 'POSTED';
  const notApproved = data?.credit_note.approval_status?.toUpperCase() !== 'APPROVED';
  const hasLinkedInvoice = !!data?.credit_note.sales_invoice_id;
  const invoiceVoucherBlocked =
    hasLinkedInvoice &&
    (!data?.invoice_voucher || !data.invoice_voucher.exists || !data.invoice_voucher.is_posted);

  const invoiceVoucherLines: InvoiceVoucherLine[] = data?.invoice_voucher?.lines ?? [];
  const invoiceVoucherTotalDebit = useMemo(
    () => invoiceVoucherLines.reduce((s, l) => s + (Number(l.debit) || 0), 0),
    [invoiceVoucherLines],
  );
  const invoiceVoucherTotalCredit = useMemo(
    () => invoiceVoucherLines.reduce((s, l) => s + (Number(l.credit) || 0), 0),
    [invoiceVoucherLines],
  );

  const linesValid = lines.length >= 2 && lines.every((l) => l.accountId && l.amount > 0);
  const canPost =
    !!data &&
    !alreadyPosted &&
    !notApproved &&
    !invoiceVoucherBlocked &&
    !accountsLoading &&
    !accountsError &&
    (!isDirect || refundIsValid(refund, refundMode)) &&
    isBalanced &&
    linesValid &&
    !!narration.trim();

  const readOnly = alreadyPosted || notApproved || invoiceVoucherBlocked;

  // ── Line editing helpers ───────────────────────────────────────────────────
  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { key: nextKey(), drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) {
      message.warning('At least 2 lines are required');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = (key: string, field: keyof JVLine, value: any) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  };

  const handleAccountSelect = (key: string, accountId: string) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (acc) {
      setLines((prev) =>
        prev.map((l) =>
          l.key === key
            ? { ...l, accountId: acc.id, accountCode: acc.code || '', accountName: acc.name || '' }
            : l,
        ),
      );
    }
  };

  const handlePost = async () => {
    if (!data) return;
    setPosting(true);
    try {
      const result = await postCreditNoteToAccounting(creditNoteId, {
        date,
        reference: reference.trim(),
        narration: narration.trim(),
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration?.trim() || '',
        })),
        ...(isDirect ? { refund: toRefundPayload(refund, refundMode) } : {}),
      });
      if (result.status === 'SUCCESS') {
        message.success(
          result.refundStatus === 'PENDING'
            ? `Credit note ${result.creditNoteNo} posted — refund sent to Cashier for payment confirmation`
            : result.refundStatus === 'PAID'
              ? `Credit note ${result.creditNoteNo} posted and refund settled in the same voucher`
              : `Credit note ${result.creditNoteNo} posted — Journal Entry #${result.journalEntryId}`,
        );
        onPosted?.({ journalEntryId: result.journalEntryId });
        onClose();
      } else {
        message.error(result.error || 'Posting failed.');
      }
    } catch (err: any) {
      console.error('Failed to post credit note:', err);
      message.error(
        err?.response?.data?.message || err?.response?.data?.detail || 'Posting failed.',
      );
    } finally {
      setPosting(false);
    }
  };

  const columns: ColumnsType<JVLine> = [
    { title: 'Sr.', width: 44, render: (_: any, __: any, i: number) => i + 1 },
    {
      title: 'Dr/Cr',
      width: 80,
      render: (_: any, record: JVLine) => (
        <Select
          value={record.drCr}
          disabled={readOnly}
          onChange={(v) => updateLine(record.key, 'drCr', v)}
          style={{ width: '100%' }}
        >
          <Select.Option value="Dr">Dr</Select.Option>
          <Select.Option value="Cr">Cr</Select.Option>
        </Select>
      ),
    },
    {
      title: 'Account',
      width: 340,
      render: (_: any, record: JVLine, idx: number) => (
        <Select
          showSearch
          disabled={readOnly}
          value={record.accountId || undefined}
          placeholder={record.accountName || 'Select account'}
          onChange={(v) => handleAccountSelect(record.key, v)}
          filterOption={(input, option) =>
            String(option?.label ?? '')
              .toLowerCase()
              .includes(input.toLowerCase())
          }
          style={{ width: '100%' }}
          ref={(el) => {
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].select = el;
          }}
        >
          {accounts
            .filter((a) => a.allow_posting && !a.is_group)
            .map((a) => (
              <Select.Option key={a.id} value={a.id} label={`${a.code} ${a.name}`.trim()}>
                {a.code ? `${a.code} - ` : ''}
                {a.name}
              </Select.Option>
            ))}
        </Select>
      ),
    },
    {
      title: 'Debit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: JVLine) => (
        <InputNumber
          min={0}
          precision={2}
          disabled={readOnly || record.drCr !== 'Dr'}
          value={record.drCr === 'Dr' ? record.amount : 0}
          onChange={(v) => record.drCr === 'Dr' && updateLine(record.key, 'amount', Number(v) || 0)}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'Credit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: JVLine) => (
        <InputNumber
          min={0}
          precision={2}
          disabled={readOnly || record.drCr !== 'Cr'}
          value={record.drCr === 'Cr' ? record.amount : 0}
          onChange={(v) => record.drCr === 'Cr' && updateLine(record.key, 'amount', Number(v) || 0)}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'Narration',
      render: (_: any, record: JVLine) => (
        <Input
          disabled={readOnly}
          value={record.narration}
          onChange={(e) => updateLine(record.key, 'narration', e.target.value)}
          placeholder="Optional line narration"
        />
      ),
    },
    {
      title: '',
      width: 40,
      render: (_: any, record: JVLine) =>
        !readOnly && lines.length > 2 ? (
          <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeLine(record.key)} />
        ) : null,
    },
  ];

  const invoiceVoucherColumns: ColumnsType<InvoiceVoucherLine> = [
    { title: 'Sr.', width: 44, render: (_: any, __: any, i: number) => i + 1 },
    {
      title: 'Account',
      render: (_: any, l: InvoiceVoucherLine) =>
        `${l.account_code ? l.account_code + ' - ' : ''}${l.account_name ?? '—'}`,
    },
    {
      title: 'Debit',
      width: 130,
      align: 'right' as const,
      render: (_: any, l: InvoiceVoucherLine) => (l.debit > 0 ? fmt(l.debit) : ''),
    },
    {
      title: 'Credit',
      width: 130,
      align: 'right' as const,
      render: (_: any, l: InvoiceVoucherLine) => (l.credit > 0 ? fmt(l.credit) : ''),
    },
    {
      title: 'Description',
      render: (_: any, l: InvoiceVoucherLine) => l.description || '—',
    },
  ];

  const renderInvoiceVoucherTag = () => {
    if (!hasLinkedInvoice) return <Tag color="default">No linked invoice</Tag>;
    const v = data?.invoice_voucher;
    if (!v || !v.exists) return <Tag color="red">Not created</Tag>;
    if (!v.is_posted) return <Tag color="gold">Draft ({v.voucher_number})</Tag>;
    return (
      <Tag color="blue" icon={<FileTextOutlined />}>
        {v.voucher_number} — Posted
      </Tag>
    );
  };

  return (
    <Modal
      open
      onCancel={onClose}
      title={`Accounting Entry — Credit Note ${data?.credit_note.credit_note_no ?? ''}`}
      width={1200}
      footer={
        <Space>
          <Button onClick={onClose}>Close</Button>
          <Popconfirm
            title="Post this credit note to accounting?"
            description="This will create a journal entry and reduce the customer's outstanding balance. This cannot be undone from here."
            onConfirm={handlePost}
            okText="Post"
            disabled={!canPost}
          >
            <Button type="primary" loading={posting} disabled={!canPost}>
              {alreadyPosted ? 'Already Posted' : 'Post to Accounting'}
            </Button>
          </Popconfirm>
        </Space>
      }
      maskClosable={false}
    >
      <Spin spinning={loading || accountsLoading}>
        {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
        {accountsError && (
          <Alert type="error" message={accountsError} showIcon style={{ marginBottom: 16 }} />
        )}

        {data && (
          <>
            {alreadyPosted && (
              <Alert
                type="success"
                icon={<CheckCircleFilled />}
                message="This credit note has already been posted to accounting."
                showIcon
                style={{ marginBottom: 16 }}
              />
            )}
            {!alreadyPosted && notApproved && (
              <Alert
                type="warning"
                message={`Cannot post — credit note status is "${data.credit_note.approval_status ?? 'PENDING'}", not APPROVED.`}
                showIcon
                style={{ marginBottom: 16 }}
              />
            )}
            {!alreadyPosted && !notApproved && invoiceVoucherBlocked && (
              <Alert
                type="warning"
                message={
                  !data.invoice_voucher || !data.invoice_voucher.exists
                    ? `Cannot post — invoice ${data.credit_note.sales_invoice_no ?? data.credit_note.sales_invoice_id} has no accounting voucher yet. Post the invoice to accounting first.`
                    : `Cannot post — invoice voucher ${data.invoice_voucher.voucher_number} exists but is still a draft (not posted).`
                }
                showIcon
                style={{ marginBottom: 16 }}
              />
            )}
            {!readOnly && !isBalanced && (totalDebit > 0 || totalCredit > 0) && (
              <Alert
                type="error"
                message="Voucher is out of balance"
                description={
                  <div>
                    Total Debit: {fmt(totalDebit)} &nbsp;|&nbsp; Total Credit: {fmt(totalCredit)}
                    <br />
                    <strong>Difference: {fmt(Math.abs(totalDebit - totalCredit))}</strong>
                  </div>
                }
                showIcon
                style={{ marginBottom: 16 }}
              />
            )}

            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Credit Note No">
                {data.credit_note.credit_note_no || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Credit Note Date">
                {fmtDate(data.credit_note.credit_note_date)}
              </Descriptions.Item>
              <Descriptions.Item label="Client">
                {data.credit_note.client_name || `#${data.credit_note.client_id ?? '—'}`}
              </Descriptions.Item>
              <Descriptions.Item label="Against Invoice">
                {data.credit_note.sales_invoice_no || 'Not linked'}
              </Descriptions.Item>
              <Descriptions.Item label="Payment Mode Category" span={2}>
                <Tag color={isDirect ? 'orange' : 'green'}>{isDirect ? 'Direct Payment' : 'Manage Outstanding'}</Tag>
                <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                  {isDirect ? 'Company pays the client. Invoice outstanding is not changed.'
                            : "Updates the client's outstanding in the ledger."}
                </Text>
              </Descriptions.Item>
              <Descriptions.Item label="Invoice Voucher" span={2}>
                {renderInvoiceVoucherTag()}
                {data.invoice_voucher?.posted_at && (
                  <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                    Posted {fmtDate(data.invoice_voucher.posted_at)}
                  </Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Final Amount">
                <Text strong>{fmt(data.credit_note.final_amount)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <Tag color={alreadyPosted ? 'green' : 'orange'}>{data.credit_note.posting_status}</Tag>
              </Descriptions.Item>
            </Descriptions>

            {invoiceVoucherLines.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <InvoiceVoucherPanel
                  voucher={data.invoice_voucher ?? null}
                  invoiceNo={data.credit_note.sales_invoice_no}
                />
              </div>
            )}

            {isDirect && !readOnly && !alreadyPosted && (
              <CreditNoteRefundFields
                value={refund}
                onChange={setRefund}
                disabled={readOnly}
                amountLabel={fmt(data.credit_note.final_amount)}
              />
            )}

            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                padding: '10px 14px',
                marginBottom: 16,
                fontSize: 13,
              }}
            >
              <Space split={<ArrowRightOutlined style={{ color: '#94a3b8', fontSize: 11 }} />} wrap>
                <span><Text type="secondary">Credit Amount: </Text><Text strong>{fmt(data.credit_note.final_amount)}</Text></span>
                {isDirect ? (
                  <span><Text type="secondary">Refund to Client: </Text>
                    <Text strong style={{ color: '#d97706' }}>{fmt(data.allocation.refund_amount)}</Text></span>
                ) : (
                  <>
                    <span><Text type="secondary">Applied to Invoice: </Text>
                      <Text strong style={{ color: '#059669' }}>{fmt(data.allocation.applied_to_invoice)}</Text></span>
                    {data.allocation.excess_to_on_account > 0 && (
                      <span><Text type="secondary">Parked On-Account: </Text>
                        <Text strong style={{ color: '#d97706' }}>{fmt(data.allocation.excess_to_on_account)}</Text></span>
                    )}
                  </>
                )}
              </Space>
            </div>

            <Row gutter={16} style={{ marginBottom: 8 }}>
              <Col span={6}>
                <Form.Item label="Date" style={{ marginBottom: 8 }}>
                  <Input
                    type="date"
                    value={date}
                    disabled={readOnly}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Reference" style={{ marginBottom: 8 }}>
                  <Input
                    value={reference}
                    disabled={readOnly}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item label="Narration" style={{ marginBottom: 8 }}>
                  <Input
                    value={narration}
                    disabled={readOnly}
                    onChange={(e) => setNarration(e.target.value)}
                  />
                </Form.Item>
              </Col>
            </Row>

            {isDirect && (data.allocation.outstanding_on_invoice ?? 0) > 0.01 && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message="This invoice still has an outstanding balance. Direct Payment refunds cash without reducing the invoice outstanding balance."
              />
            )}

            <Table<JVLine>
              columns={columns}
              dataSource={lines}
              rowKey="key"
              size="small"
              pagination={false}
              bordered
              scroll={{ x: 'max-content' }}
            />

            <div style={{ marginTop: 16, textAlign: 'right' }}>
              <Space size="large">
                <div>
                  <Text strong>Total Debit</Text>
                  <div style={{ fontSize: 20, color: '#52c41a', fontWeight: 600 }}>{fmt(totalDebit)}</div>
                </div>
                <div>
                  <Text strong>Total Credit</Text>
                  <div style={{ fontSize: 20, color: '#f5222d', fontWeight: 600 }}>{fmt(totalCredit)}</div>
                </div>
              </Space>
            </div>

            {!readOnly && (
              <div style={{ marginTop: 16, textAlign: 'right' }}>
                <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
                  Add Line
                </Button>
              </div>
            )}
          </>
        )}
      </Spin>
    </Modal>
  );
};

export default SalesCreditNoteAccountingModal;