// frontend/src/features/sales-credit-note/SalesCreditNoteAccountingModal.tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import dayjs from 'dayjs';
import {
  Modal,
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
  Row,
  Col,
  Form,
  Collapse,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleFilled,
  CloseCircleFilled,
  ExclamationCircleFilled,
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

const { Text, Title } = Typography;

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
    const leading = label.match(/^(\d{3,})\s*[-–]?\s*/);
    if (leading) {
      const byLeading = accounts.find((a) => a.code === leading[1]);
      if (byLeading) return byLeading;
    }

    const paren = label.match(/\((\d{3,})\)/);
    if (paren) {
      const byParen = accounts.find((a) => a.code === paren[1]);
      if (byParen) return byParen;
    }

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

const SECTION_TITLE: React.CSSProperties = { fontSize: 12, fontWeight: 600, marginBottom: 4, display: 'block' };

const SalesCreditNoteAccountingModal: React.FC<Props> = ({ creditNoteId, onClose, onPosted }) => {
  const [data, setData] = useState<CreditNoteAccountingPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [lines, setLines] = useState<JVLine[]>([]);
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [date, setDate] = useState<string>(todayYmd);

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
    // Parse in local time. Slicing the raw string takes the UTC date, which is one day
    // off when the API returns a timestamp such as 2026-12-15T22:00:00.000Z.
    const cnDate = dayjs(data.credit_note.credit_note_date);
    setDate(cnDate.isValid() ? cnDate.format('YYYY-MM-DD') : todayYmd());

    initializedRef.current = true;
  }, [data, accounts, accountsLoading]);

  const totalDebit = useMemo(() => lines.reduce((s, l) => s + (l.drCr === 'Dr' ? l.amount : 0), 0), [lines]);
  const totalCredit = useMemo(() => lines.reduce((s, l) => s + (l.drCr === 'Cr' ? l.amount : 0), 0), [lines]);
  const difference = Math.abs(totalDebit - totalCredit);
  const isBalanced = difference < 0.01;

  const alreadyPosted = data?.credit_note.posting_status === 'POSTED';
  const notApproved = data?.credit_note.approval_status?.toUpperCase() !== 'APPROVED';
  const hasLinkedInvoice = !!data?.credit_note.sales_invoice_id;
  const invoiceVoucherBlocked =
    hasLinkedInvoice &&
    (!data?.invoice_voucher || !data.invoice_voucher.exists || !data.invoice_voucher.is_posted);

  const invoiceVoucherLines: InvoiceVoucherLine[] = data?.invoice_voucher?.lines ?? [];

  const linesValid = lines.length >= 2 && lines.every((l) => l.accountId && l.amount > 0);
  const refundOk = !isDirect || refundIsValid(refund, refundMode);
  const canPost =
    !!data &&
    !alreadyPosted &&
    !notApproved &&
    !invoiceVoucherBlocked &&
    !accountsLoading &&
    !accountsError &&
    refundOk &&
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
      setConfirmOpen(false);
    }
  };

  // ── Checklist chips ("Before you post") ────────────────────────────────────
  const checks: { ok: boolean; label: string }[] = [];
  if (data) {
    checks.push({
      ok: !notApproved,
      label: notApproved
        ? `Status is ${data.credit_note.approval_status ?? 'PENDING'} — must be Approved`
        : 'Credit note approved',
    });
    if (hasLinkedInvoice) {
      const v = data.invoice_voucher;
      checks.push({
        ok: !invoiceVoucherBlocked,
        label: !v || !v.exists
          ? 'Invoice voucher missing — post the invoice first'
          : !v.is_posted
            ? `Invoice voucher ${v.voucher_number} is still a draft`
            : `Invoice voucher ${v.voucher_number} posted`,
      });
    }
    if (isDirect) {
      checks.push({
        ok: refundOk,
        label: refundOk ? 'Refund details complete' : 'Choose how the refund is paid',
      });
    }
    checks.push({
      ok: linesValid && isBalanced,
      label: !linesValid
        ? 'Choose an account for every line'
        : !isBalanced
          ? `Entry is out of balance by ${fmt(difference)}`
          : 'Entry balanced',
    });
  }

  // ── Plain-language summary of what posting does ────────────────────────────
  const impactText = data
    ? isDirect
      ? `Creates a journal entry and refunds ${fmt(data.allocation.refund_amount)} to the client. The invoice's outstanding balance is not changed.`
      : `Creates a journal entry and reduces the client's outstanding by ${fmt(data.allocation.applied_to_invoice)}.${
          data.allocation.excess_to_on_account > 0
            ? ` ${fmt(data.allocation.excess_to_on_account)} is kept as on-account credit.`
            : ''
        }`
    : '';

  // ── Journal table (always editable unless the note is locked) ──────────────
  const editColumns: ColumnsType<JVLine> = [
    {
      title: 'Dr/Cr',
      width: 70,
      render: (_: any, record: JVLine) => (
        <Select
          size="small"
          disabled={readOnly}
          value={record.drCr}
          onChange={(v) => updateLine(record.key, 'drCr', v)}
          style={{ width: '100%' }}
          options={[
            { value: 'Dr', label: 'Dr' },
            { value: 'Cr', label: 'Cr' },
          ]}
        />
      ),
    },
    {
      title: 'Account',
      render: (_: any, record: JVLine) => (
        <Select
          size="small"
          showSearch
          disabled={readOnly}
          status={record.accountId ? undefined : 'warning'}
          value={record.accountId || undefined}
          placeholder={record.accountName || 'Select account'}
          onChange={(v) => handleAccountSelect(record.key, v)}
          filterOption={(input, option) =>
            String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())
          }
          style={{ width: '100%' }}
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
      width: 125,
      align: 'right' as const,
      render: (_: any, record: JVLine) => (
        <InputNumber
          size="small"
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
      width: 125,
      align: 'right' as const,
      render: (_: any, record: JVLine) => (
        <InputNumber
          size="small"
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
      title: '',
      width: 32,
      render: (_: any, record: JVLine) =>
        !readOnly && lines.length > 2 ? (
          <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => removeLine(record.key)} />
        ) : null,
    },
  ];

  // Compact look + a clearly visible checkbox border (the refund component's checkbox was barely visible)
  const compactCss = `
    .cn-post-modal .ant-modal-body { padding-top: 8px; }
    .cn-post-modal .ant-form-item-label { padding-bottom: 2px; }
    .cn-post-modal .ant-form-item-label > label { font-size: 12px; height: 20px; }
    .cn-post-modal .ant-table-small .ant-table-thead > tr > th,
    .cn-post-modal .ant-table-small .ant-table-tbody > tr > td { padding: 4px 6px; }
    .cn-post-modal .ant-checkbox-inner { border: 2px solid #1677ff; background: #fff; }
    .cn-post-modal .ant-checkbox-checked .ant-checkbox-inner { background: #1677ff; border-color: #1677ff; }
    .cn-post-modal .ant-checkbox-disabled .ant-checkbox-inner { border-color: #bfbfbf; }
  `;

  return (
    <>
      <Modal
        open
        onCancel={onClose}
        centered
        width={1000}
        maskClosable={false}
        rootClassName="cn-post-modal"
        title={<span style={{ fontSize: 15 }}>Post credit note {data?.credit_note.credit_note_no ?? ''} to accounting</span>}
        styles={{ body: { maxHeight: 'calc(100vh - 200px)', overflowY: 'auto', paddingRight: 6 } }}
        footer={
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {data && !alreadyPosted && (canPost ? 'Ready to post' : 'Fix the items marked in red to continue')}
            </Text>
            <Space>
              <Button onClick={onClose}>Close</Button>
              <Button type="primary" loading={posting} disabled={!canPost} onClick={() => setConfirmOpen(true)}>
                {alreadyPosted ? 'Already posted' : 'Post to accounting'}
              </Button>
            </Space>
          </div>
        }
      >
        <style>{compactCss}</style>
        <Spin spinning={loading || accountsLoading}>
          {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 8 }} />}
          {accountsError && <Alert type="error" message={accountsError} showIcon style={{ marginBottom: 8 }} />}

          {data && (
            <div style={{ display: 'grid', gap: 10 }}>
              {/* Summary + checks in one card */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '8px 12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <Text strong style={{ fontSize: 14 }}>
                      {data.credit_note.client_name || `Client #${data.credit_note.client_id ?? '—'}`}
                    </Text>
                    <div>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {data.credit_note.credit_note_no} · {fmtDate(data.credit_note.credit_note_date)}
                        {data.credit_note.sales_invoice_no ? ` · against ${data.credit_note.sales_invoice_no}` : ''}
                      </Text>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <Text type="secondary" style={{ fontSize: 11 }}>Credit amount</Text>
                    <div style={{ fontSize: 18, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: 1.2 }}>
                      {fmt(data.credit_note.final_amount)}
                    </div>
                  </div>
                </div>

                {alreadyPosted ? (
                  <Alert
                    type="success"
                    icon={<CheckCircleFilled />}
                    showIcon
                    style={{ marginTop: 8, padding: '4px 10px' }}
                    message="This credit note has already been posted to accounting."
                  />
                ) : (
                  <>
                    <Space size={[4, 4]} wrap style={{ marginTop: 6 }}>
                      <Tag color={isDirect ? 'orange' : 'green'} style={{ margin: 0, fontSize: 11 }}>
                        {isDirect ? 'Direct payment (refund)' : 'Manage outstanding'}
                      </Tag>
                      {checks.map((c) => (
                        <Tag
                          key={c.label}
                          color={c.ok ? 'success' : 'error'}
                          icon={c.ok ? <CheckCircleFilled /> : <CloseCircleFilled />}
                          style={{ margin: 0, fontSize: 11 }}
                        >
                          {c.label}
                        </Tag>
                      ))}
                    </Space>
                    <div style={{ marginTop: 6, fontSize: 12 }}>
                      <Text type="secondary">
                        {impactText}
                        {isDirect && (data.allocation.outstanding_on_invoice ?? 0) > 0.01
                          ? ` The invoice still has ${fmt(data.allocation.outstanding_on_invoice)} outstanding; a direct refund does not reduce it.`
                          : ''}
                      </Text>
                    </div>
                  </>
                )}
              </div>

              {/* Refund (direct payment only) */}
              {isDirect && !readOnly && !alreadyPosted && (
                <div>
                  <Text style={SECTION_TITLE}>How will the refund be paid?</Text>
                  <CreditNoteRefundFields
                    value={refund}
                    onChange={setRefund}
                    disabled={readOnly}
                    amountLabel={fmt(data.credit_note.final_amount)}
                  />
                </div>
              )}

              {/* Posting details: one row */}
              <Form layout="vertical" size="small" component={false}>
                <Row gutter={8}>
                  <Col xs={24} sm={5}>
                    <Form.Item label="Posting date" style={{ marginBottom: 0 }}>
                      <Input type="date" value={date} disabled={readOnly} onChange={(e) => setDate(e.target.value)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item label="Description" style={{ marginBottom: 0 }}>
                      <Input value={narration} disabled={readOnly} onChange={(e) => setNarration(e.target.value)} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={7}>
                    <Form.Item label="Reference" style={{ marginBottom: 0 }}>
                      <Input value={reference} disabled={readOnly} onChange={(e) => setReference(e.target.value)} />
                    </Form.Item>
                  </Col>
                </Row>
              </Form>

              {/* Journal entry — always editable */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={{ ...SECTION_TITLE, marginBottom: 0 }}>Journal entry that will be created</Text>
                  {!readOnly && (
                    <Button size="small" type="dashed" icon={<PlusOutlined />} onClick={addLine}>
                      Add line
                    </Button>
                  )}
                </div>

                <Table<JVLine>
                  columns={editColumns}
                  dataSource={lines}
                  rowKey="key"
                  size="small"
                  pagination={false}
                  bordered
                  scroll={{ x: 'max-content' }}
                  onRow={(r) => ({ style: !r.accountId && !readOnly ? { background: '#fffbe6' } : undefined })}
                />

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginTop: 6, gap: 14, flexWrap: 'wrap' }}>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Debit <Text strong>{fmt(totalDebit)}</Text>
                  </Text>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Credit <Text strong>{fmt(totalCredit)}</Text>
                  </Text>
                  {isBalanced ? (
                    <Tag color="success" icon={<CheckCircleFilled />} style={{ margin: 0, fontSize: 11 }}>
                      Balanced
                    </Tag>
                  ) : (
                    <Tag color="error" icon={<CloseCircleFilled />} style={{ margin: 0, fontSize: 11 }}>
                      Out by {fmt(difference)}
                    </Tag>
                  )}
                </div>
              </div>

              {invoiceVoucherLines.length > 0 && (
                <Collapse
                  size="small"
                  items={[
                    {
                      key: 'invoice-voucher',
                      label: `View the original invoice voucher${
                        data.invoice_voucher?.voucher_number ? ` (${data.invoice_voucher.voucher_number})` : ''
                      }`,
                      children: (
                        <InvoiceVoucherPanel
                          voucher={data.invoice_voucher ?? null}
                          invoiceNo={data.credit_note.sales_invoice_no}
                        />
                      ),
                    },
                  ]}
                />
              )}
            </div>
          )}
        </Spin>
      </Modal>

      {/* Confirmation — centered on screen */}
      <Modal
        open={confirmOpen}
        centered
        width={420}
        closable={false}
        maskClosable={false}
        title={null}
        okText="Post"
        cancelText="Cancel"
        confirmLoading={posting}
        cancelButtonProps={{ disabled: posting }}
        onOk={handlePost}
        onCancel={() => setConfirmOpen(false)}
        styles={{ footer: { textAlign: 'center' } }}
      >
        <div style={{ textAlign: 'center', padding: '8px 8px 0' }}>
          <ExclamationCircleFilled style={{ fontSize: 28, color: '#faad14' }} />
          <Title level={5} style={{ margin: '10px 0 6px' }}>
            Post this credit note to accounting?
          </Title>
          <Text type="secondary">
            {isDirect
              ? 'This will create a journal entry and record the refund to the client.'
              : "This will create a journal entry and reduce the customer's outstanding balance."}{' '}
            This cannot be undone from here.
          </Text>
        </div>
      </Modal>
    </>
  );
};

export default SalesCreditNoteAccountingModal;