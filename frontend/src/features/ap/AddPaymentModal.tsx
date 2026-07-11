// frontend/src/features/ap/AddPaymentModal.tsx
import React, { useEffect, useMemo, useState } from 'react';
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
  Alert,
  Row,
  Col,
} from 'antd';
import dayjs from 'dayjs';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import api from '@/lib/api';

const { TextArea } = Input;

// Shape returned by GET /ar/banks/mapped?fiscal_period_id={id}
interface MappedBank {
  bank_id: number;
  bank_name: string;
  swift_code: string | null;
  ledger_account_id: number;
  ledger_code: string;
  ledger_name: string;
  currency: string;
  balance: number;
}

interface SupplierPaymentData {
  supplier_id: string;
  supplier_key?: number | string;
  payment_waiting_id?: number | string;
  id?: number | string;
  waiting_id?: number | string;
  supplier_name: string;
  supplier_category?: 'INTERNATIONAL' | 'DOMESTIC';
  invoice_number: string;
  total_amount: number;
  remaining_amount: number;
  bank_key?: string | number;
  bank_name?: string;
  currency: string;
  ledger_account_id?: number;
  ledger_name?: string;
  ledger_code?: string;
  fiscal_period_id?: number;

  bank_mapping_exists?: boolean;
  slip_template_exists?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  paymentData: SupplierPaymentData | null;
}

