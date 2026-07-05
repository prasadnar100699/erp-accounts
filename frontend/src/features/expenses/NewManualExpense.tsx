// src/features/expenses/NewManualExpense.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  Button,
  DatePicker,
  message,
  Row,
  Col,
  Upload,
  Typography,
  Space,
  Spin,
  Divider,
  Alert,
} from 'antd';
import {
  DollarOutlined,
  UploadOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import api from '@/lib/api';
import { AppRoute } from '@/types/types';

const { TextArea } = Input;

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'INR'];

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
  label: string;
}

interface PaymentModeOption {
  id: string;
  name: string;
  description?: string;
  ledger_account_id?: string;
  ledger_code?: string;
  ledger_name?: string;
  label: string;
  is_cash?: boolean; // we'll detect if it's Cash
}

interface MappedBank {
  bank_id: number;
  bank_name: string;
  swift_code?: string;
  ledger_account_id: number;
  ledger_code?: string;
  ledger_name?: string;
}

interface NewManualExpenseProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const NewManualExpense: React.FC<NewManualExpenseProps> = ({ visible, onClose, onSuccess }) => {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [loadingStep, setLoadingStep] = useState('Initializing...');
  const [error, setError] = useState<string | null>(null);

  const [glAccounts, setGlAccounts] = useState<AccountOption[]>([]);
  const [paymentModes, setPaymentModes] = useState<PaymentModeOption[]>([]);
  const [bankOptions, setBankOptions] = useState<PaymentModeOption[]>([]); // filtered for non-cash
  const [mappedBanks, setMappedBanks] = useState<MappedBank[]>([]);
  const [fileList, setFileList] = useState<UploadFile[]>([]);

  // Watch payment mode change to auto-set bank account
  const paymentMode = Form.useWatch('paymentMode', form);

  useEffect(() => {
    if (!visible) return;

    const loadData = async () => {
      setFetching(true);
      setError(null);
      try {
        // Step 1: Load Expense GL Accounts
        setLoadingStep('Loading expense accounts...');
        const coaRes = await api.get('/api/v1/general-ledger/accounts/balances?is_active=true');
        const accounts = coaRes.data?.data || coaRes.data || [];

        const expenseAccounts = accounts
          .filter((a: any) =>
            !a.is_group &&
            a.allow_posting !== false &&
            (a.account_type?.toLowerCase().includes('expense') ||
             a.code?.startsWith('5') || a.code?.startsWith('6'))
          )
          .map((a: any) => ({
            id: String(a.id),
            value: String(a.id),
            code: a.code || '',
            name: a.name,
            type: a.account_type || 'Expense',
            label: `${a.code ? a.code + ' — ' : ''}${a.name}`,
          }));

        setGlAccounts(expenseAccounts);

        // Step 2: Load Payment Modes (including Cash & Banks with ledger mapping)
        setLoadingStep('Loading payment modes & banks...');
        const modesRes = await api.get('/payment-modes'); // assuming this returns all modes with ledger info
        const modes = modesRes.data || [];

        const formattedModes = modes
          .filter((m: any) => m.is_active)
          .map((m: any) => ({
            id: String(m.id),
            value: String(m.id),
            name: m.name,
            description: m.description,
            ledger_account_id: m.ledger_account_id,
            ledger_code: m.ledger_account?.code,
            ledger_name: m.ledger_account?.name,
            label: m.ledger_account
              ? `${m.name} - ${m.ledger_account.code || ''} (${m.ledger_account.name || ''})`
              : m.name,
            is_cash: m.name.toLowerCase() === 'cash',
          }));

        setPaymentModes(formattedModes);

        // Step 3: Load Mapped Bank Accounts
        setLoadingStep('Loading bank accounts...');
        const banksRes = await api.get('/ar/banks/mapped');
        const banksData: MappedBank[] = banksRes.data || [];
        setMappedBanks(banksData);

        // Convert mapped banks to bank options for dropdown
        const bankOptions = banksData.map((b) => ({
          id: String(b.bank_id),
          value: String(b.bank_id),
          name: b.bank_name,
          description: b.swift_code,
          ledger_account_id: String(b.ledger_account_id),
          ledger_code: b.ledger_code,
          ledger_name: b.ledger_name,
          label: b.ledger_code
            ? `${b.bank_name} - ${b.ledger_code} (${b.ledger_name || ''})`
            : b.bank_name,
          is_cash: false,
        }));

        setBankOptions(bankOptions);

        if (formattedModes.length === 0) {
          message.warning('No payment modes configured with ledger accounts');
        }

      } catch (err: any) {
        console.error('Data load failed:', err);
        const errMsg = err.response?.data?.detail || err.message || 'Unknown error';
        setError(`Failed to load data: ${errMsg}`);
        message.error('Failed to load required data');
      } finally {
        setFetching(false);
      }
    };

    loadData();
  }, [visible]);

