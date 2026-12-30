// frontend/src/features/general-ledger/vouchers/NewReceiptVoucher.tsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  DatePicker,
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
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useAuth } from '@/context/AuthContext';
import api from '@/lib/api';
import { useCompanyCurrency } from '@/hooks/useCompanyCurrency';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import CreateCoaAccountModal, { type CreatedCoaAccount } from '@/components/coa/CreateCoaAccountModal';

const { Title, Text } = Typography;

// ── Reused from NewJournalVoucher.tsx: balance formatting helper ──
const formatBalance = (balance: number, currency: string) => {
  return `${balance < 0 ? '-' : ''}${formatCurrency(Math.abs(balance), { currencyCode: currency })}`;
};

interface ReceiptLine {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
  currency?: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
}

interface NewReceiptVoucherProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  /** Links this voucher to the cashier's submitted Other Cash Received record. */
  otherCashReceivedId?: string | number;
}

const isCashOrBank = (a: AccountOption) => {
  const n = (a.name || '').toLowerCase();
  return (
    (a.type || '').toUpperCase() === 'ASSET' &&
    (n.includes('cash') || n.includes('bank') || a.code?.startsWith('111') || a.code?.startsWith('112'))
  );
};

const NewReceiptVoucher: React.FC<NewReceiptVoucherProps> = ({ open, onClose, onSuccess, otherCashReceivedId }) => {
  const [form] = Form.useForm();
  const { currency: companyCurrency } = useCompanyCurrency();
  const { user } = useAuth();

  const [loading, setLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [coaModalOpen, setCoaModalOpen] = useState(false);
  const [coaTargetLineKey, setCoaTargetLineKey] = useState<string | null>(null);

  const [lines, setLines] = useState<ReceiptLine[]>([
    { key: '1', drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
    { key: '2', drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
  ]);

  const mode = Form.useWatch('mode', form);
  const date = Form.useWatch('date', form);

  const inputRefs = useRef<any[]>([]);

  const storedFiscalPeriod = localStorage.getItem('current_fiscal_period_id');
  const fiscalPeriodId = storedFiscalPeriod ? Number(storedFiscalPeriod) : NaN;
  const hasFiscalPeriod = Number.isFinite(fiscalPeriodId) && fiscalPeriodId > 0;

  // ── Reused from NewJournalVoucher.tsx: voucher number placeholder pattern ──
  const voucherNumber = useMemo(() => {

    if (!date) {
      return 'Auto-generated';
    }

    const drLine = lines.find(
      l => l.drCr === 'Dr' && l.accountId
    );

    let prefix = 'CR';

    if (drLine) {

      const account = accounts.find(
        a => String(a.id) === String(drLine.accountId)
      );

      if (account) {

        const accountName = (account.name || '').toLowerCase();

        if (
          accountName.includes('bank') ||
          account.code?.startsWith('112')
        ) {
          prefix = 'BR';
        }
        else if (
          accountName.includes('cash') ||
          account.code?.startsWith('111')
        ) {
          prefix = 'CR';
        }
      }
    }

    const year = dayjs(date).format('YYYY');

    return `${prefix}_XXXXXX_${year}`;

  }, [date, lines, accounts]);

  // ── Reused from NewJournalVoucher.tsx: fetchAccountsAndBalances ──
  const fetchAccountsAndBalances = async () => {
    if (!hasFiscalPeriod) {
      setAccounts([]);
      setAccountsLoading(false);
      setAccountsError('No active fiscal period found. Please select a fiscal period before creating a voucher.');
      return;
    }
    try {
      setAccountsLoading(true);
      setAccountsError(null);
      const accRes = await api.get('/general-ledger/coa/flat', {
        params: { is_active: true, fiscal_period_id: fiscalPeriodId },
      });
      const accList: AccountOption[] = (Array.isArray(accRes.data) ? accRes.data : accRes.data?.data || []).map(
        (a: any) => ({
          ...a,
          id: String(a.id),
          balance: Number(a.balance || 0),
          currency: a.currency,
        })
      );
      setAccounts(Array.isArray(accList) ? accList : []);
    } catch (err: any) {
      setAccountsError(
        `Failed to load accounts: ${err?.response?.data?.detail || err?.message || 'Unknown error'}`
      );
      setAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      fetchAccountsAndBalances();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Reset on close (mirrors Journal Voucher's open/close lifecycle handling)
  useEffect(() => {
    if (!open) {
      setLines([
        { key: '1', drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
        { key: '2', drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
      ]);
      form.resetFields();
    }
  }, [open, form]);

  const totalDebit = lines.reduce((sum, l) => sum + (l.drCr === 'Dr' ? l.amount : 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (l.drCr === 'Cr' ? l.amount : 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const hasCashBankDrLine = lines.some((l) => {
    if (l.drCr !== 'Dr' || !l.accountId) return false;
    const acc = accounts.find((a) => a.id === l.accountId);
    return acc ? isCashOrBank(acc) : false;
  });

  const needsInstrument = mode && mode !== 'Cash';

  // Keep the voucher narration populated from the selected credit ledger.
  // This also handles preselected/default ledger lines, where the account
  // selection callback may not run when the modal first opens.
  useEffect(() => {
    const creditAccounts = lines
      .filter((line) => line.drCr === 'Cr' && line.accountId)
      .map((line) => accounts.find((account) => account.id === line.accountId)?.name)
      .filter((name): name is string => !!name);

    if (!creditAccounts.length) return;

    const current = String(form.getFieldValue('narration') || '').trim();
    const isGenerated = !current || current.startsWith('Being cash received towards ');
    if (!isGenerated) return; // Preserve narration manually entered by the user.

    const description = creditAccounts.length === 1
      ? creditAccounts[0]
      : creditAccounts.join(', ');
    form.setFieldsValue({ narration: `Being cash received towards ${description}.` });
  }, [lines, accounts, form]);

  const addLine = () => {
    const newKey = (Math.max(...lines.map((l) => parseInt(l.key || '0', 10))) + 1).toString();
    setLines((prev) => [
      ...prev,
      { key: newKey, drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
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

  const updateLine = (key: string, field: keyof ReceiptLine, value: any) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  };

  const handleAccountSelect = (key: string, accountId: string, index: number) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (acc) {
      updateLine(key, 'accountId', acc.id);
      updateLine(key, 'accountCode', acc.code || '');
      updateLine(key, 'accountName', acc.name || '');

      // Auto-narration when a non-cash/bank account is selected on the credit side
      const line = lines.find((l) => l.key === key);
      if (line?.drCr === 'Cr' && acc.name) {
        const current = form.getFieldValue('narration');
        if (!current) {
          form.setFieldsValue({ narration: `Being cash received towards ${acc.name}.` });
        }
      }

      setTimeout(() => {
        const ref = inputRefs.current[index];
        if (ref?.debit?.focus) {
          ref.debit.focus();
        }
      }, 80);
    }
  };

  const openCreateCoa = (lineKey: string) => {
    setCoaTargetLineKey(lineKey);
    setCoaModalOpen(true);
  };

  const handleCoaCreated = async (account: CreatedCoaAccount) => {
    const option: AccountOption = {
      id: String(account.id),
      code: account.code,
      name: account.name,
      type: account.account_type,
      currency: account.currency || COA_CURRENCY,
      allow_posting: !account.is_group,
      is_group: account.is_group,
      balance: 0,
    };
    setAccounts((prev) => [...prev.filter((a) => String(a.id) !== String(account.id)), option]);
    if (coaTargetLineKey) {
      updateLine(coaTargetLineKey, 'accountId', option.id);
      updateLine(coaTargetLineKey, 'accountCode', option.code);
      updateLine(coaTargetLineKey, 'accountName', option.name);
    }
    setCoaModalOpen(false);
    setCoaTargetLineKey(null);
    // Refresh balances and ensure the newly created ledger is available in the picker.
    await fetchAccountsAndBalances();
    setAccounts((prev) => [...prev.filter((a) => String(a.id) !== String(account.id)), option]);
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

  // ── Reused from NewJournalVoucher.tsx: keyboard shortcuts (Ctrl/Cmd+S to save, Esc to close) ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSave();
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, isBalanced, loading, mode]);

  const handleSave = async () => {
    try {
      await form.validateFields();

      if (!isBalanced) {
        message.error('Debit and Credit totals must be equal');
        return;
      }
      if (lines.length < 2) {
        message.error('At least two lines are required');
        return;
      }
      if (lines.some((l) => !l.accountId || l.amount <= 0)) {
        message.error('All lines must have an account and amount > 0');
        return;
      }
      if (!hasCashBankDrLine) {
        message.error('At least one debit line must be a Cash or Bank account');
        return;
      }
      if (!hasFiscalPeriod) {
        message.error('Please select fiscal period');
        return;
      }

      const values = await form.validateFields();

      if (needsInstrument) {
        if (!values.instrumentNo) {
          form.setFields([{ name: 'instrumentNo', errors: ['Instrument number is required'] }]);
          return;
        }
        if (!values.instrumentDate) {
          form.setFields([{ name: 'instrumentDate', errors: ['Instrument date is required'] }]);
          return;
        }
      }

      setLoading(true);

      // Inside handleSave()
      const payload = {
        date: values.date.format('YYYY-MM-DD'),
        fiscal_period_id: fiscalPeriodId,
        mode: values.mode,
        instrument_no: values.instrumentNo || null,
        instrument_date: values.instrumentDate ? values.instrumentDate.format('YYYY-MM-DD') : null,
        narration: values.narration?.trim() || '',
        ...(otherCashReceivedId ? { other_cash_received_id: Number(otherCashReceivedId) } : {}),
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration?.trim() || '',
        })),
        // Do NOT send company_key at all
      };

      const res = await api.post('/journals/vouchers/receipt', payload);
      message.success(`Receipt voucher created and posted - ${res.data?.voucher_number || voucherNumber}`);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.detail || err?.message || 'Failed to create receipt voucher';
      message.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      title: 'Sr.',
      width: 50,
      render: (_: any, __: any, i: number) => i + 1,
    },
    {
      title: 'Dr/Cr',
      width: 80,
      render: (_: any, record: ReceiptLine) => (
        <Select value={record.drCr} onChange={(v) => updateLine(record.key, 'drCr', v)} style={{ width: '100%' }}>
          <Select.Option value="Dr">Dr</Select.Option>
          <Select.Option value="Cr">Cr</Select.Option>
        </Select>
      ),
    },
    {
      title: 'Particulars',
      width: 400,
      render: (_: any, record: ReceiptLine, idx: number) => (
        <Space.Compact style={{ width: '100%' }}>
        <Tooltip title="Create new COA ledger">
          <Button
            icon={<PlusOutlined />}
            aria-label="Create COA ledger"
            onClick={() => openCreateCoa(record.key)}
          />
        </Tooltip>
        <Select
          showSearch
          suffixIcon={<SearchOutlined />}
          value={record.accountId || undefined}
          onChange={(v) => handleAccountSelect(record.key, v, idx)}
          placeholder="Select account"
          filterOption={(input, option) => String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())}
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
          {accounts
            .filter((a) => a && typeof a === 'object' && a.allow_posting && !a.is_group)
            .map((a) => {
              const idStr = a.id != null ? String(a.id) : '';
              const codeStr = a.code != null ? String(a.code) : '';
              const nameStr = a.name != null ? String(a.name) : '';
              return (
                <Select.Option key={idStr} value={idStr} label={`${codeStr} ${nameStr}`.trim()}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      width: '100%',
                    }}
                  >
                    <span>
                      {codeStr ? `${codeStr} - ` : ''}
                      {nameStr}
                      {isCashOrBank(a) ? ' (Cash/Bank)' : ''}
                    </span>
                    <span
                      style={{
                        color: (a.balance || 0) < 0 ? '#ff4d4f' : '#52c41a',
                        fontWeight: 600,
                        marginLeft: 16,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatBalance(a.balance || 0, a.currency || companyCurrency)}
                    </span>
                  </div>
                </Select.Option>
              );
            })}
        </Select>
        </Space.Compact>
      ),
    },
    {
      title: 'Debit',
      width: 140,
      align: 'right' as const,
      render: (_: any, record: ReceiptLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Dr' ? record.amount : 0}
          disabled={record.drCr !== 'Dr'}
          onChange={(v) => {
            if (record.drCr === 'Dr') {
              updateLine(record.key, 'amount', Number(v) || 0);
            }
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
      render: (_: any, record: ReceiptLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Cr' ? record.amount : 0}
          disabled={record.drCr !== 'Cr'}
          onChange={(v) => {
            if (record.drCr === 'Cr') {
              updateLine(record.key, 'amount', Number(v) || 0);
            }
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
      render: (_: any, record: ReceiptLine) => (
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
      render: (_: any, record: ReceiptLine) =>
        lines.length > 2 ? (
          <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeLine(record.key)} />
        ) : null,
    },
  ];

  const canSave =
    !loading &&
    !accountsLoading &&
    !accountsError &&
    hasFiscalPeriod &&
    lines.length >= 2 &&
    isBalanced &&
    hasCashBankDrLine &&
    lines.every((l) => l.accountId && l.amount > 0);

  if (!open) return null;

  return (
    <Modal
      title={
        <Space>
          <CalendarOutlined />
          <span>Receipt Voucher</span>
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={1280}
      footer={[
        <Button key="cancel" onClick={onClose}>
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
          Save Voucher
        </Button>,
      ]}
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={accountsLoading || loading}>
        {accountsError && <Alert message={accountsError} type="error" showIcon style={{ marginBottom: 16 }} />}

        {!accountsLoading && !accountsError && accounts.length === 0 && (
          <Alert
            type="warning"
            message="No active ledgers available"
            description="Check Chart of Accounts – no posting ledgers found."
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        <Form
          form={form}
          layout="vertical"
          initialValues={{
            date: dayjs(todayYmd()),
            instrumentDate: dayjs(todayYmd()),
            mode: 'Cash',
          }}
        >
          {/* ── Header Section: Date / Voucher No / Voucher Type / Mode ── */}
          <Row gutter={16}>
            <Col span={6}>
              <Form.Item label="Date" name="date" rules={[{ required: true, message: 'Date is required' }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher No.">
                <Input
                  value={voucherNumber}
                  disabled
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher Type">
                <Input value="Receipt" readOnly style={{ background: '#fafafa', fontWeight: 500 }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Mode" name="mode">
                <Select allowClear>
                  <Select.Option value="Cash">Cash</Select.Option>
                  <Select.Option value="UPI">UPI</Select.Option>
                  <Select.Option value="NEFT/RTGS">NEFT/RTGS</Select.Option>
                  <Select.Option value="Cheque">Cheque</Select.Option>
                  <Select.Option value="Demand Draft">Demand Draft</Select.Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          {/* ── Instrument details (only when mode requires it) ── */}
          {needsInstrument && (
            <Row gutter={16}>
              <Col span={6}>
                <Form.Item
                  name="instrumentNo"
                  label="Instrument No."
                  rules={[{ required: true, message: 'Instrument number is required' }]}
                >
                  <Input placeholder="Cheque No / UPI Ref / Transaction ID" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item
                  name="instrumentDate"
                  label="Instrument Date"
                  rules={[{ required: true, message: 'Instrument date is required' }]}
                >
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}

          <Form.Item
            label="Narration"
            name="narration"
            rules={[{ required: true, message: 'Narration is required' }, { max: 500 }]}
          >
            <Input.TextArea rows={2} placeholder="Being amount received towards ..." maxLength={500} showCount />
          </Form.Item>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              message="Voucher is out of balance"
              description={
                <div>
                  Total Debit: {formatCurrency(totalDebit, { currencyCode: companyCurrency })}
                  <br />
                  Total Credit: {formatCurrency(totalCredit, { currencyCode: companyCurrency })}
                  <br />
                  <strong>
                    Difference: {formatCurrency(Math.abs(totalDebit - totalCredit), { currencyCode: companyCurrency })}
                  </strong>
                </div>
              }
              type="error"
              showIcon
              style={{ margin: '16px 0' }}
            />
          )}

          {!hasCashBankDrLine && lines.some((l) => l.accountId) && (
            <Alert
              message="At least one Debit line must be a Cash or Bank account"
              type="warning"
              showIcon
              style={{ margin: '16px 0' }}
            />
          )}

          <div style={{ margin: '24px 0 12px' }}>
            <Title level={5} style={{ margin: 0 }}>
              Journal Lines
            </Title>
          </div>

          <Table
            columns={columns}
            dataSource={lines}
            pagination={false}
            size="middle"
            scroll={{ x: 'max-content', y: 400 }}
            rowKey="key"
          />

          <div style={{ marginTop: 16, textAlign: 'right' }}>
            <Space size="large">
              <div>
                <Text strong>Total Debit</Text>
                <div style={{ fontSize: 22, color: '#52c41a', fontWeight: 600 }}>
                  {formatCurrency(totalDebit, { currencyCode: companyCurrency })}
                </div>
              </div>
              <div>
                <Text strong>Total Credit</Text>
                <div style={{ fontSize: 22, color: '#f5222d', fontWeight: 600 }}>
                  {formatCurrency(totalCredit, { currencyCode: companyCurrency })}
                </div>
              </div>
            </Space>
          </div>

          <div style={{ marginTop: 24, textAlign: 'right' }}>
            <Tooltip title="Add new line">
              <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
                Add Line
              </Button>
            </Tooltip>
          </div>
        </Form>
      </Spin>
      <CreateCoaAccountModal
        open={coaModalOpen}
        onClose={() => {
          setCoaModalOpen(false);
          setCoaTargetLineKey(null);
        }}
        onSuccess={handleCoaCreated}
        defaultAccountType={(() => {
          const target = lines.find((line) => line.key === coaTargetLineKey);
          return target?.drCr === 'Dr' ? 'ASSET' : 'INCOME';
        })()}
        forceLedger
        title="Create ledger for receipt voucher"
      />
    </Modal>
  );
};

export default NewReceiptVoucher;