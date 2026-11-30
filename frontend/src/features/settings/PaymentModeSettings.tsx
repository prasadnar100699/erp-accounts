import React, { useEffect, useState } from 'react';
import {
  Table, Button, Modal, Form, Input, Space, Tag, Typography, message, Spin, Popconfirm, Empty,
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined, CreditCardOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import api from '@/lib/api';

const { Title, Text } = Typography;

interface PaymentMode {
  id: number;
  name: string;
  description?: string;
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
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMode, setEditingMode] = useState<PaymentMode | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const modesRes = await api.get('/payment-modes');
      setModes(modesRes.data?.data || modesRes.data || []);
    } catch (err: any) {
      message.error(apiError(err, err.message || 'Failed to load payment modes'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingMode(null);
    form.resetFields();
    setModalVisible(true);
  };

  const openEditModal = (mode: PaymentMode) => {
    setEditingMode(mode);
    form.setFieldsValue({
      name: mode.name,
      description: mode.description || '',
    });
    setModalVisible(true);
  };

  const handleCloseModal = () => {
    setModalVisible(false);
    setEditingMode(null);
    form.resetFields();
  };

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);

      if (editingMode) {
        await api.patch(`/payment-modes/${editingMode.id}`, {
          name: values.name,
          description: values.description || '',
        });
        message.success('Payment mode updated successfully');
      } else {
        await api.post('/payment-modes', {
          name: values.name,
          description: values.description || undefined,
        });
        message.success('Payment mode added successfully');
      }

      handleCloseModal();
      loadData();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(
        apiError(err, editingMode ? 'Failed to update payment mode' : 'Failed to add payment mode')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.delete(`/payment-modes/${id}`);
      message.success('Payment mode deleted');
      loadData();
    } catch (err) {
      message.error(apiError(err, 'Failed to delete payment mode'));
    }
  };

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
    {
      title: 'Status',
      dataIndex: 'is_active',
      width: 90,
      render: (v: boolean) => <Tag color={v === false ? 'default' : 'success'}>{v === false ? 'Inactive' : 'Active'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      render: (_, r) => (
        <Space size="small">
          <Button
            icon={<EditOutlined />}
            size="small"
            onClick={() => openEditModal(r)}
            aria-label="Edit payment mode"
          />
          <Popconfirm
            title="Delete this payment mode?"
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(r.id)}
          >
            <Button icon={<DeleteOutlined />} size="small" danger aria-label="Delete payment mode" />
          </Popconfirm>
        </Space>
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
          <Text type="secondary">Manage available payment methods</Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={loadData}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>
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
        title={editingMode ? 'Edit Payment Mode' : 'Add New Payment Mode'}
        open={modalVisible}
        onCancel={handleCloseModal}
        footer={[
          <Button key="cancel" onClick={handleCloseModal}>Cancel</Button>,
          <Button key="submit" type="primary" loading={submitting} onClick={handleSave}>
            {editingMode ? 'Save Changes' : 'Create Payment Mode'}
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
        </Form>
      </Modal>
    </div>
  );
};

export default PaymentModeSettings;