  // Auto-select bank account when non-cash payment mode is selected
  useEffect(() => {
    if (!paymentMode || paymentModes.length === 0) return;

    const selectedMode = paymentModes.find(m => m.id === paymentMode);

    if (selectedMode?.is_cash) {
      // For cash mode, clear bank account selection
      form.setFieldsValue({ bankAccount: undefined });
    } else {
      // For non-cash modes → auto-select first available mapped bank
      if (bankOptions.length > 0) {
        const firstBank = bankOptions[0];
        form.setFieldsValue({ bankAccount: firstBank.id });
      } else {
        form.setFieldsValue({ bankAccount: undefined });
      }
    }
  }, [paymentMode, paymentModes, form, bankOptions]);

  const handleFileChange = ({ fileList: newFileList }: { fileList: UploadFile[] }) => {
    setFileList(newFileList.slice(-1));
  };

  const beforeUpload = (file: UploadFile) => {
    const isValid = ['image/jpeg', 'image/png', 'application/pdf'].includes(file.type || '');
    if (!isValid) message.error('Only JPG/PNG/PDF allowed!');
    return isValid && false; // prevent auto upload
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);

      if (Number(values.amount) <= 0) {
        throw new Error('Amount must be greater than zero');
      }

      let receipt_base64: string | undefined = undefined;
      if (fileList.length > 0 && fileList[0].originFileObj) {
        const file = fileList[0].originFileObj as File;
        receipt_base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
      }

      const selectedMode = paymentModes.find(m => m.id === values.paymentMode);
      let paymentAccountId: number;

      // Explicit checks before sending
      if (!values.amount || isNaN(Number(values.amount)) || Number(values.amount) <= 0) {
        message.error('Please enter a valid positive amount');
        return;
      }

      if (!values.account) {
        message.error('Please select GL Expense Account');
        return;
      }

      if (selectedMode?.is_cash) {
        // For cash mode, use the mode's own ledger account
        if (!selectedMode.ledger_account_id) {
          throw new Error('Cash payment mode does not have a ledger account configured');
        }
        paymentAccountId = Number(selectedMode.ledger_account_id);
      } else {
        // For non-cash modes, use the selected bank account
        if (!values.bankAccount) {
          throw new Error('Bank account is required for non-cash payments');
        }
        paymentAccountId = Number(values.bankAccount);
      }

      const payload = {
        expense_date: values.date.format('YYYY-MM-DD'),
        payee_name: values.payee.trim(),
        payment_mode_id: Number(values.paymentMode),
        payment_account_id: Number(paymentAccountId), // from your logic
        account_id: Number(values.account),           // ← must not be NaN
        amount: Number(values.amount),                // ← must be valid number
        tax_amount: values.tax ? Number(values.tax) : 0,
        currency: values.currency || 'INR',
        reference_number: values.reference?.trim() || null,
        bill_date: values.billDate ? values.billDate.format('YYYY-MM-DD') : null,
        cost_center: values.costCenter?.trim() || null,
        description: values.description?.trim() || '',
        receipt_base64,
      };

      // Final safety check
      if (isNaN(payload.amount) || payload.amount <= 0) {
        throw new Error('Invalid amount value');
      }

      console.log('Submitting payload:', payload);

      const response = await api.post('/expenses/manual', payload);

      message.success(`Expense posted! Voucher: ${response.data.voucher_number || 'Success'}`);

