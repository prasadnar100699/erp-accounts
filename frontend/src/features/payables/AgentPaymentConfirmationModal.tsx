// frontend/src/features/expenses/AgentPaymentConfirmationModal.tsx

import React from 'react';
import {
  Modal,
  Form,
  Input,
  DatePicker,
  Upload,
  Button,
  Checkbox,
  message,
} from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import api from '@/lib/api';

const { TextArea } = Input;

interface Props {
  open: boolean;
  paymentId: number | null;
  invoiceNo?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const AgentPaymentConfirmationModal: React.FC<Props> = ({
  open,
  paymentId,
  invoiceNo,
  onClose,
  onSuccess,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      const formData = new FormData();

      formData.append('utr_no', values.utr_no);
      formData.append('transaction_no', values.transaction_no);
      formData.append(
        'transaction_date',
        values.transaction_date.toISOString()
      );

      formData.append(
        'remarks',
        values.remarks || ''
      );

      if (
        values.payment_proof &&
        values.payment_proof.fileList?.length > 0
      ) {
        formData.append(
          'payment_proof',
          values.payment_proof.fileList[0].originFileObj
        );
      }

      setLoading(true);

      await api.post(
        `/agent-payments/${paymentId}/confirm-payment`,
        formData,
        {
          headers: {
            'Content-Type': 'multipart/form-data',
          },
        }
      );

      message.success(
        'Payment confirmed successfully'
      );

      form.resetFields();
      onSuccess?.();
      onClose();
    } catch (err: any) {
      if (!err?.errorFields) {
        message.error(
          err?.response?.data?.detail ||
          'Failed to confirm payment'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={`Confirm Payment - ${invoiceNo || ''}`}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Confirm Payment"
      confirmLoading={loading}
      width={700}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          transaction_date: dayjs(todayYmd()),
        }}
      >
        <Form.Item
          label="UTR Number"
          name="utr_no"
          rules={[
            {
              required: true,
              message: 'Please enter UTR Number',
            },
          ]}
        >
          <Input />
        </Form.Item>

        <Form.Item
          label="Transaction Number"
          name="transaction_no"
          rules={[
            {
              required: true,
              message: 'Please enter Transaction Number',
            },
          ]}
        >
          <Input />
        </Form.Item>

        <Form.Item
          label="Transaction Date"
          name="transaction_date"
          rules={[
            {
              required: true,
              message: 'Please select transaction date',
            },
          ]}
        >
          <DatePicker
            showTime
            style={{ width: '100%' }}
          />
        </Form.Item>

        <Form.Item
          label="Upload Transaction Proof"
          name="payment_proof"
          rules={[
            {
              required: true,
              message:
                'Please upload payment proof',
            },
          ]}
        >
          <Upload
            beforeUpload={() => false}
            maxCount={1}
            accept=".pdf,.jpg,.jpeg,.png"
          >
            <Button icon={<UploadOutlined />}>
              Upload Proof
            </Button>
          </Upload>
        </Form.Item>

        <Form.Item
          label="Remarks"
          name="remarks"
        >
          <TextArea rows={3} />
        </Form.Item>

        <Form.Item
          name="confirmed"
          valuePropName="checked"
          rules={[
            {
              validator: (_, value) =>
                value
                  ? Promise.resolve()
                  : Promise.reject(
                      new Error(
                        'Please confirm payment completion'
                      )
                    ),
            },
          ]}
        >
          <Checkbox>
            I confirm that this payment has been
            successfully transferred to the
            beneficiary account.
          </Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default AgentPaymentConfirmationModal;