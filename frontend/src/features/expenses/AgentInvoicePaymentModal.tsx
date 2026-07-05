// frontend/src/features/expenses/AgentInvoicePaymentModal.tsx

import React, { useEffect, useMemo } from 'react';
import {
  Modal,
  Form,
  DatePicker,
  Select,
  Input,
  InputNumber,
  Divider,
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
      const fiscalPeriodId = Number(
        localStorage.getItem(
          'current_fiscal_period_id'
        )
      );

      const res = await api.get(
        '/general-ledger/coa/flat',
        {
          params: {
            is_active: true,
            fiscal_period_id:
              fiscalPeriodId,
          },
        }
      );
      return (res.data?.data || res.data || []).map((item: any) => ({
        id: Number(item.id),
        code: String(item.code || ''),
        name: String(item.name || ''),
        type: String(item.type || item.account_type || ''),
        currency: String(item.currency || 'INR'),
        balance: Number(item.balance || 0),
        allow_posting: Boolean(item.allow_posting),
        is_group: Boolean(item.is_group),
        bank_id: item.bank_id,
        bank_name: item.bank_name,
      }));
    },
    enabled: open,
  });

  const cashBankLedgers = useMemo(() => {
    return rawLedgers.filter((l) => {
      if (!l.allow_posting || l.is_group) return false;
      const nameLower = l.name.toLowerCase();
      const isAsset = l.type.toUpperCase() === 'ASSET';
      const isBank = nameLower.includes('bank') || l.code.startsWith('111') || l.code.startsWith('112');
      const isCash = nameLower.includes('cash');

      if (isInternational) {
        return isAsset && isBank && !isCash;
      }
      return isAsset && (isCash || isBank);
    });
  }, [rawLedgers, isInternational]);

  const selectedAccountId = Form.useWatch('accountId', form);
  const selectedAccountObj = cashBankLedgers.find((l) => l.id === selectedAccountId);

  // Pre-fill form and check for existing payment on open
  useEffect(() => {
    if (!open || !paymentData) return;

    form.setFieldsValue({
      amount: paymentData.remaining_amount,
      date: dayjs(),
      narration: `Agent payment for invoice ${paymentData.invoice_number || ''}`,
    });

    api.get(`/agent-payments/check/${paymentData.payment_waiting_id}`)
      .then(res => {
        if (res.data?.exists) {
          message.info("Payment already exists for this invoice");
          onClose();
        }
      })
      .catch(() => {
        // ignore
      });
  }, [open, paymentData]);

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      // fiscal_period_id is intentionally omitted here — the backend
      // (AgentPaymentService) resolves the current open fiscal period
      // itself via FiscalPeriodService when it isn't supplied.
      const payload = {
        payment_waiting_id: paymentData.payment_waiting_id,
        payment_mode: values.mode || (isInternational ? "BANK_TRANSFER" : "CASH"),
        ledger_account_id: values.accountId,
        reference_no: values.referenceNo,
        narration: values.narration,
        created_by: JSON.parse(localStorage.getItem("user") || "{}").id || 1,
      };

      const res = await api.post("/agent-payments/create-voucher", payload);
      return res.data;
    },

    onSuccess: (data) => {
      if (data.success === false) {
        if (data.already_exists) {
          message.warning(`Payment already exists! ID: ${data.payment_id}`);
        } else {
          message.warning(data.message || "Payment already processed");
        }
        onSuccess?.();
        onClose();
        return;
      }

      form.resetFields();
      onSuccess?.();

      if (isInternational) {
        // International flow: offer to generate bank slip immediately
        Modal.confirm({
          title: 'Generate Bank Slip?',
          content: 'International payment created successfully. Generate bank slip now?',
          okText: 'Generate Bank Slip',
          cancelText: 'Later',
          onOk: async () => {
            try {
              await api.post(`/agent-payments/${data.payment_id}/generate-bank-slip`);
              message.success("Bank Slip generated successfully");
              // Open the slip in a new tab so the user can review/print immediately
              window.open(`/api/v1/agent-payments/${data.payment_id}/bank-slip`, '_blank');
            } catch (err: any) {
              message.error(err?.response?.data?.detail || "Failed to generate bank slip");
            }
          },
          onCancel: () => {
            onClose();
          },
        });
      } else {
        // Domestic flow: offer to download payment voucher PDF
        message.success("Agent Payment Voucher created successfully!");
        Modal.success({
          title: 'Payment Voucher Created Successfully',
          content: (
            <div>
              <p>Payment voucher has been generated.</p>
              <p>Would you like to download the PDF now?</p>
            </div>
          ),
          okText: 'Download PDF',
          cancelText: 'Close',
          onOk: async () => {
            try {
              const res = await api.get(`/agent-payments/${data.payment_id}/pdf`, {
                responseType: 'blob',
              });
              const url = window.URL.createObjectURL(new Blob([res.data]));
              const link = document.createElement('a');
              link.href = url;
              link.setAttribute('download', `Agent_Payment_${data.voucher_number || data.payment_id}.pdf`);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              window.URL.revokeObjectURL(url);
              message.success("PDF downloaded successfully!");
            } catch (err) {
              message.error("Failed to download PDF");
            }
          },
          onCancel: () => {
            onClose();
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
    form.validateFields()
      .then((values) => createMutation.mutate(values))
      .catch(() => {
        // Validation failed — Ant Design highlights fields automatically
      });
  };

  if (!paymentData) return null;

  return (
    <Modal
      title={`Agent Payment Voucher ${isInternational ? '(International)' : '(Domestic)'}`}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create Voucher"
      okButtonProps={{ icon: <ArrowRightOutlined />, loading: createMutation.isPending }}
      width={1100}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={ledgersLoading}>
        <Form form={form} layout="vertical" onFinish={(values) => createMutation.mutate(values)}>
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
                rules={[{ required: true }]}
              >
                {selectedAccountObj && (
                  <div
                    style={{
                      marginTop: -12,
                      marginBottom: 16,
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
                <Select
                  showSearch
                  placeholder="Select Cash / Bank Account"
                  options={cashBankLedgers.map((l) => ({
                    value: l.id,
                    label: (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          width: '100%',
                          alignItems: 'center',
                        }}
                      >
                        <span>
                          {l.name} ({l.code})
                        </span>

                        <span
                          style={{
                            color:
                              l.balance < 0
                                ? '#ff4d4f'
                                : '#52c41a',
                            fontWeight: 600,
                            minWidth: 180,
                            textAlign: 'right',
                          }}
                        >
                          {formatBalance(
                            l.balance,
                            l.currency
                          )}
                        </span>
                      </div>
                    ),
                  }))}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Pay To">
                <Input value={paymentData.supplier_name} disabled />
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

          <Form.Item
            name="narration"
            label="Narration"
            rules={[{ required: true }]}
          >
            <TextArea rows={3} />
          </Form.Item>

          <Divider />

          <div style={{ background: '#f6f8fa', padding: 16, borderRadius: 8 }}>
            <div style={{ fontWeight: 600, marginBottom: 12 }}>Accounting Preview</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Debit (Agent):</span>
              <span>{paymentData.supplier_name}</span>
              <span>{Number(paymentData.remaining_amount).toLocaleString('en-IN')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
              <span>Credit (From):</span>
              <div style={{ textAlign: 'right' }}>
                <div>
                  {selectedAccountObj
                    ? `${selectedAccountObj.name} (${selectedAccountObj.code})`
                    : '—'}
                </div>

                {selectedAccountObj && (
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color:
                        selectedAccountObj.balance < 0
                          ? '#ff4d4f'
                          : '#52c41a',
                    }}
                  >
                    {formatBalance(
                      selectedAccountObj.balance,
                      selectedAccountObj.currency
                    )}
                  </div>
                )}
              </div>
              <span>{Number(paymentData.remaining_amount).toLocaleString('en-IN')}</span>
            </div>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default AgentInvoicePaymentModal;