      form.resetFields();
      setFileList([]);
      onClose();
      if (onSuccess) onSuccess();

    } catch (err: any) {
      console.error('Submit failed:', err);
      message.error(err.response?.data?.detail || err.message || 'Failed to post expense');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (form.isFieldsTouched() || fileList.length > 0) {
      Modal.confirm({
        title: 'Discard changes?',
        okText: 'Yes, discard',
        okType: 'danger',
        onOk: () => {
          form.resetFields();
          setFileList([]);
          onClose();
        },
      });
    } else {
      onClose();
    }
  };

  const handleAddCategory = () => {
    message.info('Redirecting to Chart of Accounts to add new expense category...');
    navigate('/accounting/chart-of-accounts');
    onClose();
  };

  return (
    <Modal
      title={
        <Space>
          <DollarOutlined style={{ color: '#1890ff' }} />
          <span>New Manual Expense Voucher</span>
        </Space>
      }
      open={visible}
      onCancel={handleCancel}
      width={1000}
      footer={null}
      maskClosable={false}
      destroyOnClose
      centered
    >
      {fetching ? (
        <div className="text-center py-12">
          <Spin size="large" />
          <p className="mt-4 text-gray-600">{loadingStep}</p>
        </div>
      ) : error ? (
        <Alert
          message="Error Loading Data"
          description={error}
          type="error"
          showIcon
          className="my-8"
        />
      ) : (
        <Form
          form={form}
          layout="vertical"
          initialValues={{ date: dayjs(), currency: 'INR' }}
          onFinish={handleSubmit}
        >
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="Date" name="date" rules={[{ required: true, message: 'Date is required' }]}>
                <DatePicker format="DD-MM-YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="Payee / Vendor" name="payee" rules={[{ required: true }]}>
                <Input placeholder="Supplier or payee name" />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="Payment Mode" name="paymentMode" rules={[{ required: true }]}>
                <Select
                  showSearch
                  placeholder="Select payment mode"
                  options={paymentModes}
                  optionFilterProp="label"
                  filterOption={(input, option) =>
                    (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                  }
                />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="GL Account (Expense)" name="account" rules={[{ required: true }]}>
                <Select
                  showSearch
                  placeholder="Search expense account..."
                  filterOption={(input, option) =>
                    (option?.label ?? '').toLowerCase().includes(input.toLowerCase())
                  }
                  options={glAccounts}
                  dropdownRender={(menu) => (
                    <>
                      {menu}
                      <Divider style={{ margin: '8px 0' }} />
                      <Button type="text" icon={<PlusOutlined />} block onClick={handleAddCategory}>
                        + Add New Expense Category
                      </Button>
                    </>
                  )}
                />
              </Form.Item>
            </Col>

            {paymentMode && !paymentModes.find(m => m.id === paymentMode)?.is_cash && (
              <Col span={8}>
                <Form.Item
                  label="Bank Account"
                  name="bankAccount"
                  rules={[{ required: true, message: 'Bank account is required' }]}
                >
                  <Select
                    showSearch
                    placeholder="Select bank account"
                    options={bankOptions}
                    optionFilterProp="label"
                    disabled={bankOptions.length === 0}
                  />
                </Form.Item>
                {bankOptions.length === 0 && (
                  <p className="text-amber-600 text-xs mt-1">
                    No bank accounts mapped to ledger. Contact admin.
                  </p>
                )}
              </Col>
            )}

            <Col span={8}>
              <Form.Item label="Amount" required>
                <Input.Group compact>
                  <Form.Item
                    name="amount"
                    noStyle
                    rules={[
                      { required: true, message: 'Amount is required' },
                      { type: 'number', min: 0.01, message: 'Amount must be greater than 0' },
                    ]}
                  >
                    <InputNumber
                      style={{ width: '60%' }}
                      min={0.01}
                      precision={2}
                      placeholder="0.00"
                      parser={(value) => {
                        const parsed = parseFloat(value as string);
                        return isNaN(parsed) ? 0 : parsed;
                      }}
                    />
                  </Form.Item>
                  <Form.Item name="currency" noStyle>
                    <Select style={{ width: '40%' }} options={CURRENCIES.map(c => ({ value: c, label: c }))} />
                  </Form.Item>
                </Input.Group>
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item
                label="Tax / VAT"
                name="tax"
                rules={[
                  {
                    validator: (_, value) => {
                      if (!value) return Promise.resolve();
                      const num = parseFloat(value);
                      if (isNaN(num)) return Promise.reject(new Error('Tax must be a valid number'));
                      if (num < 0) return Promise.reject(new Error('Tax cannot be negative'));
                      return Promise.resolve();
                    },
                  },
                ]}
              >
                <Input
                  placeholder="Amount or % (e.g. 1000 or 18)"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="Reference / Invoice #" name="reference">
                <Input placeholder="Invoice or ref number" />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="Bill Date (optional)" name="billDate">
                <DatePicker format="DD-MM-YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>

            <Col span={8}>
              <Form.Item label="Cost Center" name="costCenter">
                <Input placeholder="e.g. Pune Warehouse, Head Office" />
              </Form.Item>
            </Col>

            <Col span={24}>
              <Form.Item label="Description / Purpose" name="description">
                <TextArea rows={3} placeholder="Purpose, vendor details, notes..." />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="Attach Receipt">
            <Upload
              listType="picture"
              maxCount={1}
              accept="image/jpeg,image/png,application/pdf"
              fileList={fileList}
              onChange={handleFileChange}
              beforeUpload={beforeUpload}
            >
              <Button icon={<UploadOutlined />}>Upload Receipt (JPG/PNG/PDF)</Button>
            </Upload>
          </Form.Item>

          <div className="flex justify-end gap-3 mt-8">
            <Button onClick={handleCancel} disabled={submitting}>
              Cancel
            </Button>
            <Button type="primary" htmlType="submit" loading={submitting}>
              Create & Post Expense
            </Button>
          </div>
        </Form>
      )}
    </Modal>
  );
};

export default NewManualExpense;