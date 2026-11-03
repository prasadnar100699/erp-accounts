import React, { useEffect, useState } from 'react';
import {
  Table, Button, Modal, Form, Input, Select, Space, Tag, Typography, message, Spin, Popconfirm, Empty, Tooltip,
} from 'antd';
import { PlusOutlined, DeleteOutlined, ReloadOutlined, CreditCardOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import api from '@/lib/api';

const { Title, Text } = Typography;
const { Option } = Select;

interface ChartOfAccount {
  id: number;
  code: string;
  name: string;
  account_type: string;
}

interface PaymentMode {
  id: number;
  name: string;
  description?: string;
  ledger_account_id?: number;
  ledger_account?: ChartOfAccount;
  is_active?: boolean;
}

const apiError = (err: any, fallback: string) => {
  const detail = err?.response?.data?.detail ?? err?.response?.data?.message;
  if (Array.isArray(detail)) return detail.map((e: any) => e.msg || e.message || e).join(', ');
  return typeof detail === 'string' ? detail : fallback;
};

const PaymentModeSettings: React.FC = () => {
  const [form] = Form.useForm();
  const [modes, setModes] = useState<PaymentMode[]>([]);
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [modesRes, accountsRes] = await Promise.all([
        api.get('/payment-modes').catch((err) => {
          throw new Error(`Failed to load payment modes: ${apiError(err, err.message)}`);
        }),
        api.get('/chart-of-accounts?is_active=true').catch((err) => {
          // try the other common path if this fails
          return api.get('/accounting/chart-of-accounts?is_active=true');
        }),
      ]);

      setModes(modesRes.data?.data || modesRes.data || []);
      setAccounts(accountsRes.data?.data || accountsRes.data || []);
    } catch (err: any) {
      message.error(err.message || 'Failed to load payment modes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAdd = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await api.post('/accounting/payment-modes', {
        name: values.name,
        description: values.description || null,
        ledger_account_id: values.ledger_account_id || null,
      });
      message.success('Payment mode added successfully');
      setModalVisible(false);
      form.resetFields();
      loadData();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(apiError(err, 'Failed to add payment mode'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/accounting/payment-modes/${id}`);
      message.success('Payment mode deleted');
      loadData();
    } catch (err) {
      message.error(apiError(err, 'Failed to delete payment mode'));
    }
  };

  const updateLedger = async (mode: PaymentMode, accountId?: number) => {
    try {
      await api.put(`/accounting/payment-modes/${mode.id}/ledger`, { ledger_account_id: accountId || null });
      message.success(`Ledger updated for ${mode.name}`);
      loadData();
    } catch (err) {
      message.error(apiError(err, 'Failed to update ledger mapping'));
    }
  };

  const accountOptions = accounts.map((acc) => (
    <Option key={acc.id} value={acc.id}>
      {acc.code} - {acc.name} ({acc.account_type})
    </Option>
  ));

  const columns: ColumnsType<PaymentMode> = [
    {
      title: 'Payment Mode',
      key: 'name',
      render: (_, r) => (
        <div>
          <div className="font-semibold text-slate-800">{r.name}</div>
          {r.description && (
            <Text type="secondary" className="text-xs">
              {r.description}
            </Text>
          )}
        </div>
      ),
    },
    // {
    //   title: 'Ledger Account',
    //   key: 'ledger',
    //   width: 300,
    //   render: (_, r) => (
    //     <Tooltip title="Select a ledger account for this payment mode">
    //       <Select
    //         placeholder="Select ledger account"
    //         value={r.ledger_account_id || undefined}
    //         style={{ width: '100%', minWidth: 220 }}
    //         onChange={(val) => updateLedger(r, val)}
    //         allowClear
    //         showSearch
    //         optionFilterProp="children"
    //       >
    //         {accountOptions}
    //       </Select>
    //     </Tooltip>
    //   ),
    // },
    {
      title: 'Status',
      dataIndex: 'is_active',
      width: 90,
      render: (v: boolean) => <Tag color={v === false ? 'default' : 'success'}>{v === false ? 'Inactive' : 'Active'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 80,
      render: (_, r) => (
        <Popconfirm
          title="Delete this payment mode?"
          okText="Delete"
          okButtonProps={{ danger: true }}
          onConfirm={() => handleDelete(r.id)}
        >
          <Button icon={<DeleteOutlined />} size="small" danger aria-label="Delete payment mode" />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
        <div>
          <Title level={4} style={{ margin: 0 }}>
            <CreditCardOutlined className="mr-2" />
            Payment Modes
          </Title>
          <Text type="secondary">Manage payment methods and their ledger mapping</Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setModalVisible(true);
            }}
          >
            New Payment Mode
          </Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        <Table
          columns={columns}
          dataSource={modes}
          rowKey="id"
          pagination={{ pageSize: 12, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <Empty description="No payment modes configured" /> }}
        />
      </Spin>

      <Modal
        title="Add New Payment Mode"
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setModalVisible(false)}>Cancel</Button>,
          <Button key="submit" type="primary" loading={submitting} onClick={handleAdd}>
            Create Payment Mode
          </Button>,
        ]}
        width="min(92vw, 500px)"
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item
            label="Payment Mode Name"
            name="name"
            rules={[{ required: true, message: 'Please enter payment mode name' }]}
          >
            <Input placeholder="e.g. Cash, Bank Transfer, Credit Card" />
          </Form.Item>
          <Form.Item label="Description" name="description">
            <Input.TextArea rows={3} placeholder="Optional description" />
          </Form.Item>
          <Form.Item label="Ledger Account" name="ledger_account_id">
            <Select placeholder="Select a ledger account (optional)" showSearch optionFilterProp="children" allowClear>
              {accountOptions}
            </Select>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default PaymentModeSettings;