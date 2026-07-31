// frontend/src/features/expenses/AgentInvoicePaymentModal.tsx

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

const formatBalance = (
  balance: number,
  currency: string
) => {
  const absValue = Math.abs(balance);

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
  paymentData: any;
}

const AgentInvoicePaymentModal: React.FC<Props> = ({
  open,
  onClose,
  onSuccess,
  paymentData,
}) => {
  const [form] = Form.useForm();

  const isInternational = paymentData?.supplier_category === 'INTERNATIONAL';

  // Fetch COA
  const { data: rawLedgers = [], isLoading: ledgersLoading } = useQuery({
    queryKey: ['active-coa-for-payment'],
    queryFn: async () => {

      const res = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
        },
      });
      return (res.data?.data || res.data || []).map((item: any) => ({
        id: Number(item.id),
        code: String(item.code || ''),
        name: String(item.name || ''),
        type: String(item.type || item.account_type || ''),
        currency: String(item.currency || 'INR'),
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
  const selectedAccountObj = cashBankLedgers.find(
    (l) => l.id === selectedAccountId
  );

  // Pre-fill form and check for existing payment on open
  useEffect(() => {
    if (!open || !paymentData) return;

    const values: any = {
      amount: paymentData.remaining_amount,
      date: dayjs(),
      narration: `Agent payment for invoice ${paymentData.invoice_number || ''}`,
    };

    // Resolve bank/cash ledger once the COA list is ready
    if (cashBankLedgers.length > 0) {
      let matchedLedger: Ledger | undefined;

      // 1. Prefer exact bank_id match
      if (paymentData.bank_key != null && paymentData.bank_key !== '') {
        matchedLedger = cashBankLedgers.find(
          (l) =>
            l.bank_id != null &&
            Number(l.bank_id) === Number(paymentData.bank_key)
        );
      }

      // 2. Fallback: match by bank_name (case-insensitive partial)
      if (!matchedLedger && paymentData.bank_name) {
        const target = String(paymentData.bank_name).toLowerCase().trim();
        matchedLedger = cashBankLedgers.find((l) => {
          const ledgerBank = (l.bank_name || l.name || '').toLowerCase();
          return (
            ledgerBank === target ||
            ledgerBank.includes(target) ||
            target.includes(ledgerBank)
          );
        });
      }

      if (matchedLedger) {
        values.accountId = matchedLedger.id;
      }
    }

    form.setFieldsValue(values);

    api
      .get(`/agent-payments/check/${paymentData.payment_waiting_id}`)
      .then((res) => {
        if (res.data?.exists) {
          message.info('Payment already exists for this invoice');
          onClose();
        }
      })
      .catch(() => {});
  }, [open, paymentData, cashBankLedgers]);

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      const payload = {
        payment_waiting_id: paymentData.payment_waiting_id,
        payment_mode:
          values.mode || (isInternational ? 'BANK_TRANSFER' : 'CASH'),
        ledger_account_id: values.accountId,
        reference_no: values.referenceNo,
        narration: values.narration,
        created_by:
          JSON.parse(localStorage.getItem('user') || '{}').id || 1,
      };

      const res = await api.post('/agent-payments', payload);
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
      onClose(); // always close the payment modal after a successful create

      if (isInternational) {
        // Do NOT generate / download bank slip here.
        // User generates it later from the list via "Generate Bank Slip".
        message.success(
          data.message ||
            'International Agent Payment created successfully. Generate bank slip from the list when ready.'
        );
      } else {
        // Domestic: payment is fully done at PAYMENT_CREATED.
        // Offer PDF download as a separate, non-blocking prompt.
        message.success('Agent Payment Voucher created successfully!');
        Modal.confirm({
          title: 'Download Payment Voucher?',
          content: 'Would you like to download the payment voucher PDF now?',
          okText: 'Download PDF',
          cancelText: 'Later',
          onOk: async () => {
            try {
              const res = await api.get(
                `/agent-payments/${data.payment_id}/pdf`,
                { responseType: 'blob' }
              );
              const url = window.URL.createObjectURL(new Blob([res.data]));
              const link = document.createElement('a');
              link.href = url;
              link.setAttribute(
                'download',
                `Agent_Payment_${data.voucher_number || data.payment_id}.pdf`
              );
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.URL.revokeObjectURL(url);
              message.success('PDF downloaded successfully!');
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
        'Failed to create agent payment voucher';
      message.error(errorMsg);
    },
  });

  const handleSubmit = () => {
    form
      .validateFields()
      .then((values) => createMutation.mutate(values))
      .catch(() => {
        // Validation failed — Ant Design highlights fields automatically
      });
  };

  if (!paymentData) return null;

  return (
    <Modal
      title={`Agent Payment Voucher ${
        isInternational ? '(International)' : '(Domestic)'
      }`}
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
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => createMutation.mutate(values)}
        >
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="Voucher Type">
                <Input value="Agent Payment" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Voucher No.">
                <Input value="PV/YYYY/XXXX" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name="date"
                label="Date"
                rules={[{ required: true }]}
              >
                <DatePicker
                  format="DD-MMM-YYYY"
                  style={{ width: '100%' }}
                />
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
                    // plain string for search + selected display
                    label: `${l.name} (${l.code})`,
                    // rich option UI
                    title: formatBalance(l.balance, l.currency),
                  }))}
                  optionRender={(option) => {
                    const ledger = cashBankLedgers.find(
                      (l) => l.id === option.value
                    );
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
                            color:
                              ledger.balance < 0 ? '#ff4d4f' : '#52c41a',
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
                    color:
                      selectedAccountObj.balance < 0
                        ? '#ff4d4f'
                        : '#52c41a',
                  }}
                >
                  Current Balance:{' '}
                  {formatBalance(
                    selectedAccountObj.balance,
                    selectedAccountObj.currency
                  )}
                </div>
              )}
            </Col>
            <Col span={12}>
              <Form.Item label="Pay To">
                <Input value={paymentData.supplier_name} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="amount"
                label="Amount"
                rules={[{ required: true }]}
              >
                <InputNumber style={{ width: '100%' }} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="narration"
            label="Narration"
            rules={[{ required: true }]}
          >
            <TextArea rows={3} />
          </Form.Item>
        </Form>
      </Spin>
    </Modal>
  );
};

export default AgentInvoicePaymentModal;