// frontend/src/features/expenses/AgentPaymentConfirmationModal.tsx

import React, { useEffect, useState } from 'react';
import { Modal, Form, Input, DatePicker, Upload, Button, Checkbox, Tag, Typography, message } from 'antd';
import { CheckCircleOutlined, UploadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency } from '@/lib/currencyFormatting';
import api from '@/lib/api';

const { Text } = Typography;
const { TextArea } = Input;

interface Props {
  open: boolean;
  paymentId: number | null;
  invoiceNo?: string;
  /** Optional invoice row; shows payee and amount in the header area. */
  record?: any;
  onClose: () => void;
  onSuccess?: () => void;
}

const AgentPaymentConfirmationModal: React.FC<Props> = ({
  open, paymentId, invoiceNo, record, onClose, onSuccess,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [swiftCopy, setSwiftCopy] = useState<File | null>(null);

  // Clear the previous invoice's values when the modal closes.
  useEffect(() => {
    if (!open) { form.resetFields(); setSwiftCopy(null); }
  }, [open, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      const formData = new FormData();
      formData.append('utr_no', values.utr_no);
      formData.append('transaction_no', values.transaction_no);
      formData.append('transaction_date', values.transaction_date.toISOString());
      if (values.payment_rate != null && values.payment_rate !== '') formData.append('payment_rate', String(values.payment_rate));
      formData.append('remarks', values.remarks || '');

      const proof = values.payment_proof?.fileList?.[0]?.originFileObj;
      if (proof) formData.append('payment_proof', proof);

      setLoading(true);
      if (swiftCopy && paymentId) {
        const swiftForm = new FormData();
        swiftForm.append('file', swiftCopy);
        await api.post(`/agent-payments/${paymentId}/upload-swift`, swiftForm, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setSwiftCopy(null);
      }
      await api.post(`/agent-payments/${paymentId}/confirm-payment`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      message.success('Payment confirmed successfully');
      onSuccess?.();
      onClose();
    } catch (err: any) {
      if (!err?.errorFields) {
        message.error(err?.response?.data?.detail || 'Failed to confirm payment');
      }
    } finally {
      setLoading(false);
    }
  };

  const payee = record?.agent_name || record?.supplier_name;

  return (
    <Modal
      title={
        <div>
          <div>Confirm agent payment</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {[invoiceNo, payee].filter(Boolean).join(' · ')}
          </Text>{' '}
          <Tag style={{ fontSize: 11, fontWeight: 400 }}>International</Tag>
        </div>
      }
      open={open}
      onCancel={() => { if (!loading) onClose(); }}
      onOk={handleSubmit}
      okText="Confirm payment"
      okButtonProps={{ icon: <CheckCircleOutlined /> }}
      confirmLoading={loading}
      width={640}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      {record && (
        <div className="flex flex-wrap justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 mb-4">
          <div>
            <div className="text-xs text-slate-500">Amount to pay</div>
            <div className="text-2xl font-semibold text-slate-900">
              {formatCurrency(record.amount_need_to_pay, { currencyCode: record.currency_code })}
            </div>
          </div>
          {record.bank_name && (
            <div className="text-right">
              <div className="text-xs text-slate-500">Bank</div>
              <div className="text-sm font-medium text-slate-900">{record.bank_name}</div>
            </div>
          )}
        </div>
      )}

      <Form
        form={form}
        layout="vertical"
        requiredMark="optional"
        initialValues={{ transaction_date: dayjs(todayYmd()) }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3">
          <Form.Item label="UTR number" name="utr_no"
            rules={[{ required: true, whitespace: true, message: 'Please enter UTR number' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Transaction number" name="transaction_no"
            rules={[{ required: true, whitespace: true, message: 'Please enter transaction number' }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Transaction date" name="transaction_date"
            rules={[{ required: true, message: 'Please select transaction date' }]}>
            <DatePicker showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item label="Actual payment exchange rate" name="payment_rate">
            <Input type="number" min={0.000001} step={0.000001} placeholder="Leave blank to use transaction-date FX rate" />
          </Form.Item>
          <Form.Item label="Transaction proof" name="payment_proof"
            rules={[{
              validator: (_, v) =>
                v?.fileList?.length ? Promise.resolve() : Promise.reject(new Error('Please upload payment proof')),
            }]}>
            <Upload beforeUpload={() => false} maxCount={1} accept=".pdf,.jpg,.jpeg,.png">
              <Button icon={<UploadOutlined />}>Upload proof (PDF / image)</Button>
            </Upload>
          </Form.Item>
        </div>

        <Form.Item label="SWIFT Copy (Optional)">
          <Upload
            beforeUpload={(file) => {
              setSwiftCopy(file);
              return false;
            }}
            onRemove={() => setSwiftCopy(null)}
            maxCount={1}
            accept=".pdf,.jpg,.jpeg,.png"
          >
            <Button icon={<UploadOutlined />}>Upload SWIFT Copy</Button>
          </Upload>
        </Form.Item>

        <Form.Item label="Remarks" name="remarks">
          <TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} />
        </Form.Item>

        <Form.Item
          name="confirmed"
          valuePropName="checked"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 mb-0"
          rules={[{
            validator: (_, v) =>
              v ? Promise.resolve() : Promise.reject(new Error('Please confirm payment completion')),
          }]}
        >
          <Checkbox>
            I confirm that this payment has been successfully transferred to the beneficiary account.
          </Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default AgentPaymentConfirmationModal;