import React, { useEffect, useState } from 'react';
import { Table, Button, Modal, Form, Input, Space, Tag, Typography, message, Spin, Popconfirm, Empty } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, GlobalOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import api from '@/lib/api';

const { Title, Text } = Typography;

interface CurrencyMaster {
  currency_key: number;
  currency_name: string;
  currency_code: string;
  symbol: string;
  active_status?: number;
}

const CurrenciesSettings: React.FC = () => {
  const [form] = Form.useForm();
  const [currencies, setCurrencies] = useState<CurrencyMaster[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<CurrencyMaster | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadCurrencies = async () => {
    setLoading(true);
    try {
      const res = await api.get('/accounting/currencies');
      setCurrencies(res.data?.data || res.data || []);
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to load currencies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCurrencies();
  }, []);

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    setModalVisible(true);
  };

  const openEdit = (currency: CurrencyMaster) => {
    setEditing(currency);
    form.setFieldsValue(currency);
    setModalVisible(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (editing) {
        await api.put(`/accounting/currencies/${editing.currency_key}`, values);
        message.success('Currency updated');
      } else {
        await api.post('/accounting/currencies', values);
        message.success('Currency added');
      }
      setModalVisible(false);
      form.resetFields();
      loadCurrencies();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err.response?.data?.message || 'Failed to save currency');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (currency: CurrencyMaster) => {
    try {
      await api.delete(`/accounting/currencies/${currency.currency_key}`);
      message.success('Currency deleted');
      loadCurrencies();
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Failed to delete currency');
    }
  };

  const columns: ColumnsType<CurrencyMaster> = [
    {
      title: 'Currency',
      key: 'currency',
      render: (_, r) => (
        <Space>
          <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center flex-shrink-0">
            <GlobalOutlined className="text-blue-600" />
          </div>
          <div>
            <div className="font-semibold text-slate-800">{r.currency_name}</div>
            <Text type="secondary" className="text-xs">
              {r.currency_code}
              {r.symbol ? ` · ${r.symbol}` : ''}
            </Text>
          </div>
        </Space>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'active_status',
      width: 100,
      render: (v: number) => <Tag color={v ? 'success' : 'default'}>{v ? 'Active' : 'Inactive'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 100,
      render: (_, r) => (
        <Space size="small">
          <Button icon={<EditOutlined />} size="small" onClick={() => openEdit(r)} aria-label="Edit currency" />
          <Popconfirm
            title="Delete this currency?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(r)}
          >
            <Button icon={<DeleteOutlined />} size="small" danger aria-label="Delete currency" />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
        <Title level={4} style={{ margin: 0 }}>
          Currency Management
        </Title>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadCurrencies}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            Add Currency
          </Button>
        </Space>
      </div>

      <Spin spinning={loading}>
        <Table
          columns={columns}
          dataSource={currencies}
          rowKey="currency_key"
          pagination={{ pageSize: 12, responsive: true, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <Empty description="No currencies available" /> }}
        />
      </Spin>

      <Modal
        title={editing ? 'Edit Currency' : 'Add Currency'}
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setModalVisible(false)}>
            Cancel
          </Button>,
          <Button key="submit" type="primary" loading={submitting} onClick={handleSubmit}>
            {editing ? 'Update' : 'Create'}
          </Button>,
        ]}
        width="min(92vw, 440px)"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="pt-2">
          <Form.Item label="Currency Name" name="currency_name" rules={[{ required: true, message: 'Required' }]}>
            <Input placeholder="e.g. US Dollar" autoFocus />
          </Form.Item>
          <Form.Item
            label="Currency Code"
            name="currency_code"
            rules={[{ required: true, message: 'Required' }]}
            normalize={(v) => (v ? v.toUpperCase() : v)}
          >
            <Input placeholder="e.g. USD" maxLength={10} className="font-mono" />
          </Form.Item>
          <Form.Item label="Symbol" name="symbol">
            <Input placeholder="₹, $, €, £" maxLength={10} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default CurrenciesSettings;