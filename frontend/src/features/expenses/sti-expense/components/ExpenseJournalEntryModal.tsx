// src/features/expenses/sti-expense/components/ExpenseJournalEntryModal.tsx
//
// Opened from Expense → SI Expenses → Book Expense.
// Lets an accountant manually prepare a Journal Entry against one Expense,
// deciding which ledgers to debit before it is later posted to the
// General Ledger.
//
// This intentionally reuses the design, API integration pattern,
// validations, and Chart of Accounts loading from the existing
// NewJournalVoucher.tsx (frontend/src/features/general-ledger/vouchers/).
// NewJournalVoucher.tsx itself is NOT modified — the shared pieces
// (account loading/filtering, totals, formatting, journal-line model)
// live in expenseJournal.utils.ts / expenseJournal.types.ts so both
// screens stay in sync without duplicating logic.
//
// Post Voucher calls bookExpense() which creates the voucher, posts to GL,
// and marks the expense accounting_status as POSTED. Save Draft remains
// UI-only until draft persistence is implemented on the backend.

import React, { useEffect, useRef, useState } from 'react';
import { todayYmd } from '@/lib/dateFormat';
import {
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  Button,
  Table,
  Space,
  Alert,
  Spin,
  Tooltip,
  Row,
  Col,
  Typography,
  Descriptions,
  Tag,
  message,
} from 'antd';
import {
  FileTextOutlined,
  PlusOutlined,
  DeleteOutlined,
  SaveOutlined,
  SendOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
// This file lives at src/features/expenses/sti-expense/components/, one
// level deeper than NewJournalVoucher.tsx (src/features/general-ledger/vouchers/),
// so it needs one extra "../" to reach src/lib/api.
import api from '../../../../lib/api';
import { bookExpense } from '../api/expenseApi';

import type {
  AccountOption,
  ExpenseJournalEntryModalProps,
  JournalLine,
} from '../types/expenseJournal.types';
import {
  calculateTotals,
  createDefaultLines,
  exceedsExpenseAmount,
  filterPostingAccounts,
  formatAmount,
  generateDraftVoucherNumber,
  getNextLineKey,
} from '../utils/expenseJournal.utils';
import LedgerOptionRow from './LedgerOptionRow';

const { Title, Text } = Typography;

const STATUS_COLOR: Record<string, string> = {
  Pending: 'orange',
  Paid: 'green',
  Cancelled: 'red',
};

const ExpenseJournalEntryModal: React.FC<ExpenseJournalEntryModalProps> = ({
  open,
  expense,
  onClose,
  onSuccess,
  bookFn = bookExpense,
  requireFullAmount = false,
}) => {
  const [form] = Form.useForm<{ voucherDate: string; narration: string; receivedByName: string; }>();

  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [lines, setLines] = useState<JournalLine[]>(createDefaultLines());
  const [saving, setSaving] = useState<'draft' | 'post' | null>(null);

  const inputRefs = useRef<any[]>([]);

  const voucherNumber = expense ? generateDraftVoucherNumber(expense.expenseNo) : '';
  const { totalDebit, totalCredit, difference, isBalanced } = calculateTotals(lines);
  const expenseAmount = expense?.amount ?? 0;
  const overExpenseAmount = exceedsExpenseAmount(totalDebit, expenseAmount);

  // ── Reset / initialise on open, exactly like NewJournalVoucher.tsx ─────
  // Narration is pre-filled from the expense's R2 remark (still editable
  // by the accountant — this only seeds the field).
  useEffect(() => {
    if (open && expense) {
      form.setFieldsValue({
        voucherDate: todayYmd(),
        narration: expense.narration || '',
        receivedByName: '',           // or a default if you have one
      });
      setLines(createDefaultLines());
    }
    if (!open) {
      form.resetFields();
      setLines(createDefaultLines());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense]);

  // ── Reuse the exact same COA loading logic as NewJournalVoucher.tsx ────
  useEffect(() => {
    if (!open) return;
    fetchAccountsAndBalances();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const fetchAccountsAndBalances = async () => {
    try {
      setAccountsLoading(true);
      setAccountsError(null);
      const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));

      const accRes = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id: fiscalPeriodId,
        },
      });

      const accList: AccountOption[] = (Array.isArray(accRes.data) ? accRes.data : accRes.data?.data || []).map(
        (a: any) => ({
          ...a,
          id: String(a.id),
          balance: Number(a.balance || 0),
          currency: a.currency || 'INR',
        }),
      );
      setAccounts(Array.isArray(accList) ? accList : []);
    } catch (err) {
      setAccountsError('Failed to load accounts. Please check your connection or contact admin.');
      message.error('Failed to load accounts');
      setAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  };

  // ── Line management (same behaviour as NewJournalVoucher.tsx) ──────────
  const addLine = () => {
    const newKey = getNextLineKey(lines);
    setLines((prev) => [
      ...prev,
      {
        key: newKey,
        drCr: 'Dr',
        accountId: '',
        accountName: '',
        accountCode: '',
        amount: 0,
        narration: '',
      },
    ]);

    setTimeout(() => {
      const newIndex = lines.length;
      if (inputRefs.current[newIndex]?.select?.focus) {
        inputRefs.current[newIndex].select.focus();
      }
    }, 100);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) {
      message.warning('At least 2 lines are required');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const updateLine = (key: string, field: keyof JournalLine, value: any) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  };

  const handleAccountSelect = (key: string, accountId: string, index: number) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (acc) {
      updateLine(key, 'accountId', acc.id);
      updateLine(key, 'accountCode', acc.code || '');
      updateLine(key, 'accountName', acc.name || '');

      setTimeout(() => {
        const ref = inputRefs.current[index];
        if (ref?.debit?.focus) {
          ref.debit.focus();
        }
      }, 80);
    }
  };

  const focusNextField = (currentIndex: number, field: 'account' | 'amount') => {
    if (field === 'account') {
      const ref = inputRefs.current[currentIndex + 1];
      if (ref?.select?.focus) {
        ref.select.focus();
      } else {
        addLine();
      }
    } else if (field === 'amount') {
      const ref = inputRefs.current[currentIndex];
      if (ref?.[lines[currentIndex].drCr.toLowerCase()]?.focus) {
        ref[lines[currentIndex].drCr.toLowerCase()].focus();
      }
    }
  };

  // ── Keyboard shortcuts (same as NewJournalVoucher.tsx) ──────────────────
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveDraft();
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines, isBalanced, overExpenseAmount]);

  // ── Validation shared by Save Draft / Post Voucher ──────────────────────
  const validateVoucher = async (): Promise<boolean> => {
    try {
      await form.validateFields();
    } catch {
      return false;
    }

    if (lines.length < 2) {
      message.error('At least two lines are required');
      return false;
    }
    if (lines.some((l) => !l.accountId || l.amount <= 0)) {
      message.error('All lines must have an account and amount > 0');
      return false;
    }
    if (!isBalanced) {
      message.error('Debit and Credit totals must be equal');
      return false;
    }
    if (overExpenseAmount) {
      message.error('Expense amount exceeded.');
      return false;
    }
    if (
      requireFullAmount &&
      Math.abs(totalDebit - expenseAmount) > 0.01
    ) {
      message.error('Debit total must equal the merged payment amount.');
      return false;
    }
    return true;
  };

  // ── Save Draft: still UI-only until draft persistence is implemented ────
  const handleSaveDraft = async () => {
    const ok = await validateVoucher();
    if (!ok) return;
    setSaving('draft');
    setTimeout(() => {
      message.success('Draft voucher saved.');
      setSaving(null);
      onSuccess?.('draft');
      onClose();
    }, 300);
  };

  // ── Post Voucher: create JE + post to GL via bookExpense ────────────────
  const handlePostVoucher = async () => {
    const ok = await validateVoucher();
    if (!ok) return;

    try {
      setSaving('post');

      const values = await form.validateFields();

      const fiscalPeriodId = Number(
        localStorage.getItem('current_fiscal_period_id'),
      );

      const payload = {
        voucher_date: values.voucherDate,
        fiscal_period_id: fiscalPeriodId,
        narration: values.narration,
        received_by_name: values.receivedByName,

        lines: lines.map((line) => ({
          account_id: Number(line.accountId),
          debit: line.drCr === 'Dr' ? line.amount : 0,
          credit: line.drCr === 'Cr' ? line.amount : 0,
          line_narration: line.narration || '',
        })),
      };

      const result = await bookFn(Number(expense!.id), payload);

      message.success(result.message ?? 'Expense booked successfully.');

      onSuccess?.('posted');
      onClose();
    } catch (err: any) {
      message.error(
        err?.response?.data?.message ?? 'Failed to book expense.',
      );
    } finally {
      setSaving(null);
    }
  };

  const canSave =
    !saving &&
    !accountsLoading &&
    !accountsError &&
    lines.length >= 2 &&
    isBalanced &&
    (!requireFullAmount || Math.abs(totalDebit - expenseAmount) <= 0.01) &&
    lines.every((l) => l.accountId && l.amount > 0);

  const columns = [
    {
      title: 'Sr.',
      width: 50,
      render: (_: any, __: any, i: number) => i + 1,
    },
    {
      title: 'Dr/Cr',
      width: 80,
      render: (_: any, record: JournalLine) => (
        <Select
          value={record.drCr}
          onChange={(v) => updateLine(record.key, 'drCr', v)}
          style={{ width: '100%' }}
        >
          <Select.Option value="Dr">Dr</Select.Option>
          <Select.Option value="Cr">Cr</Select.Option>
        </Select>
      ),
    },
    {
      title: 'Ledger',
      width: 400,
      render: (_: any, record: JournalLine, idx: number) => (
        <Select
          showSearch
          value={record.accountId || undefined}
          onChange={(v) => handleAccountSelect(record.key, v, idx)}
          placeholder="Select ledger"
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
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              focusNextField(idx, 'amount');
            }
          }}
        >
          {filterPostingAccounts(accounts).map((a) => {
            const idStr = a.id != null ? String(a.id) : '';
            const codeStr = a.code != null ? String(a.code) : '';
            const nameStr = a.name != null ? String(a.name) : '';
            return (
              <Select.Option
                key={idStr}
                value={idStr}
                label={`${codeStr} ${nameStr}`.trim()}
              >
                <LedgerOptionRow account={a} />
              </Select.Option>
            );
          })}
        </Select>
      ),
    },
    {
      title: 'Debit',
      width: 140,
      align: 'right' as const,
      render: (_: any, record: JournalLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Dr' ? record.amount : 0}
          disabled={record.drCr !== 'Dr'}
          onChange={(v) => {
            if (record.drCr === 'Dr')
              updateLine(record.key, 'amount', Number(v) || 0);
          }}
          style={{ width: '100%' }}
          ref={(el) => {
            const idx = lines.findIndex((l) => l.key === record.key);
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].debit = el;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const idx = lines.findIndex((l) => l.key === record.key);
              focusNextField(idx, 'account');
            }
          }}
        />
      ),
    },
    {
      title: 'Credit',
      width: 140,
      align: 'right' as const,
      render: (_: any, record: JournalLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Cr' ? record.amount : 0}
          disabled={record.drCr !== 'Cr'}
          onChange={(v) => {
            if (record.drCr === 'Cr')
              updateLine(record.key, 'amount', Number(v) || 0);
          }}
          style={{ width: '100%' }}
          ref={(el) => {
            const idx = lines.findIndex((l) => l.key === record.key);
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].credit = el;
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const idx = lines.findIndex((l) => l.key === record.key);
              focusNextField(idx, 'account');
            }
          }}
        />
      ),
    },
    {
      title: 'Narration',
      render: (_: any, record: JournalLine) => (
        <Input
          value={record.narration}
          onChange={(e) => updateLine(record.key, 'narration', e.target.value)}
          placeholder="Optional line narration"
        />
      ),
    },
    {
      title: '',
      width: 50,
      render: (_: any, record: JournalLine) =>
        lines.length > 2 ? (
          <Tooltip title="Delete line">
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => removeLine(record.key)}
            />
          </Tooltip>
        ) : null,
    },
  ];

  if (!open || !expense) return null;

  return (
    <Modal
      title={
        <Space>
          <FileTextOutlined />
          <span>Journal Entry</span>
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={1280}
      centered
      maskClosable={false}
      destroyOnClose
      footer={[
        <Button key="cancel" onClick={onClose} disabled={!!saving}>
          Cancel
        </Button>,
        <Button
          key="draft"
          icon={<SaveOutlined />}
          loading={saving === 'draft'}
          disabled={!canSave || saving === 'post'}
          onClick={handleSaveDraft}
        >
          Save Draft
        </Button>,
        <Button
          key="post"
          type="primary"
          icon={<SendOutlined />}
          loading={saving === 'post'}
          disabled={!canSave || saving === 'draft'}
          onClick={handlePostVoucher}
        >
          Post Voucher
        </Button>,
      ]}
    >
      <Spin spinning={accountsLoading}>
        {accountsError && (
          <Alert
            message={accountsError}
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        {/* ── Expense header (read only) ────────────────────────────── */}
        <Descriptions
          size="small"
          column={5}
          bordered
          style={{ marginBottom: 20 }}
        >
          <Descriptions.Item label="Reference No">
            {expense.expenseNo}
          </Descriptions.Item>
          <Descriptions.Item label="Expense Date">
            {dayjs(expense.expenseDate).format('DD/MM/YYYY')}
          </Descriptions.Item>
          <Descriptions.Item label="Client">{expense.client}</Descriptions.Item>
          <Descriptions.Item label="Amount">
            <Text strong>{formatAmount(expenseAmount)}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Status">
            <Tag color={STATUS_COLOR[expense.status] || 'default'}>
              {expense.status}
            </Tag>
          </Descriptions.Item>
        </Descriptions>

        <Form form={form} layout="vertical">
          {/* ── Voucher details ─────────────────────────────────────── */}
          <Row gutter={16}>
            <Col span={6}>
              <Form.Item
                label="Voucher Date"
                name="voucherDate"
                rules={[{ required: true, message: 'Voucher date is required' }]}
              >
                <Input type="date" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher Number">
                <Input
                  value={voucherNumber}
                  readOnly
                  style={{ background: '#fafafa' }}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher Type">
                <Input
                  value="Cash Payment"
                  readOnly
                  style={{ background: '#fafafa', fontWeight: 500 }}
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Auto-filled from the expense's R2 remark; still editable. */}
          <Form.Item
            label="Narration"
            name="narration"
            rules={[{ required: true, message: 'Narration is required' }]}
          >
            <Input.TextArea
              rows={2}
              placeholder="Purpose of this journal entry..."
            />
          </Form.Item>

          {/* ← ADD THIS */}
          <Form.Item
            label="Received By"
            name="receivedByName"
            rules={[{ required: true, message: 'Received by is required' }]}
          >
            <Input placeholder="Name of person who received the cash" />
          </Form.Item>

          {overExpenseAmount && (
            <Alert
              message="Expense amount exceeded."
              description={`Total Debit (${formatAmount(
                totalDebit,
              )}) cannot exceed the Expense Amount (${formatAmount(
                expenseAmount,
              )}).`}
              type="error"
              showIcon
              style={{ marginBottom: 16 }}
            />
          )}

          {!isBalanced && totalDebit > 0 && !overExpenseAmount && (
            <Alert
              message="Voucher is out of balance"
              description={
                <div>
                  Total Debit: {formatAmount(totalDebit)}
                  <br />
                  Total Credit: {formatAmount(totalCredit)}
                  <br />
                  <strong>Difference: {formatAmount(difference)}</strong>
                </div>
              }
              type="error"
              showIcon
              style={{ marginBottom: 16 }}
            />
          )}

          <div
            style={{
              margin: '20px 0 12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Title level={5} style={{ margin: 0 }}>
              Journal Lines
            </Title>
            <Tooltip title="Add new line">
              <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
                Add Line
              </Button>
            </Tooltip>
          </div>

          <Table
            columns={columns}
            dataSource={lines}
            pagination={false}
            size="middle"
            scroll={{ x: 'max-content', y: 360 }}
            rowKey="key"
          />

          {/* ── Summary ─────────────────────────────────────────────── */}
          <div style={{ marginTop: 16, textAlign: 'right' }}>
            <Space size="large">
              <div>
                <Text strong>Total Debit</Text>
                <div style={{ fontSize: 22, fontWeight: 600 }}>
                  {formatAmount(totalDebit)}
                </div>
              </div>
              <div>
                <Text strong>Total Credit</Text>
                <div style={{ fontSize: 22, fontWeight: 600 }}>
                  {formatAmount(totalCredit)}
                </div>
              </div>
              <div>
                <Text strong>Difference</Text>
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 600,
                    color: isBalanced ? '#52c41a' : '#f5222d',
                  }}
                >
                  {formatAmount(difference)}
                </div>
              </div>
            </Space>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default ExpenseJournalEntryModal;