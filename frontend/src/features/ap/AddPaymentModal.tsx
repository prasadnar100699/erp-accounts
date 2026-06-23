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

interface Ledger {
  id: number;
  code: string;
  name: string;
  type: string;
  balance: number;
  currency: string;
  allow_posting: boolean;
  is_group: boolean;
  bank_id?: number;
  bank_name?: string;
}

interface PaymentMode {
  id: number;
  name: string;
  description?: string;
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

  bank_mapping_exists?: boolean;
  slip_template_exists?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  paymentData: SupplierPaymentData | null;
}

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
const AddPaymentModal: React.FC<Props> = ({
  open,
  onClose,
  onSuccess,
  paymentData,
}) => {
  const [form] = Form.useForm();

  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);

  // Watch form values
  const selectedMode = Form.useWatch('mode', form);
  const selectedDate = Form.useWatch('date', form);

  const isInternational = paymentData?.supplier_category === 'INTERNATIONAL';

  // Fetch Cash & Bank Ledgers (Chart of Accounts)
  // NOTE: endpoint/shape below is inferred from the `Ledger` interface and the
  // existing `/payment-modes` query pattern in this file. Adjust the URL and
  // any query params to match your actual backend route for cash/bank ledgers.
  const ledgersLoading = false;
  const coaError = null;

  const cashBankLedgers: Ledger[] = useMemo(() => {
    if (
      !paymentData?.ledger_account_id ||
      !paymentData?.ledger_name
    ) {
      return [];
    }

    return [
      {
        id: paymentData.ledger_account_id,
        code: paymentData.ledger_code || '',
        name: paymentData.ledger_name,
        type: 'BANK',
        balance: 0,
        currency: paymentData.currency || 'USD',
        allow_posting: true,
        is_group: false,
        bank_id: Number(paymentData.bank_key),
        bank_name: paymentData.bank_name,
      },
    ];
  }, [paymentData]);

  // Only postable, non-group ledgers are selectable as a "from" account.
  // For international payments, only Bank ledgers are valid (no cash wires).

  const selectedAccountObj =
    cashBankLedgers.length > 0
      ? cashBankLedgers[0]
      : null;

  const isSelectedAccountCash = useMemo(() => {
    if (!selectedAccountObj) return false;
    return (
      selectedAccountObj.type?.toLowerCase().includes('cash') ||
      selectedAccountObj.name?.toLowerCase().includes('cash')
    );
  }, [selectedAccountObj]);

  // Fetch Payment Modes - ONLY for Domestic
  const { data: modesData, isLoading: modesLoading } = useQuery({
    queryKey: ['payment-modes'],
    queryFn: async () => {
      const res = await api.get('/payment-modes');
      return res.data || [];
    },
    enabled: open && !isInternational,
  });

  useEffect(() => {
    if (modesData) setPaymentModes(modesData);
  }, [modesData]);

  useEffect(() => {
    if (
      open &&
      paymentData?.ledger_account_id
    ) {
      form.setFieldValue(
        'accountId',
        paymentData.ledger_account_id
      );
    }
  }, [open, paymentData]);

  // Available payment modes based on account selection
  const availablePaymentModes = useMemo(() => {
    if (isInternational) return [];
    if (isSelectedAccountCash) {
      return paymentModes.filter((m) => m.name.toLowerCase().includes('cash'));
    }
    return paymentModes.filter((m) => !m.name.toLowerCase().includes('cash'));
  }, [paymentModes, isSelectedAccountCash, isInternational]);

  // Auto-fill initial values
  useEffect(() => {
    if (!open || !paymentData) return;

    const defaultMode = isInternational
      ? 'NEFT/RTGS'
      : isSelectedAccountCash
      ? 'Cash'
      : paymentModes[0]?.name || 'Cash';

    form.setFieldsValue({
      date: dayjs(),
      amount: paymentData.remaining_amount,
      narration: `Being amount paid towards ${paymentData.supplier_name} - Invoice ${paymentData.invoice_number}`,
      mode: defaultMode,
    });
  }, [open, paymentData, isInternational, paymentModes, isSelectedAccountCash]);

  const voucherNumber = useMemo(() => {
    if (!selectedDate) return 'PV/YYYY/XXXX';
    return `PV/${dayjs(selectedDate).format('YYYY')}/XXXX`;
  }, [selectedDate]);

  // Payment mode type detection
  const modeLower = (selectedMode || '').toLowerCase().trim();

  const isCashLike = modeLower === 'cash' || modeLower === 'by cash';
  const isChequeLike = modeLower.includes('cheque') || modeLower.includes('check') || modeLower.includes('chq');
  const isDDLike = modeLower.includes('demand draft') || modeLower === 'dd';
  const isUPILike = modeLower === 'upi' || modeLower.includes('upi');
  const isBankTransferLike =
    modeLower.includes('bank transfer') ||
    modeLower === 'neft' ||
    modeLower === 'rtgs' ||
    modeLower === 'imps' ||
    modeLower.includes('transfer');

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      const waitingId =
        paymentData?.payment_waiting_id ||
        paymentData?.id ||
        paymentData?.waiting_id;

      if (!waitingId) {
        throw new Error('waiting_id is missing from paymentData');
      }


      // For international: use selected account's mapped bank_id/bank_name if available
      let bank_id: number | undefined = undefined;
      let bank_name: string | undefined = undefined;
      if (isInternational && selectedAccountObj) {
        bank_id = selectedAccountObj.bank_id;
        bank_name = selectedAccountObj.bank_name;
      } else {
        bank_id = paymentData?.bank_key ? Number(paymentData.bank_key) : undefined;
        bank_name = paymentData?.bank_name || undefined;
      }

      const payload: any = {
        waiting_id: Number(waitingId),
        supplier_key: paymentData?.supplier_key || paymentData?.supplier_id,
        supplier_id: paymentData?.supplier_id,
        invoice_number: paymentData?.invoice_number,
        account_id: paymentData?.ledger_account_id,
        payment_mode: values.mode || (isInternational ? 'BANK_TRANSFER' : 'Cash'),
        amount: Number(values.amount || 0),
        narration: values.narration,
        is_international: isInternational,
        company_id: 1,
        branch_id: 1,
        currency: paymentData?.currency || 'INR',
        date: values.date?.format('YYYY-MM-DD'),

        // Bank information
        bank_id,
        bank_name,

        // Mode-specific fields
        bank_reference: values.referenceNo || values.instrumentNo || undefined,
        cheque_number: isChequeLike ? values.chequeNo : undefined,
        cheque_date: isChequeLike ? values.chequeDate?.format('YYYY-MM-DD') : undefined,
        dd_number: isDDLike ? values.ddNo : undefined,
        dd_issue_date: isDDLike ? values.ddDate?.format('YYYY-MM-DD') : undefined,
        upi_id: isUPILike ? values.upiId : undefined,
        upi_transaction_id: isUPILike ? values.upiTransactionId : undefined,
      };

      const res = await api.post('/ap/supplier-payments/create-voucher', payload);
      return res.data;
    },
    onSuccess: (data) => {
      message.success(`Payment Voucher ${data.voucher_number} created using ledger ${selectedAccountObj?.name}`);
      form.resetFields();
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail || '';

      if (
        detail.includes('No bank assigned to invoice')
      ) {
        Modal.error({
          title: 'Bank Not Assigned',
          content:
            'This invoice does not have a bank assigned. Please assign a bank in the Purchase/Commercial Invoice system before creating a payment voucher.',
          okText: 'OK',
        });
        return;
      }

      if (
        detail.includes('Bank ledger mapping')
      ) {
        Modal.error({
          title: 'Bank Ledger Mapping Missing',
          content:
            'The selected bank is not mapped to any Ledger Account. Please configure Bank Ledger Mapping first.',
          okText: 'OK',
        });
        return;
      }

      if (
        detail.includes('Bank slip template')
      ) {
        Modal.error({
          title: 'Bank Slip Template Missing',
          content:
            'No Bank Slip Template is configured for this bank. Please configure a template before creating the voucher.',
          okText: 'OK',
        });
        return;
      }

      Modal.error({
        title: 'Voucher Creation Failed',
        content:
          detail ||
          'Failed to create supplier payment voucher.',
        okText: 'OK',
      });
    }
  });

  const handleSubmit = () => {
    form.validateFields().then((values) => {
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
      okButtonProps={{ icon: <ArrowRightOutlined />, loading: createMutation.isPending }}
      width={1100}
      styles={{ body: { maxHeight: '82vh', overflowY: 'auto', padding: 24 } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={ledgersLoading} tip="Loading accounts...">
        {coaError && <Alert type="error" message="Failed to load chart of accounts" showIcon style={{ marginBottom: 16 }} />}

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
              <Form.Item label="Account (From)">
                <Input
                  disabled
                  value={
                    paymentData?.bank_name &&
                    paymentData?.ledger_code &&
                    paymentData?.ledger_name
                      ? `${paymentData.bank_name} (${paymentData.ledger_code} - ${paymentData.ledger_name})`
                      : paymentData?.bank_name || 'Bank Mapping Missing'
                  }
                />
              </Form.Item>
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
                  formatter={(value) => (value ? `₹ ${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '')}
                />
              </Form.Item>
            </Col>

            {!isInternational && (
              <Col span={12}>
                <Form.Item
                  name="mode"
                  label="Payment Mode *"
                  rules={[{ required: true, message: 'Please select payment mode' }]}
                >
                  <Select
                    placeholder="Select payment mode"
                    loading={modesLoading}
                    disabled={isSelectedAccountCash}
                    options={availablePaymentModes.map((m) => ({
                      value: m.name,
                      label: m.name,
                    }))}
                  />
                </Form.Item>
              </Col>
            )}
          </Row>

          {/* ==================== CONDITIONAL FIELDS ==================== */}

          {/* Cheque */}
          {isChequeLike && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="chequeNo" label="Cheque No *" rules={[{ required: true }]}>
                  <Input placeholder="Enter cheque number" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="chequeDate" label="Cheque Date *" rules={[{ required: true }]}>
                  <DatePicker format="DD-MMM-YYYY" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* Demand Draft */}
          {isDDLike && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="ddNo" label="DD No *" rules={[{ required: true }]}>
                  <Input placeholder="Demand Draft number" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="ddDate" label="DD Date *" rules={[{ required: true }]}>
                  <DatePicker format="DD-MMM-YYYY" style={{ width: '100%' }} />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* UPI - Both ID and Transaction ID */}
          {isUPILike && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="upiId"
                  label="UPI ID *"
                  rules={[{ required: true, message: 'UPI ID is required' }]}
                >
                  <Input placeholder="example@upi" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="upiTransactionId"
                  label="UPI Transaction ID *"
                  rules={[{ required: true, message: 'UPI Transaction ID is required' }]}
                >
                  <Input placeholder="UPI transaction reference / ID" />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* Bank Transfer / NEFT / RTGS / IMPS */}
          {isBankTransferLike && !isChequeLike && !isDDLike && !isUPILike && (
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="referenceNo"
                  label="UTR / Reference No *"
                  rules={[{ required: true, message: 'UTR / Reference number is required' }]}
                >
                  <Input placeholder="Enter UTR or transaction reference" />
                </Form.Item>
              </Col>
            </Row>
          )}

          {/* Narration */}
          <Form.Item
            name="narration"
            label="Narration"
            rules={[{ required: true, max: 500 }]}
          >
            <TextArea
              rows={3}
              placeholder="Being amount paid towards ..."
              maxLength={500}
              showCount
            />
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
            <div
              style={{
                fontWeight: 600,
                marginBottom: 16,
              }}
            >
              Accounting Preview
            </div>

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

              <span>
                {paymentData.supplier_name}
              </span>

              <span>
                {Number(
                  paymentData.remaining_amount
                ).toLocaleString('en-IN', {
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
                  ? `${selectedAccountObj.bank_name} (${selectedAccountObj.code} - ${selectedAccountObj.name})`
                  : 'Bank Not Selected'}
              </span>

              <span>
                {Number(
                  paymentData.remaining_amount
                ).toLocaleString('en-IN', {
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
              Currency: {paymentData.currency}
            </div>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default AddPaymentModal;