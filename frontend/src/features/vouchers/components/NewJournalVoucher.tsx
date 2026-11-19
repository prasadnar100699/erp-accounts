  // frontend/src/features/general-ledger/vouchers/NewJournalVoucher.tsx
import React, { useState, useEffect, useRef } from 'react';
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
import { useAuth } from '@/context/AuthContext';
// import api from '../../../lib/api';
import api from '../../../lib/api';
import { useCompanyCurrency } from '@/hooks/useCompanyCurrency';

const { Title, Text } = Typography;
const formatBalance = (
  balance: number,
  currency: string
) => {
  const absValue =
    Math.abs(balance);

  return `${
    balance < 0 ? '-' : ''
  }${currency} ${absValue.toLocaleString(
    'en-IN',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
};
interface JournalLine {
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

interface NewJournalVoucherProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialValues?: any;
  editMode?: boolean;
  voucherId?: number | null;
  loading?: boolean;
}

const NewJournalVoucher: React.FC<NewJournalVoucherProps> = ({ open, onClose, onSuccess, initialValues, editMode, voucherId, loading: externalLoading }) => {
  const [form] = Form.useForm();
  const { currency: companyCurrency } = useCompanyCurrency();
  const [loading, setLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [lines, setLines] = useState<JournalLine[]>([
    { key: '1', drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
    { key: '2', drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
  ]);
  // Populate form and lines from initialValues in edit mode
  useEffect(() => {
    if (editMode && initialValues && open) {
      form.setFieldsValue({
        date: initialValues.date,
        voucherNo: initialValues.voucherNo,
        reference: initialValues.reference,
        narration: initialValues.narration,
      });
      setLines(initialValues.lines && initialValues.lines.length > 0 ? initialValues.lines : [
        { key: '1', drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
        { key: '2', drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
      ]);
    }
    // Reset on close
    if (!open && !editMode) {
      setLines([
        { key: '1', drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
        { key: '2', drCr: 'Cr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
      ]);
      form.resetFields();
    }
  }, [editMode, initialValues, open]);

  const totalDebit = lines.reduce((sum, l) => sum + (l.drCr === 'Dr' ? l.amount : 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (l.drCr === 'Cr' ? l.amount : 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const inputRefs = useRef<any[]>([]);

  useEffect(() => {
    fetchAccountsAndBalances();
  }, []);

  const fetchAccountsAndBalances = async () => {
    try {
      setAccountsLoading(true);
      setAccountsError(null);
      const fiscalPeriodId = Number(
        localStorage.getItem(
          'current_fiscal_period_id'
        )
      );

      const accRes = await api.get(
        '/general-ledger/coa/flat',
        {
          params: {
            is_active: true,
            fiscal_period_id:
              fiscalPeriodId,
          },
        }
      );
      // Ensure accList is always an array
      let accList: AccountOption[] =
        (
          Array.isArray(accRes.data)
            ? accRes.data
            : accRes.data?.data || []
        ).map((a: any) => ({
          ...a,
          id: String(a.id),
          balance: Number(
            a.balance || 0
          ),
          currency:
            a.currency,
        }));
      setAccounts(Array.isArray(accList) ? accList : []);
    } catch (err) {
      if (!accountsError) {
        setAccountsError('Failed to load accounts. Please check your connection or contact admin.');
        message.error('Failed to load accounts');
      }
      setAccounts([]);
    } finally {
      setAccountsLoading(false);
    }
  };

  const addLine = () => {
    const newKey = (Math.max(...lines.map(l => parseInt(l.key || '0', 10))) + 1).toString();
    setLines(prev => [
      ...prev,
      { key: newKey, drCr: 'Dr', accountId: '', accountName: '', accountCode: '', amount: 0, narration: '' },
    ]);

    // Focus new line's account select after render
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
    setLines(prev => prev.filter(l => l.key !== key));
  };

  // Keyboard shortcuts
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
  }, [lines, form, isBalanced, loading]);

  const focusNextField = (currentIndex: number, field: 'account' | 'amount' | 'narration') => {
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

  const updateLine = (key: string, field: keyof JournalLine, value: any) => {
    setLines(prev =>
      prev.map(l => (l.key === key ? { ...l, [field]: value } : l))
    );
  };

  const handleAccountSelect = (key: string, accountId: string, index: number) => {
    const acc = accounts.find(a => a.id === accountId);
    if (acc) {
      updateLine(key, 'accountId', acc.id);
      updateLine(key, 'accountCode', acc.code || '');
      updateLine(key, 'accountName', acc.name || '');

      // Auto-focus amount field after account selection
      setTimeout(() => {
        const ref = inputRefs.current[index];
        if (ref?.debit?.focus) {
          ref.debit.focus();
        }
      }, 80);
    }
  };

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

      if (lines.some(l => !l.accountId || l.amount <= 0)) {
        message.error('All lines must have an account and amount > 0');
        return;
      }

      setLoading(true);

      const values = await form.validateFields();

      const fiscalPeriodId = Number(
        localStorage.getItem('current_fiscal_period_id')
      );
      if (!fiscalPeriodId) {
        message.error('Please select fiscal period');
        return;
      }

      // ── CONSTRUCT PAYLOAD ──────────────────────────────────────────────────
      const payload: any = {
        date: values.date,
        fiscal_period_id: fiscalPeriodId,
        reference: values.reference?.trim() || '',
        narration: values.narration?.trim() || '',
        lines: lines.map(l => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration?.trim() || '',
        })),
      };

      // ── FIX: Clean company_key if it leaked from initialValues form binding ──
      if (values.company_key && typeof values.company_key === 'string' && values.company_key.trim() !== '') {
        payload.company_key = values.company_key.trim();
      } else {
        // Ensure it is completely missing or omitted from validation cycles
        delete payload.company_key; 
      }

      if (!payload.narration) {
        message.error('Narration is required');
        return;
      }

      // ── DISPATCH API CALL ──────────────────────────────────────────────────
      if (editMode && voucherId) {
        // PATCH endpoint for editing
        await api.patch(`/journals/${voucherId}`, payload);
        message.success('Journal voucher updated successfully');
      } else {
        // Use correct endpoint for manual journal
        await api.post('/journals/vouchers/manual', payload);
        message.success('Journal voucher created as Draft');
      }
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.response?.data?.message || err.message || 'Failed to save journal voucher';
      message.error(typeof msg === 'object' ? JSON.stringify(msg) : msg);
      console.error(err);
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
      render: (_: any, record: JournalLine) => (
        <Select
          value={record.drCr}
          onChange={v => updateLine(record.key, 'drCr', v)}
          style={{ width: '100%' }}
        >
          <Select.Option value="Dr">Dr</Select.Option>
          <Select.Option value="Cr">Cr</Select.Option>
        </Select>
      ),
    },
    {
      title: 'Particulars',
      width: 400,
      render: (_: any, record: JournalLine, idx: number) => (
        <Select
          showSearch
          value={record.accountId || undefined}
          onChange={v => handleAccountSelect(record.key, v, idx)}
          placeholder="Select account"
          filterOption={(input, option) =>
            String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())
          }
          style={{ width: '100%' }}
          ref={el => {
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].select = el;
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              focusNextField(idx, 'amount');
            }
          }}
        >
          {accounts
            .filter(a => a && typeof a === 'object' && a.allow_posting && !a.is_group)
            .map(a => {
              const idStr = a.id != null ? String(a.id) : '';
              const codeStr = a.code != null ? String(a.code) : '';
              const nameStr = a.name != null ? String(a.name) : '';
              return (
                <Select.Option
                  key={idStr}
                  value={idStr}
                  label={`${codeStr} ${nameStr}`.trim()}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent:
                        'space-between',
                      alignItems: 'center',
                      width: '100%',
                    }}
                  >
                    <span>
                      {codeStr
                        ? `${codeStr} - `
                        : ''}
                      {nameStr}
                    </span>

                    <span
                      style={{
                        color:
                          (a.balance || 0) < 0
                            ? '#ff4d4f'
                            : '#52c41a',
                        fontWeight: 600,
                        marginLeft: 16,
                        whiteSpace:
                          'nowrap',
                      }}
                    >
                      {formatBalance(
                        a.balance || 0,
                        a.currency || companyCurrency
                      )}
                    </span>
                  </div>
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
          onChange={v => {
            if (record.drCr === 'Dr') {
              updateLine(record.key, 'amount', Number(v) || 0);
            }
          }}
          style={{ width: '100%' }}
          ref={el => {
            const idx = lines.findIndex(l => l.key === record.key);
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].debit = el;
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              const idx = lines.findIndex(l => l.key === record.key);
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
          onChange={v => {
            if (record.drCr === 'Cr') {
              updateLine(record.key, 'amount', Number(v) || 0);
            }
          }}
          style={{ width: '100%' }}
          ref={el => {
            const idx = lines.findIndex(l => l.key === record.key);
            if (!inputRefs.current[idx]) inputRefs.current[idx] = {};
            inputRefs.current[idx].credit = el;
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              const idx = lines.findIndex(l => l.key === record.key);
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
          onChange={e => updateLine(record.key, 'narration', e.target.value)}
          placeholder="Optional line narration"
        />
      ),
    },
    {
      title: '',
      width: 50,
      render: (_: any, record: JournalLine) =>
        lines.length > 2 ? (
          <Button
            type="text"
            danger
            icon={<DeleteOutlined />}
            onClick={() => removeLine(record.key)}
          />
        ) : null,
    },
  ];

  const canSave =
    !loading &&
    !accountsLoading &&
    !accountsError &&
    lines.length >= 2 &&
    isBalanced &&
    lines.every(l => l.accountId && l.amount > 0);

  if (!open) return null;

  return (
    <Modal
      title={
        <Space>
          <CalendarOutlined />
          <span>{editMode ? 'Edit Journal Voucher' : 'Journal Voucher'}</span>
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
          loading={externalLoading || loading}
          disabled={!canSave || externalLoading}
          onClick={handleSave}
        >
          {editMode ? 'Update Voucher' : 'Save Voucher'}
        </Button>,
      ]}
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={accountsLoading || loading}>
        {accountsError && (
          <Alert
            message={accountsError}
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}
        <Form
          form={form}
          layout="vertical"
          initialValues={editMode && initialValues ? initialValues : {
            date: new Date().toISOString().split('T')[0],
            voucherNo: 'JV_XXXX_2026',
          }}
        >
          <Row gutter={16}>
            <Col span={6}>
              <Form.Item label="Date" name="date" rules={[{ required: true, message: 'Date is required' }]}>
                <Input type="date" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher No." name="voucherNo">
                <Input placeholder="Auto-generated" readOnly />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Voucher Type">
                <Input value="Journal" readOnly style={{ background: '#fafafa', fontWeight: 500 }} />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Reference (optional)" name="reference">
                <Input placeholder="Cheque No / Invoice No etc." />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            label="Narration"
            name="narration"
            rules={[{ required: true, message: 'Narration is required' }]}
          >
            <Input.TextArea rows={2} placeholder="Purpose of this journal entry..." />
          </Form.Item>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              message="Voucher is out of balance"
              description={
                <div>
                  Total Debit: {companyCurrency} {totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  <br />
                  Total Credit: {companyCurrency} {totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  <br />
                  <strong>Difference: {companyCurrency} {Math.abs(totalDebit - totalCredit).toLocaleString('en-IN')}</strong>
                </div>
              }
              type="error"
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
                  {companyCurrency} {totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <Text strong>Total Credit</Text>
                <div style={{ fontSize: 22, color: '#f5222d', fontWeight: 600 }}>
                  {companyCurrency} {totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </Space>
          </div>

          <div style={{ marginTop: 24, textAlign: 'right' }}>
            <Tooltip title="Add new line (Ctrl/Cmd + Enter in last row)">
              <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
                Add Line
              </Button>
            </Tooltip>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default NewJournalVoucher;