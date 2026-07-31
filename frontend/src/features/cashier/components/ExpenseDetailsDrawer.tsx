// src/features/cashier/components/ExpenseDetailsDrawer.tsx
import React, { useEffect } from 'react';
import {
  Drawer,
  Descriptions,
  Typography,
  Tag,
  Button,
  Space,
  Form,
  DatePicker,
  Input,
  Divider,
} from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { ExpenseStatus, SIExpense } from '../types/cashier.types';

const { Title, Text } = Typography;
const { TextArea } = Input;

const STATUS_COLOR: Record<ExpenseStatus, string> = {
  Pending: 'orange',
  Paid: 'green',
  Cancelled: 'red',
};

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface ExpenseDetailsDrawerProps {
  open: boolean;
  expense: SIExpense | null;
  onClose: () => void;
  onMarkPaid: (paymentDate: dayjs.Dayjs, remarks: string) => void;
}

const ExpenseDetailsDrawer: React.FC<ExpenseDetailsDrawerProps> = ({
  open,
  expense,
  onClose,
  onMarkPaid,
}) => {
  const [form] = Form.useForm<{ paymentDate: dayjs.Dayjs; remarks: string }>();

  useEffect(() => {
    if (expense) {
      form.setFieldsValue({
        paymentDate: expense.paymentDate ? dayjs(expense.paymentDate) : dayjs(),
        remarks: expense.remarks || '',
      });
    }
  }, [expense, form]);

  if (!expense) return null;

  const isPending = expense.status === 'Pending';

  const handleMarkPaid = () => {
    form.validateFields().then((values) => {
      onMarkPaid(values.paymentDate, values.remarks);
    });
  };

  return (
    <Drawer
      title={
        <Space direction="vertical" size={2}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            SI Expense
          </Text>
          <Title level={5} style={{ margin: 0 }}>
            {expense.expenseNo}
          </Title>
        </Space>
      }
      width={650}
      open={open}
      onClose={onClose}
      extra={<Tag color={STATUS_COLOR[expense.status]}>{expense.status}</Tag>}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Cancel</Button>
          {isPending && (
            <Button type="primary" icon={<CheckCircleOutlined />} onClick={handleMarkPaid}>
              Mark as Paid
            </Button>
          )}
        </Space>
      }
    >
      <Title level={5}>General Information</Title>
      <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
        <Descriptions.Item label="Expense Number" span={1}>
          {expense.expenseNo}
        </Descriptions.Item>
        <Descriptions.Item label="Sales Invoice" span={1}>
          {expense.salesInvoice}
        </Descriptions.Item>
        <Descriptions.Item label="Client" span={1}>
          {expense.client}
        </Descriptions.Item>
        <Descriptions.Item label="Contact Person" span={1}>
          {expense.contactPerson}
        </Descriptions.Item>
        <Descriptions.Item label="Expense Amount" span={1}>
          <Text strong>AED {currency(expense.expenseAmount)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Expense Type" span={1}>
          {expense.expenseType}
        </Descriptions.Item>
        <Descriptions.Item label="Created Date" span={2}>
          {dayjs(expense.createdDate).format('DD-MMM-YYYY')}
        </Descriptions.Item>
      </Descriptions>

      <Divider style={{ margin: '16px 0' }} />

      <Title level={5}>Payment Information</Title>
      {isPending ? (
        <Form form={form} layout="vertical" style={{ maxWidth: 420 }}>
          <Form.Item
            label="Payment Date"
            name="paymentDate"
            rules={[{ required: true, message: 'Payment date is required' }]}
          >
            <DatePicker style={{ width: '100%' }} format="DD-MMM-YYYY" />
          </Form.Item>
          <Form.Item label="Remarks" name="remarks">
            <TextArea rows={3} placeholder="Optional remarks about this payment" />
          </Form.Item>
        </Form>
      ) : (
        <Descriptions column={2} size="small" bordered>
          <Descriptions.Item label="Payment Date" span={1}>
            {expense.paymentDate ? dayjs(expense.paymentDate).format('DD-MMM-YYYY') : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Cashier" span={1}>
            {expense.cashierName || '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Remarks" span={2}>
            {expense.remarks || '—'}
          </Descriptions.Item>
        </Descriptions>
      )}
    </Drawer>
  );
};

export default ExpenseDetailsDrawer;
