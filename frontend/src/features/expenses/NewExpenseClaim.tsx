// src/features/expenses/NewExpenseClaim.tsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Typography,
} from 'antd';
import { AppRoute } from '@/types/types';

const { Title, Text } = Typography;
const { TextArea } = Input;

const CATEGORIES = ['Travel', 'Meals', 'Software', 'Supplies', 'Logistics', 'Other'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'INR'];

const NewExpenseClaim: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      // TODO: Replace with real API call
      console.log('Submitting expense claim:', values);

      // Simulate API success
      await new Promise(resolve => setTimeout(resolve, 800));

      message.success('Expense claim submitted for approval!');
      form.resetFields();
      onClose();
      navigate(AppRoute.EXPENSE_CLAIMS);
    } catch (err: any) {
      if (err.errorFields) {
        message.error('Please fill all required fields');
      } else {
        message.error('Failed to submit expense claim');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    Modal.confirm({
      title: 'Discard changes?',
      content: 'Unsaved expense claim data will be lost.',
      okText: 'Yes, discard',
      okType: 'danger',
      cancelText: 'No, keep editing',
      onOk: () => {
        form.resetFields();
        onClose();
      },
    });
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-3">
          <Receipt className="w-5 h-5 text-blue-600" />
          <span>New Expense Claim</span>
        </div>
      }
      open={visible}
      onCancel={handleCancel}
      width={1000}
      footer={[
        <Button key="cancel" onClick={handleCancel}>
          Cancel
        </Button>,
        <Button
          key="submit"
          type="primary"
          loading={loading}
          onClick={handleSubmit}
        >
          Submit for Approval
        </Button>,
      ]}
      maskClosable={false}
      destroyOnClose
      centered
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          date: new Date(),
          category: 'Travel',
          currency: 'INR',
          paymentMethod: 'Reimburse',
        }}
      >
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              label="Employee"
              name="employee"
              rules={[{ required: true, message: 'Please enter employee name or ID' }]}
            >
              <Input placeholder="Employee name or ID" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label="Date"
              name="date"
              rules={[{ required: true, message: 'Please select date' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item
              label="Category"
              name="category"
              rules={[{ required: true, message: 'Please select category' }]}
            >
              <Select placeholder="Select category">
                {CATEGORIES.map(cat => (
                  <Select.Option key={cat} value={cat}>{cat}</Select.Option>
                ))}
              </Select>
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item
              label="Amount"
              required
            >
              <Input.Group compact>
                <Form.Item
                  name="amount"
                  noStyle
                  rules={[{ required: true, message: 'Please enter amount' }]}
                >
                  <InputNumber
                    style={{ width: '70%' }}
                    placeholder="0.00"
                    min={0}
                    step={0.01}
                    precision={2}
                  />
                </Form.Item>
                <Form.Item name="currency" noStyle>
                  <Select style={{ width: '30%' }}>
                    {CURRENCIES.map(cur => (
                      <Select.Option key={cur} value={cur}>{cur}</Select.Option>
                    ))}
                  </Select>
                </Form.Item>
              </Input.Group>
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item label="Approver" name="approver">
              <Input placeholder="Approver name or role" />
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item label="Cost Center" name="costCenter">
              <Input placeholder="e.g., CC-100" />
            </Form.Item>
          </Col>

          <Col span={12}>
            <Form.Item label="Project" name="project">
              <Input placeholder="Optional project code" />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item label="Description" name="description">
          <TextArea rows={4} placeholder="Add details, receipts notes, or justification..." />
        </Form.Item>

        <Form.Item label="Payment Method" name="paymentMethod">
          <Select>
            <Select.Option value="Reimburse">Reimburse Employee</Select.Option>
            <Select.Option value="CompanyCard">Company Credit Card</Select.Option>
            <Select.Option value="DirectPay">Direct Payment to Vendor</Select.Option>
          </Select>
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default NewExpenseClaim;