const AddPaymentModal: React.FC<Props> = ({
  open,
  onClose,
  onSuccess,
  paymentData,
}) => {
  const [form] = Form.useForm();

  const isInternational = paymentData?.supplier_category === 'INTERNATIONAL';

  const hasNoBankAssigned =
    !paymentData?.bank_key &&
    (!paymentData?.bank_name || paymentData.bank_name === 'N/A');

  // The ledger_account_id the user picked in the "Account (From)" field
  // when the invoice itself has no bank assigned.
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedAccountId(null);
    }
  }, [open, paymentData]);

  const fiscalPeriodId = paymentData?.fiscal_period_id ?? 1;

  const {
    data: mappedBanksData,
    isLoading: banksLoading,
    isError: banksError,
  } = useQuery<MappedBank[]>({
    queryKey: ['ar-banks-mapped', fiscalPeriodId],
    queryFn: async () => {
      const res = await api.get('/ar/banks/mapped', {
        params: { fiscal_period_id: fiscalPeriodId },
      });
      return res.data || [];
    },
    enabled: open && hasNoBankAssigned,
  });

  const banks: MappedBank[] = mappedBanksData || [];

  const canProceed = !hasNoBankAssigned || selectedAccountId !== null;

  const selectedDate = Form.useWatch('date', form);

  // The account actually being credited — either the bank already assigned
  // to the invoice, or the one the user picked in the Account (From) field.
  const selectedAccountObj: MappedBank | null = useMemo(() => {
    if (hasNoBankAssigned) {
      if (!selectedAccountId) return null;
      return banks.find((b) => Number(b.ledger_account_id) === selectedAccountId) || null;
    }

    if (!paymentData?.ledger_account_id || !paymentData?.ledger_name) {
      return null;
    }

    return {
      bank_id: Number(paymentData.bank_key),
      bank_name: paymentData.bank_name || '',
      swift_code: null,
      ledger_account_id: paymentData.ledger_account_id,
      ledger_code: paymentData.ledger_code || '',
      ledger_name: paymentData.ledger_name,
      currency: paymentData.currency || 'INR',
      balance: 0,
    };
  }, [hasNoBankAssigned, selectedAccountId, banks, paymentData]);

  useEffect(() => {
    if (open && paymentData?.ledger_account_id) {
      form.setFieldValue('accountId', paymentData.ledger_account_id);
    }
  }, [open, paymentData]);

  // Auto-fill initial values
  useEffect(() => {
    if (!open || !paymentData) return;

    form.setFieldsValue({
      date: dayjs(),
      amount: paymentData.remaining_amount,
      narration: `Being amount paid towards ${paymentData.supplier_name} - Invoice ${paymentData.invoice_number}`,
    });
  }, [open, paymentData]);

  const voucherNumber = useMemo(() => {
    if (!selectedDate) return 'PV/YYYY/XXXX';
    return `PV/${dayjs(selectedDate).format('YYYY')}/XXXX`;
  }, [selectedDate]);

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      const waitingId =
        paymentData?.payment_waiting_id || paymentData?.id || paymentData?.waiting_id;

      if (!waitingId) {
        throw new Error('waiting_id is missing from paymentData');
      }

      if (hasNoBankAssigned && !selectedAccountObj) {
        throw new Error('Please assign a bank to this invoice before proceeding');
      }

      const bank_id = selectedAccountObj?.bank_id;
      const bank_name = selectedAccountObj?.bank_name;
      const account_id = selectedAccountObj?.ledger_account_id ?? paymentData?.ledger_account_id;

      const payload: any = {
        waiting_id: Number(waitingId),
        supplier_key: paymentData?.supplier_key || paymentData?.supplier_id,
        supplier_id: paymentData?.supplier_id,
        invoice_number: paymentData?.invoice_number,
        account_id,
        amount: Number(values.amount || 0),
        narration: values.narration,
        is_international: isInternational,
        company_id: 1,
        branch_id: 1,
        currency: selectedAccountObj?.currency || paymentData?.currency || 'INR',
        date: values.date?.format('YYYY-MM-DD'),

        // Bank information
        bank_id,
        bank_name,
      };

      const res = await api.post('/ap/supplier-payments/create-voucher', payload);
      return res.data;
    },
    onSuccess: (data) => {
      message.success(
        `Payment Voucher ${data.voucher_number} created using ledger ${selectedAccountObj?.ledger_name}`
      );
      form.resetFields();
      setSelectedAccountId(null);
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail || err?.message || '';

      if (detail.includes('assign a bank') || detail.includes('No bank assigned to invoice')) {
        Modal.error({
          title: 'Bank Not Assigned',
          content:
            'This invoice does not have a bank assigned. Please select an account above before creating the payment voucher.',
          okText: 'OK',
        });
        return;
      }

      if (detail.includes('Bank ledger mapping')) {
        Modal.error({
          title: 'Bank Ledger Mapping Missing',
          content:
            'The selected bank is not mapped to any Ledger Account. Please configure Bank Ledger Mapping first.',
          okText: 'OK',
        });
        return;
      }

      if (detail.includes('Bank slip template')) {
        Modal.error({
          title: 'Bank Slip Template Missing',
          content: 'No Bank Slip Template is configured for this bank. Please configure a template before creating the voucher.',
          okText: 'OK',
        });
        return;
      }

      Modal.error({
        title: 'Voucher Creation Failed',
        content: detail || 'Failed to create supplier payment voucher.',
        okText: 'OK',
      });
    },
  });

  const handleSubmit = () => {
    form.validateFields().then((values) => {
      if (hasNoBankAssigned && !selectedAccountId) {
        message.error('Please select an account before creating voucher');
        return;
      }
      if (!values.amount || Number(values.amount) <= 0) {
        form.setFields([{ name: 'amount', errors: ['Amount must be greater than 0'] }]);
        return;
      }
      createMutation.mutate(values);
    });
  };

  if (!paymentData) return null;

  return (
    <Modal
      title={`Supplier Payment Voucher ${isInternational ? '(International)' : '(Domestic)'}`}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create Voucher"
      okButtonProps={{
        icon: <ArrowRightOutlined />,
        loading: createMutation.isPending,
        disabled: !canProceed,
      }}
      width={1100}
      styles={{ body: { maxHeight: '82vh', overflowY: 'auto', padding: 24 } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={banksLoading && hasNoBankAssigned} tip="Loading accounts...">
        {banksError && hasNoBankAssigned && (
          <Alert
            type="error"
            message="Failed to load mapped banks"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        <Form form={form} layout="vertical">
          {/* Header */}
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="Voucher Type">
                <Input value="Supplier Payment" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Voucher No.">
                <Input value={voucherNumber} disabled />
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
              {hasNoBankAssigned ? (
                <Form.Item
                  name="accountId"
                  label="Account (From) *"
                  rules={[{ required: true, message: 'Please select an account' }]}
                  extra="No bank is assigned to this invoice — select the account to pay from."
                >
                  <Select
                    placeholder="Select account"
                    loading={banksLoading}
                    onChange={(value) => setSelectedAccountId(value)}
                    options={banks.map((bank) => ({
                      value: bank.ledger_account_id,
                      label: `${bank.bank_name} (${bank.ledger_code} - ${bank.ledger_name}) · ${bank.currency} ${bank.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`,
                    }))}
                    notFoundContent={
                      banksLoading ? 'Loading...' : 'No mapped banks found for this fiscal period'
                    }
                  />
                </Form.Item>
              ) : (
                <Form.Item label="Account (From)">
                  <Input
                    disabled
                    value={
                      selectedAccountObj
                        ? `${selectedAccountObj.bank_name} (${selectedAccountObj.ledger_code} - ${selectedAccountObj.ledger_name})`
                        : 'Bank Mapping Missing'
                    }
                  />
                </Form.Item>
              )}
            </Col>

            <Col span={12}>
              <Form.Item label="Particulars (To)">
                <Input value={paymentData.supplier_name} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="amount" label="Amount" rules={[{ required: true }]}>
                <InputNumber
                  style={{ width: '100%' }}
                  disabled
                  formatter={(value) =>
                    value ? `₹ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''
                  }
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Narration */}
          <Form.Item name="narration" label="Narration" rules={[{ required: true, max: 500 }]}>
            <TextArea rows={3} placeholder="Being amount paid towards ..." maxLength={500} showCount />
          </Form.Item>

          <Divider />

          {/* Accounting Preview */}
          <div
            style={{
              background: '#f6f8fa',
              borderRadius: 8,
              padding: 16,
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 16 }}>Accounting Preview</div>

            {/* Debit */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span>
                <strong>Debit</strong>
              </span>

              <span>{paymentData.supplier_name}</span>

              <span>
                {Number(paymentData.remaining_amount).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>

            {/* Credit */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span>
                <strong>Credit</strong>
              </span>

              <span>
                {selectedAccountObj
                  ? `${selectedAccountObj.bank_name} (${selectedAccountObj.ledger_code} - ${selectedAccountObj.ledger_name})`
                  : 'Bank Not Selected'}
              </span>

              <span>
                {Number(paymentData.remaining_amount).toLocaleString('en-IN', {
                  minimumFractionDigits: 2,
                })}
              </span>
            </div>

            <Divider style={{ margin: '12px 0' }} />

            <div
              style={{
                textAlign: 'right',
                fontSize: 12,
                color: '#666',
              }}
            >
              Currency: {selectedAccountObj?.currency || paymentData.currency}
            </div>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default AddPaymentModal;