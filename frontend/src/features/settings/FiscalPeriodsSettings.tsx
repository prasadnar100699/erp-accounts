import React, { useState } from 'react';
import {
  Card, Button, Table, Tag, Modal, Form, InputNumber, Select, Row, Col, Typography,
  Space, Tooltip, Popconfirm, message, Spin, Empty, Statistic,
} from 'antd';
import { PlusOutlined, LockOutlined, UnlockOutlined, CalendarOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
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

// Build a YYYY-MM-DD string without going through toISOString(), which shifts the
// date back a day in timezones ahead of UTC (e.g. IST).
const buildDate = (y: number, m: number, d: number): dayjs.Dayjs | null => {
  const dt = dayjs(new Date(y, m - 1, d));
  return dt.isValid() && dt.date() === d && dt.month() === m - 1 ? dt : null;
};

const FiscalPeriodsSettings: React.FC = () => {
  const { currentFiscalPeriod, allFiscalPeriods, companyKey, loading, refreshFiscalPeriod } = useFiscalPeriod();
  console.log('companyKey →', companyKey);
  console.log('allFiscalPeriods →', allFiscalPeriods);
  console.log('currentFiscalPeriod →', currentFiscalPeriod);
  console.log('loading →', loading);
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
      const start = buildDate(v.year, v.startMonth, v.startDay);
      // Fiscal years like Apr–Mar end in the following calendar year.
      const endsNextYear = v.endMonth * 100 + v.endDay < v.startMonth * 100 + v.startDay;
      const end = buildDate(endsNextYear ? v.year + 1 : v.year, v.endMonth, v.endDay);
      if (!start || !end) {
        message.error('Enter a valid start and end date (check the day for the chosen month).');
        return;
      }
      setSubmitting(true);
      await fiscalPeriodAPI.createFiscalPeriod(
        companyKey, v.year, start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'), `FY ${v.year}`,
      );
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
          <span className="font-semibold whitespace-nowrap">FY {p.year}</span>
          {currentFiscalPeriod?.id === p.id && <Tag color="blue">Current</Tag>}
        </Space>
      ),
    },
    {
      title: 'Period',
      key: 'period',
      render: (_, p) => (
        <Text type="secondary" className="whitespace-nowrap">
          {dayjs(p.start_date).format('DD/MM/YYYY')} – {dayjs(p.end_date).format('DD/MM/YYYY')}
        </Text>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 100,
      render: (s: string) => <Tag color={s === 'CLOSED' ? 'error' : 'success'}>{s === 'CLOSED' ? 'Closed' : 'Open'}</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 90,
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
              <Button size="small" icon={<LockOutlined />} loading={closingId === p.id} aria-label="Close period" />
            </Tooltip>
          </Popconfirm>
        ) : (
          <Popconfirm title="Reopen this fiscal period?" okText="Reopen" onConfirm={() => handleReopen(p.id)}>
            <Tooltip title="Reopen fiscal period">
              <Button size="small" icon={<UnlockOutlined />} loading={reopeningId === p.id} aria-label="Reopen period" />
            </Tooltip>
          </Popconfirm>
        ),
    },
  ];

  return (
    <div className="p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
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
      </div>

      <Spin spinning={loading}>
        {currentFiscalPeriod && (
          <Card className="mb-4 sm:mb-6" styles={{ body: { background: '#f0f5ff' } }}>
            <Row gutter={[16, 16]} align="middle">
              <Col xs={12} md={8}>
                <Statistic title="Current Fiscal Year" value={`FY ${currentFiscalPeriod.year}`} />
              </Col>
              <Col xs={12} md={8}>
                <div className="text-xs text-slate-500 mb-1">Status</div>
                <Tag color={currentFiscalPeriod.status === 'CLOSED' ? 'error' : 'success'} style={{ fontSize: 13 }}>
                  {currentFiscalPeriod.status === 'CLOSED' ? 'Closed' : 'Active'}
                </Tag>
              </Col>
              <Col xs={24} md={8}>
                <Statistic
                  title="Duration"
                  value={dayjs(currentFiscalPeriod.end_date).diff(dayjs(currentFiscalPeriod.start_date), 'day') + 1}
                  suffix="days"
                />
              </Col>
            </Row>
          </Card>
        )}

        <Card title="All Fiscal Years" styles={{ body: { padding: 0 } }}>
          <Table
            columns={columns}
            dataSource={allFiscalPeriods}
            rowKey="id"
            pagination={false}
            scroll={{ x: 'max-content' }}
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
        width="min(92vw, 520px)"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" className="pt-2">
          <Form.Item label="Fiscal Year" name="year" rules={[{ required: true, message: 'Required' }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={14} sm={12}>
              <Form.Item label="Start Month" name="startMonth" rules={[{ required: true }]}>
                <Select>
                  {MONTHS.map((m) => (
                    <Option key={m.value} value={m.value}>{m.label}</Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col xs={10} sm={12}>
              <Form.Item label="Start Day" name="startDay" rules={[{ required: true }]}>
                <InputNumber min={1} max={31} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col xs={14} sm={12}>
              <Form.Item label="End Month" name="endMonth" rules={[{ required: true }]}>
                <Select>
                  {MONTHS.map((m) => (
                    <Option key={m.value} value={m.value}>{m.label}</Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col xs={10} sm={12}>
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