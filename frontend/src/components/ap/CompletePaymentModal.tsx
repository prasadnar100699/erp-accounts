import React, { useEffect, useState } from 'react';
import { Modal, Form, Input, DatePicker, Upload, Button, Checkbox, message, Typography, Tag } from 'antd';
import { UploadOutlined, CheckCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api, { uploadSwiftFile } from '@/lib/api';
import { parseApiError } from '@/lib/apiError';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const { TextArea } = Input;

interface Payment {
  id: number;
  ref?: string;
  invoice_number?: string;
  supplier_name: string;
  amount_need_to_pay?: number;
  requested_payment_amount?: number;
  currency: string;
  slip_path?: string;
}

interface CompletePaymentModalProps {
  payment: Payment | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export const CompletePaymentModal: React.FC<CompletePaymentModalProps> = ({
  payment, isOpen, onClose, onSuccess,
}) => {
  const [form] = Form.useForm();
  const [swiftFile, setSwiftFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      form.resetFields();
      form.setFieldsValue({ payment_date: dayjs(todayYmd()) });
      setSwiftFile(null);
      setConfirmed(false);
    }
  }, [isOpen, payment, form]);

  const handleSubmit = async () => {
    if (!payment || loading) return;
    try {
      const values = await form.validateFields();
      if (!confirmed) {
        message.warning('Please confirm that the payment was executed.');
        return;
      }

      setLoading(true);
      if (swiftFile) await uploadSwiftFile(payment.id, swiftFile);

      await api.post(`/ap/payments/${payment.id}/complete`, {
        reference_no: values.reference_no.trim(),
        payment_date: values.payment_date.format('YYYY-MM-DD'),
        remarks: values.remarks?.trim() || null,
      });

      message.success('Payment completed successfully');
      onSuccess();
      onClose();
    } catch (err: any) {
      if (!err?.errorFields) message.error(parseApiError(err, 'Failed to process payment'));
    } finally {
      setLoading(false);
    }
  };

  if (!payment) return null;
  const invoice = payment.invoice_number || payment.ref || '—';
  const amount = payment.amount_need_to_pay ?? payment.requested_payment_amount ?? 0;
  const amountStr = formatCurrency(amount, { currencyCode: payment.currency });

  return (
    <Modal
      title={
        <div>
          <div>Complete Payment</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {invoice} · {amountStr}
          </Text>
          <Tag style={{ marginLeft: 8, fontSize: 11, fontWeight: 400 }}>Supplier Payment</Tag>
        </div>
      }
      open={isOpen}
      onCancel={() => { if (!loading) onClose(); }}
      onOk={handleSubmit}
      okText="Confirm & Save"
      okButtonProps={{ icon: <CheckCircleOutlined />, disabled: !confirmed }}
      confirmLoading={loading}
      width={620}
      centered
      destroyOnClose
      maskClosable={false}
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark="optional"
        initialValues={{ payment_date: dayjs(todayYmd()) }}
      >
        <Form.Item
          label="Bank Reference No (UTR / SWIFT / LC)"
          name="reference_no"
          rules={[{ required: true, whitespace: true, message: 'Please enter bank reference number' }]}
        >
          <Input placeholder="e.g. UTR20240215ABC123456" />
        </Form.Item>

        <Form.Item
          label="Payment Date"
          name="payment_date"
          rules={[{ required: true, message: 'Please select payment date' }]}
        >
          <DatePicker format="DD-MM-YYYY" disabledDate={(date) => date.isAfter(dayjs(), 'day')} style={{ width: '100%' }} />
        </Form.Item>

        <Form.Item label="SWIFT Copy (Optional)">
          <Upload
            maxCount={1}
            accept=".pdf,.jpg,.jpeg,.png"
            beforeUpload={(file) => {
              if (!ALLOWED_TYPES.includes(file.type)) {
                message.error('Only PDF, JPG and PNG files are allowed');
                return Upload.LIST_IGNORE;
              }
              if (file.size > MAX_BYTES) {
                message.error('File size must be 10 MB or less');
                return Upload.LIST_IGNORE;
              }
              setSwiftFile(file);
              return false;
            }}
            onRemove={() => { setSwiftFile(null); return true; }}
            fileList={swiftFile ? [{ uid: 'swift-copy', name: swiftFile.name, status: 'done' }] : []}
          >
            <Button icon={<UploadOutlined />}>Select SWIFT Copy</Button>
          </Upload>
        </Form.Item>

        <Form.Item label="Narration" name="remarks">
          <TextArea rows={2} placeholder="Optional..." maxLength={500} />
        </Form.Item>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
          <Checkbox checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)}>
            I confirm payment of <strong>{amountStr} {payment.currency}</strong> was executed.
          </Checkbox>
        </div>
      </Form>
    </Modal>
  );
};

export default CompletePaymentModal;
