import React, { useEffect, useMemo } from 'react';
import {
  Modal,
  Form,
  DatePicker,
  Select,
  Input,
  InputNumber,
  message,
  Spin,
  Row,
  Col,
} from 'antd';
import dayjs from 'dayjs';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import api from '@/lib/api';

const { TextArea } = Input;

const formatBalance = (balance: number, currency: string) => {
  const absValue = Math.abs(balance);
  return `${balance < 0 ? '-' : ''}${currency} ${absValue.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

interface Ledger {
  id: number;
  code: string;
  name: string;
  type: string;
  currency: string;
  balance: number;
  allow_posting: boolean;
  is_group: boolean;
  bank_id?: number;
  bank_name?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  paymentData: any; // the PurchaseExpense row
}

const PurchaseExpensePaymentModal: React.FC<Props> = ({
  open,
  onClose,
  onSuccess,
  paymentData,
}) => {
  const [form] = Form.useForm();

  const isInternational = paymentData?.isLocal === false;

  // Fetch COA
  const { data: rawLedgers = [], isLoading: ledgersLoading } = useQuery({
    queryKey: ['active-coa-for-payment'],
    queryFn: async () => {
      const res = await api.get('/general-ledger/coa/flat', {
        params: { is_active: true },
      });
      return (res.data?.data || res.data || []).map((item: any) => ({
        id: Number(item.id),
        code: String(item.code || ''),
        name: String(item.name || ''),
        type: String(item.type || item.account_type || ''),
        currency: String(item.currency || 'BIF'),
        balance: Number(item.balance || 0),
        allow_posting: Boolean(item.allow_posting),
        is_group: Boolean(item.is_group),
        bank_id: item.bank_id != null ? Number(item.bank_id) : undefined,
        bank_name: item.bank_name ? String(item.bank_name) : undefined,
      }));
    },
    enabled: open,
  });

  const cashBankLedgers = useMemo(() => {
    return rawLedgers.filter((l) => {
      if (!l.allow_posting || l.is_group) return false;
      const nameLower = l.name.toLowerCase();
      const isAsset = l.type.toUpperCase() === 'ASSET';
      const isBank =
        nameLower.includes('bank') ||
        l.code.startsWith('111') ||
        l.code.startsWith('112');
      const isCash = nameLower.includes('cash');

      if (isInternational) {
        return isAsset && isBank && !isCash;
      }
      return isAsset && (isCash || isBank);
    });
  }, [rawLedgers, isInternational]);

  const selectedAccountId = Form.useWatch('accountId', form);
  const selectedAccountObj = cashBankLedgers.find((l) => l.id === selectedAccountId);

  // Pre-fill + check existing payment
  useEffect(() => {
    if (!open || !paymentData) return;

    const values: any = {
      amount: paymentData.outstandingAmount ?? paymentData.amount,
      date: dayjs(),
      narration: `Purchase Expense payment for ${paymentData.invoiceNumber || paymentData.expenseId}`,
    };

    if (cashBankLedgers.length > 0 && paymentData.bankKey) {
      const matched = cashBankLedgers.find(
        (l) => l.bank_id != null && Number(l.bank_id) === Number(paymentData.bankKey),
      );
      if (matched) values.accountId = matched.id;
    }

    form.setFieldsValue(values);

    // Check if payment already exists
    api
      .get(`/purchase-expense-payments/check/${paymentData.expenseId}`)
      .then((res) => {
        if (res.data?.exists) {
          message.info('Payment already exists for this expense');
          onClose();
        }
      })
      .catch(() => {});
  }, [open, paymentData, cashBankLedgers]);

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      const payload = {
        expense_id: Number(paymentData.expenseId),
        payment_mode: values.mode || (isInternational ? 'BANK_TRANSFER' : 'CASH'),
        ledger_account_id: Number(values.accountId),
        reference_no: values.referenceNo,
        narration: values.narration,
        created_by: JSON.parse(localStorage.getItem('user') || '{}').id || 1,
      };

      const res = await api.post('/purchase-expense-payments', payload);
      return res.data;
    },

    onSuccess: (data) => {
      if (data.success === false) {
        if (data.already_exists) {
          message.warning(`Payment already exists! ID: ${data.payment_id}`);
        } else {
          message.warning(data.message || 'Payment already processed');
        }
        onSuccess?.();
        onClose();
        return;
      }

      form.resetFields();
      onSuccess?.();
      onClose();

      if (isInternational) {
        message.success(
          data.message ||
            'International payment created. Generate bank slip from the list when ready.',
        );
      } else {
        message.success('Purchase Expense Payment created successfully!');
        Modal.confirm({
          title: 'Download Payment Voucher?',
          content: 'Would you like to download the payment voucher PDF now?',
          okText: 'Download PDF',
          cancelText: 'Later',
          onOk: async () => {
            try {
              const res = await api.get(
                `/purchase-expense-payments/${data.payment_id}/pdf`,
                { responseType: 'blob' },
              );
              const url = window.URL.createObjectURL(new Blob([res.data]));
              const link = document.createElement('a');
              link.href = url;
              link.setAttribute(
                'download',
                `PE_Payment_${data.voucher_number || data.payment_id}.pdf`,
              );
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.URL.revokeObjectURL(url);
              message.success('PDF downloaded');
            } catch {
              message.error('Failed to download PDF');
            }
          },
        });
      }
    },

    onError: (err: any) => {
      const errorMsg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        'Failed to create payment';
      message.error(errorMsg);
    },
  });

  const handleSubmit = () => {
    form
      .validateFields()
      .then((values) => createMutation.mutate(values))
      .catch(() => {});
  };

  if (!paymentData) return null;

  return (
    <Modal
      title={`Purchase Expense Payment ${isInternational ? '(International)' : '(Local)'}`}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create Voucher"
      okButtonProps={{
        icon: <ArrowRightOutlined />,
        loading: createMutation.isPending,
      }}
      width={800}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={ledgersLoading}>
        <Form form={form} layout="vertical" onFinish={(v) => createMutation.mutate(v)}>
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="Voucher Type">
                <Input value="Purchase Expense Payment" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Voucher No.">
                <Input value="PV/YYYY/XXXX" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="date" label="Date" rules={[{ required: true }]}>
                <DatePicker format="DD-MMM-YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="accountId"
                label="Pay From"
                rules={[{ required: true, message: 'Please select an account' }]}
              >
                <Select
                  showSearch
                  placeholder="Select Cash / Bank Account"
                  optionFilterProp="label"
                  filterOption={(input, option) =>
                    String(option?.label ?? '')
                      .toLowerCase()
                      .includes(input.toLowerCase())
                  }
                  options={cashBankLedgers.map((l) => ({
                    value: l.id,
                    label: `${l.name} (${l.code})`,
                    title: formatBalance(l.balance, l.currency),
                  }))}
                  optionRender={(option) => {
                    const ledger = cashBankLedgers.find((l) => l.id === option.value);
                    if (!ledger) return option.label;
                    return (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          width: '100%',
                          alignItems: 'center',
                          gap: 12,
                        }}
                      >
                        <span>
                          {ledger.name} ({ledger.code})
                        </span>
                        <span
                          style={{
                            color: ledger.balance < 0 ? '#ff4d4f' : '#52c41a',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatBalance(ledger.balance, ledger.currency)}
                        </span>
                      </div>
                    );
                  }}
                />
              </Form.Item>

              {selectedAccountObj && (
                <div
                  style={{
                    marginTop: -12,
                    marginBottom: 8,
                    fontSize: 13,
                    fontWeight: 600,
                    color: selectedAccountObj.balance < 0 ? '#ff4d4f' : '#52c41a',
                  }}
                >
                  Current Balance:{' '}
                  {formatBalance(selectedAccountObj.balance, selectedAccountObj.currency)}
                </div>
              )}
            </Col>
            <Col span={12}>
              <Form.Item label="Pay To">
                <Input value={paymentData.supportingAccountName || '—'} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="amount" label="Amount" rules={[{ required: true }]}>
                <InputNumber style={{ width: '100%' }} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="narration" label="Narration" rules={[{ required: true }]}>
            <TextArea rows={3} />
          </Form.Item>
        </Form>
      </Spin>
    </Modal>
  );
};

export default PurchaseExpensePaymentModal;