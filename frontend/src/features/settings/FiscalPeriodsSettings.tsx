import React, { useState } from 'react';
import {
  Card,
  Button,
  Table,
  Tag,
  Modal,
  Form,
  InputNumber,
  Select,
  Row,
  Col,
  Typography,
  Space,
  Tooltip,
  Popconfirm,
  message,
  Spin,
  Empty,
  Statistic,
} from 'antd';
import { PlusOutlined, LockOutlined, UnlockOutlined, CalendarOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';
import { fiscalPeriodAPI } from '@/lib/fiscal_period_api';

const { Title, Text } = Typography;
const { Option } = Select;

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  label: new Date(2000, i).toLocaleString('default', { month: 'long' }),
}));

interface FormValues {
  year: number;
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
}

const FiscalPeriodsSettings: React.FC = () => {
  const { currentFiscalPeriod, allFiscalPeriods, companyKey, loading, refreshFiscalPeriod } = useFiscalPeriod();
  const [form] = Form.useForm<FormValues>();
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [reopeningId, setReopeningId] = useState<number | null>(null);

  const openModal = () => {
    form.setFieldsValue({
      year: new Date().getFullYear() + 1,
      startMonth: 1,
      startDay: 1,
      endMonth: 12,
      endDay: 31,
    });
    setShowModal(true);
  };

  const handleCreate = async () => {
    try {
      const v = await form.validateFields();
      setSubmitting(true);
      const startDate = new Date(v.year, v.startMonth - 1, v.startDay).toISOString().split('T')[0];
      const endDate = new Date(v.year, v.endMonth - 1, v.endDay).toISOString().split('T')[0];
      await fiscalPeriodAPI.createFiscalPeriod(companyKey, v.year, startDate, endDate, `FY ${v.year}`);
      message.success(`Fiscal Year ${v.year} created successfully!`);
      setShowModal(false);
      await refreshFiscalPeriod();
    } catch (err: any) {
      if (err?.errorFields) return;
      message.error(err instanceof Error ? err.message : 'Failed to create fiscal period');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = async (id: number) => {
    setClosingId(id);
    try {
      await fiscalPeriodAPI.closeFiscalPeriod(id);
      message.success('Fiscal period closed');
      await refreshFiscalPeriod();
    } catch (err: any) {
      message.error(err instanceof Error ? err.message : 'Failed to close fiscal period');
    } finally {
      setClosingId(null);
    }
  };

  const handleReopen = async (id: number) => {
    setReopeningId(id);
    try {
      await fiscalPeriodAPI.reopenFiscalPeriod(id);
      message.success('Fiscal period reopened');
      await refreshFiscalPeriod();
    } catch (err: any) {
      message.error(err instanceof Error ? err.message : 'Failed to reopen fiscal period');
    } finally {
      setReopeningId(null);
    }
  };

  const columns: ColumnsType<any> = [
    {
      title: 'Fiscal Year',
      key: 'year',
      render: (_, p) => (
        <Space>
          <span className="font-semibold">FY {p.year}</span>
          {currentFiscalPeriod?.id === p.id && <Tag color="blue">Current</Tag>}
        </Space>
      ),
    },
    {
      title: 'Period',
      key: 'period',
      render: (_, p) => (
        <Text type="secondary">
          {new Date(p.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })}
          {' – '}
          {new Date(p.end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })}
        </Text>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 120,
      render: (s: string) => <Tag color={s === 'CLOSED' ? 'error' : 'success'}>{s === 'CLOSED' ? 'Closed' : 'Open'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 100,
      align: 'center',
      render: (_, p) =>
        p.status === 'OPEN' ? (
          <Popconfirm
            title="Close this fiscal period?"
            description="No new transactions can be added."
            okText="Close"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleClose(p.id)}
          >
            <Tooltip title="Close fiscal period">
              <Button size="small" icon={<LockOutlined />} loading={closingId === p.id} />
            </Tooltip>
          </Popconfirm>
        ) : (
          <Popconfirm title="Reopen this fiscal period?" okText="Reopen" onConfirm={() => handleReopen(p.id)}>
            <Tooltip title="Reopen fiscal period">
              <Button size="small" icon={<UnlockOutlined />} loading={reopeningId === p.id} />
            </Tooltip>
          </Popconfirm>
        ),
    },
  ];

  return (
    <div className="p-6">
      <Row justify="space-between" align="middle" className="mb-6">
        <div>
          <Title level={4} style={{ margin: 0 }}>
            <CalendarOutlined className="mr-2" />
            Fiscal Year Settings
          </Title>
          <Text type="secondary">Manage your fiscal periods and accounting years</Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openModal}>
          New Fiscal Year
        </Button>
      </Row>

      <Spin spinning={loading}>
        {currentFiscalPeriod && (
          <Card className="mb-6" styles={{ body: { background: '#f0f5ff' } }}>
            <Row gutter={16} align="middle">
              <Col span={8}>
                <Statistic title="Current Fiscal Year" value={`FY ${currentFiscalPeriod.year}`} />
              </Col>
              <Col span={8}>
                <div className="text-xs text-slate-500 mb-1">Status</div>
                <Tag color={currentFiscalPeriod.status === 'CLOSED' ? 'error' : 'success'} style={{ fontSize: 13 }}>
                  {currentFiscalPeriod.status === 'CLOSED' ? 'Closed' : 'Active'}
                </Tag>
              </Col>
              <Col span={8}>
                <Statistic
                  title="Duration"
                  value={Math.round(
                    (new Date(currentFiscalPeriod.end_date).getTime() -
                      new Date(currentFiscalPeriod.start_date).getTime()) /
                      86400000,
                  )}
                  suffix="days"
                />
              </Col>
            </Row>
          </Card>
        )}

        <Card title="All Fiscal Years">
          <Table
            columns={columns}
            dataSource={allFiscalPeriods}
            rowKey="id"
            pagination={false}
            locale={{ emptyText: <Empty description="No fiscal periods created yet" /> }}
          />
        </Card>
      </Spin>

      <Modal
        title="Create New Fiscal Year"
        open={showModal}
        onCancel={() => setShowModal(false)}
        onOk={handleCreate}
        confirmLoading={submitting}
        okText="Create Fiscal Year"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="pt-2">
          <Form.Item label="Fiscal Year" name="year" rules={[{ required: true, message: 'Required' }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="Start Month" name="startMonth" rules={[{ required: true }]}>
                <Select>
                  {MONTHS.map((m) => (
                    <Option key={m.value} value={m.value}>
                      {m.label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="Start Day" name="startDay" rules={[{ required: true }]}>
                <InputNumber min={1} max={31} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="End Month" name="endMonth" rules={[{ required: true }]}>
                <Select>
                  {MONTHS.map((m) => (
                    <Option key={m.value} value={m.value}>
                      {m.label}
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item label="End Day" name="endDay" rules={[{ required: true }]}>
                <InputNumber min={1} max={31} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
};

export default FiscalPeriodsSettings;
