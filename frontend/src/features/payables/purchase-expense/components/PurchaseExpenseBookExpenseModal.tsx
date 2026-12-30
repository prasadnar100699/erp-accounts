// src/features/payables/purchase-expense/components/PurchaseExpenseBookExpenseModal.tsx

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  message,
} from 'antd';
import {
  SaveOutlined,
  CalendarOutlined,
  PlusOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import api from '@/lib/api';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { bookPurchaseExpense } from '../api/purchaseExpensePaymentApi';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';
import { bookExonerationExpense } from '@/features/expenses/exoneration/api/exonerationApi';
import { formatAmount } from '../utils/formatters';

const { Title, Text } = Typography;

const formatBalance = (balance: number, currency?: string) =>
  formatAmount(balance, currency);

type JournalLine = {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
};

type AccountOption = {
  id: string;
  code: string;
  name: string;
  type: string;
  currency?: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
};

interface Props {
  open: boolean;
  expense: PurchaseExpense | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const emptyLine = (
  key: string,
  drCr: 'Dr' | 'Cr',
  amount = 0,
): JournalLine => ({
  key,
  drCr,
  accountId: '',
  accountName: '',
  accountCode: '',
  amount,
  narration: '',
});

export default function PurchaseExpenseBookExpenseModal({
  open,
  expense,
  onClose,
  onSuccess,
}: Props) {
  const [form] = Form.useForm();

  const [loading, setLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [voucherNo, setVoucherNo] = useState<string>('JV-XXXX');

  const [lines, setLines] = useState<JournalLine[]>([
    emptyLine('1', 'Dr'),
    emptyLine('2', 'Cr'),
  ]);

  const inputRefs = useRef<any[]>([]);

  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const expected = Number(
    expense?.outstandingAmountLocal ??
      expense?.amountLocal ??
      expense?.outstandingAmount ??
      expense?.amount ??
      0,
  );

  const localCurrency = expense?.localCurrency;
  const expectedCurrencyCode =
    expense?.outstandingAmountLocal != null || expense?.amountLocal != null
      ? localCurrency
      : expense?.currencyCode || localCurrency;

  const isCash =
    (expense?.paymentMethod || '').toUpperCase() === 'CASH';

  /**
   * User-facing terminology:
   *
   * Normal purchase expense:
   *   Importation Expense
   *
   * Exoneration:
   *   Exoneration Expense
   *
   * Accounting action:
   *   Journal Voucher
   */
  const isExoneration = expense?.type === 'Exoneration';

  const expenseTypeLabel = isExoneration
    ? 'Exoneration Expense'
    : 'Importation Expense';

  const journalVoucherLabel = `${expenseTypeLabel} Journal Voucher`;

  const totalDebit = lines.reduce(
    (sum, l) =>
      sum + (l.drCr === 'Dr' ? Number(l.amount) : 0),
    0,
  );

  const totalCredit = lines.reduce(
    (sum, l) =>
      sum + (l.drCr === 'Cr' ? Number(l.amount) : 0),
    0,
  );

  const difference = totalDebit - totalCredit;

  const isBalanced =
    Math.abs(difference) < 0.01 &&
    Math.abs(totalDebit - expected) < 0.01;

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError(null);

    try {
      const fiscalPeriodId = Number(
        localStorage.getItem('current_fiscal_period_id'),
      );

      const res = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id: fiscalPeriodId || undefined,
        },
      });

      const raw = Array.isArray(res.data)
        ? res.data
        : res.data?.data ?? [];

      setAccounts(
        raw
          .filter(
            (a: AccountOption) =>
              a.allow_posting !== false && !a.is_group,
          )
          .map((a: any) => ({
            ...a,
            id: String(a.id),
            balance: Number(a.balance || 0),
            currency: a.currency || localCurrency,
          })),
      );
    } catch {
      setAccounts([]);
      setAccountsError('Failed to load accounts');
      message.error('Failed to load posting ledgers');
    } finally {
      setAccountsLoading(false);
    }
  }, [localCurrency]);

  useEffect(() => {
    if (!open || !expense) return;

    const amt = expected;

    setVoucherNo('JV-XXXX');

    form.setFieldsValue({
      date: expense.date
        ? dayjs(expense.date).format('YYYY-MM-DD')
        : todayYmd(),

      voucherNo: 'JV-XXXX',

      reference:
        expense.invoiceNumber ||
        expense.invoiceOrVoucherNumber ||
        '',

      narration: `${journalVoucherLabel} - ${
        expense.invoiceNumber ||
        expense.invoiceOrVoucherNumber ||
        expense.expenseId
      }${
        expense.supportingAccountName
          ? ` / ${expense.supportingAccountName}`
          : ''
      }`,
    });

    // Dr Expense · Cr Supporting / Creditor
    setLines([
      emptyLine('1', 'Dr', amt),
      emptyLine('2', 'Cr', amt),
    ]);
  }, [
    open,
    expense,
    expected,
    form,
    journalVoucherLabel,
  ]);

  useEffect(() => {
    if (!open) return;

    loadAccounts();
  }, [open, loadAccounts]);

  const updateLine = (
    key: string,
    patch: Partial<JournalLine>,
  ) => {
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? { ...l, ...patch }
          : l,
      ),
    );
  };

  const addLine = () => {
    const newKey = String(Date.now());

    setLines((prev) => [
      ...prev,
      emptyLine(newKey, 'Dr'),
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) {
      message.warning('At least 2 lines are required');
      return;
    }

    setLines((prev) =>
      prev.filter((l) => l.key !== key),
    );
  };

  const handleAccountSelect = (
    key: string,
    accountId: string,
  ) => {
    const acc = accounts.find(
      (a) => a.id === accountId,
    );

    updateLine(key, {
      accountId,
      accountName: acc?.name || '',
      accountCode: acc?.code || '',
    });
  };

  const openCreateCoa = (lineKey: string) => {
    setCoaLineKey(lineKey);
    setCoaOpen(true);
  };

  const handleCoaCreated = async (
    account: CreatedCoaAccount,
  ) => {
    await loadAccounts();

    if (coaLineKey) {
      updateLine(coaLineKey, {
        accountId: String(account.id),
        accountName: account.name,
        accountCode: account.code,
      });
    }

    setCoaLineKey(null);
  };

  const handleSave = async () => {
    if (!expense) return;

    try {
      await form.validateFields();
    } catch {
      return;
    }

    if (!isBalanced) {
      message.error(
        `Lines must balance and total ${formatAmount(expected, expectedCurrencyCode)}`,
      );

      return;
    }

    if (
      lines.some(
        (l) =>
          !l.accountId ||
          Number(l.amount) <= 0,
      )
    ) {
      message.error(
        'Every line needs a ledger and amount > 0',
      );

      return;
    }

    const fiscalPeriodId = Number(
      localStorage.getItem(
        'current_fiscal_period_id',
      ),
    );

    if (!fiscalPeriodId) {
      message.error(
        'Select an open fiscal period first',
      );

      return;
    }

    const values = form.getFieldsValue();

    const linesPayload = lines.map((l) => ({
      account_id: Number(l.accountId),
      debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
      credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
      line_narration: l.narration || values.narration || '',
    }));

    let res: any;

    setLoading(true);
    try {
      if (isExoneration) {
        const exonerationId = Number(
          expense.exonerationId ?? Math.abs(Number(expense.expenseId)),
        );

        if (!Number.isInteger(exonerationId) || exonerationId <= 0) {
          message.error(`Invalid exoneration ID: ${exonerationId || 'missing'}`);
          setLoading(false);
          return;
        }

        res = await bookExonerationExpense({
          exoneration_id: exonerationId,
          date: values.date,
          fiscal_period_id: fiscalPeriodId,
          narration: values.narration,
          reference: values.reference || undefined,
          lines: linesPayload,
        });
      } else {
        const expenseId = Number(expense.expenseId);

        if (!Number.isInteger(expenseId) || expenseId <= 0) {
          message.error(`Invalid purchase expense ID: ${expense.expenseId ?? 'missing'}`);
          setLoading(false);
          return;
        }

        res = await bookPurchaseExpense({
          expense_id: expenseId,
          date: values.date,
          fiscal_period_id: fiscalPeriodId,
          narration: values.narration,
          reference: values.reference || undefined,
          lines: linesPayload,
        });
      }

      if (res?.already_booked) {
        const existingVoucherNo = res?.voucher_number;

        if (existingVoucherNo) {
          setVoucherNo(existingVoucherNo);
        }

        message.warning(
          res.message ||
            `${journalVoucherLabel} already created (voucher: ${
              existingVoucherNo || 'N/A'
            })`,
        );

        onSuccess?.();
        onClose();
        return;
      }

      const generatedVoucherNo = res?.voucher_number;

      if (generatedVoucherNo) {
        setVoucherNo(generatedVoucherNo);
      }

      message.success(
        res?.message ||
          `${journalVoucherLabel} posted${
            generatedVoucherNo
              ? ` · ${generatedVoucherNo}`
              : ''
          }`,
      );

      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        `Failed to create ${journalVoucherLabel}`;

      message.error(
        typeof msg === 'object'
          ? JSON.stringify(msg)
          : msg,
      );
    } finally {
      setLoading(false);
    }
  };

  const canSave =
    !loading &&
    !accountsLoading &&
    !accountsError &&
    lines.length >= 2 &&
    isBalanced &&
    lines.every(
      (l) =>
        l.accountId &&
        Number(l.amount) > 0,
    );

  const columns = [
    {
      title: 'Sr.',
      width: 48,

      render: (
        _value: any,
        _record: any,
        index: number,
      ) => index + 1,
    },

    {
      title: 'Dr/Cr',
      width: 90,

      render: (
        _value: any,
        record: JournalLine,
      ) => (
        <Select
          value={record.drCr}
          onChange={(v) =>
            updateLine(record.key, {
              drCr: v,
            })
          }
          style={{ width: '100%' }}
          options={[
            {
              value: 'Dr',
              label: 'Dr',
            },
            {
              value: 'Cr',
              label: 'Cr',
            },
          ]}
        />
      ),
    },

    {
      title: 'Account',
      width: 280,

      render: (
        _value: any,
        record: JournalLine,
      ) => (
        <Space.Compact
          style={{ width: '100%' }}
        >
          <Select
            showSearch
            value={
              record.accountId ||
              undefined
            }
            placeholder="Select ledger"
            optionFilterProp="label"
            style={{
              width: '100%',
            }}
            loading={accountsLoading}
            onChange={(v) =>
              handleAccountSelect(
                record.key,
                v,
              )
            }
            options={accounts.map((a) => ({
              value: a.id,
              label: `${a.code || ''} ${
                a.name
              }`.trim(),
            }))}
            dropdownRender={(menu) => (
              <>
                {menu}

                <div
                  style={{
                    padding: 8,
                    borderTop:
                      '1px solid #f0f0f0',
                  }}
                >
                  <Button
                    type="link"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() =>
                      openCreateCoa(
                        record.key,
                      )
                    }
                  >
                    Create account
                  </Button>
                </div>
              </>
            )}
          />
        </Space.Compact>
      ),
    },

    {
      title: 'Amount',
      width: 140,

      render: (
        _value: any,
        record: JournalLine,
        index: number,
      ) => (
        <InputNumber
          ref={(el) => {
            inputRefs.current[index] =
              el;
          }}
          min={0}
          precision={2}
          style={{
            width: '100%',
          }}
          value={record.amount}
          onChange={(v) =>
            updateLine(record.key, {
              amount: Number(v || 0),
            })
          }
        />
      ),
    },

    {
      title: 'Line Narration',
      width: 220,
      render: (_value: any, record: JournalLine) => (
        <Input
          value={record.narration}
          placeholder="Optional line narration"
          maxLength={500}
          onChange={(event) =>
            updateLine(record.key, { narration: event.target.value })
          }
        />
      ),
    },

    {
      title: '',
      width: 48,

      render: (
        _value: any,
        record: JournalLine,
      ) => (
        <Tooltip title="Remove line">
          <Button
            type="text"
            danger
            size="small"
            icon={<DeleteOutlined />}
            disabled={lines.length <= 2}
            onClick={() =>
              removeLine(record.key)
            }
          />
        </Tooltip>
      ),
    },
  ];

  return (
    <>
      <Modal
        title={
          <Space>
            <Title
              level={5}
              style={{ margin: 0 }}
            >
              {journalVoucherLabel}
            </Title>

            {expense && (
              <Text
                type="secondary"
                style={{
                  fontSize: 13,
                }}
              >
                {expense.invoiceNumber ||
                  expense.invoiceOrVoucherNumber ||
                  `#${expense.expenseId}`}

                {expense.supportingAccountName
                  ? ` · ${expense.supportingAccountName}`
                  : ''}
              </Text>
            )}
          </Space>
        }
        open={open}
        onCancel={onClose}
        width={900}
        destroyOnClose
        footer={[
          <Button
            key="cancel"
            onClick={onClose}
          >
            Cancel
          </Button>,

          <Button
            key="save"
            type="primary"
            icon={<SaveOutlined />}
            loading={loading}
            disabled={!canSave}
            onClick={handleSave}
          >
            Post Journal Voucher
          </Button>,
        ]}
      >
        <Spin
          spinning={
            loading || accountsLoading
          }
        >
          {accountsError && (
            <Alert
              type="error"
              message={accountsError}
              showIcon
              style={{
                marginBottom: 12,
              }}
            />
          )}

          {/*
            Journal Voucher information.

            Normal:
              Importation Expense Journal Voucher

            Exoneration:
              Exoneration Expense Journal Voucher
          */}

          {/* <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message={journalVoucherLabel}
            description={
              isCash
                ? `Create the ${journalVoucherLabel} by debiting the expense ledger(s) and crediting the payee. After cash is paid, use Cash Allocation to move it from the payee to the cash ledger. Total must equal ${formatAmount(expected, expectedCurrencyCode)}.`
                : `Create the ${journalVoucherLabel} by debiting the expense ledger(s) and crediting the supporting account / creditor. Total must equal ${formatAmount(expected, expectedCurrencyCode)}.`
            }
          /> */}

          <Form
            form={form}
            layout="vertical"
          >
            <Row gutter={16}>
              <Col span={6}>
                <Form.Item
                  name="date"
                  label="Date"
                  rules={[
                    {
                      required: true,
                      message: 'Date required',
                    },
                  ]}
                >
                  <Input
                    prefix={<CalendarOutlined />}
                    type="date"
                  />
                </Form.Item>
              </Col>

              <Col span={6}>
                <Form.Item
                  label="Voucher No."
                  name="voucherNo"
                >
                  <Input
                    readOnly
                    value={voucherNo}
                    placeholder="Auto"
                  />
                </Form.Item>
              </Col>

              <Col span={6}>
                <Form.Item label="Voucher Type">
                  <Input
                    value="Journal Voucher"
                    readOnly
                    style={{
                      background: '#fafafa',
                      fontWeight: 500,
                    }}
                  />
                </Form.Item>
              </Col>

              <Col span={6}>
                <Form.Item
                  name="reference"
                  label="Reference"
                >
                  <Input placeholder="Invoice / Ref" />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item
              name="narration"
              label="Narration"
              rules={[
                {
                  required: true,
                  message:
                    'Narration required',
                },
              ]}
            >
              <Input.TextArea rows={2} />
            </Form.Item>
          </Form>

          <div
            style={{
              margin: '12px 0 8px',
            }}
          >
            <Title
              level={5}
              style={{ margin: 0 }}
            >
              Journal Lines
            </Title>
          </div>

          <Table
            columns={columns}
            dataSource={lines}
            pagination={false}
            size="middle"
            rowKey="key"
            scroll={{
              x: true,
              y: 280,
            }}
          />

          <div
            style={{
              marginTop: 16,
              display: 'flex',
              justifyContent:
                'space-between',
              alignItems: 'center',
            }}
          >
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={addLine}
            >
              Add Line
            </Button>

            <Space size="large">
              <div>
                <Text type="secondary">
                  Debit
                </Text>

                <div
                  style={{
                    fontSize: 18,
                    color: '#52c41a',
                    fontWeight: 600,
                  }}
                >
                  {formatAmount(totalDebit, expectedCurrencyCode)}
                </div>
              </div>

              <div>
                <Text type="secondary">
                  Credit
                </Text>

                <div
                  style={{
                    fontSize: 18,
                    color: '#f5222d',
                    fontWeight: 600,
                  }}
                >
                  {formatAmount(totalCredit, expectedCurrencyCode)}
                </div>
              </div>

              <div>
                <Text type="secondary">
                  Difference
                </Text>

                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color:
                      Math.abs(
                        difference,
                      ) < 0.01
                        ? '#52c41a'
                        : '#ff4d4f',
                  }}
                >
                  {formatAmount(difference, expectedCurrencyCode)}
                </div>
              </div>
            </Space>
          </div>
        </Spin>
      </Modal>

      <CreateCoaAccountModal
        open={coaOpen}
        onClose={() => {
          setCoaOpen(false);
          setCoaLineKey(null);
        }}
        onSuccess={handleCoaCreated}
        defaultAccountType="EXPENSE"
        forceLedger
        title="Create posting account"
      />
    </>
  );
}