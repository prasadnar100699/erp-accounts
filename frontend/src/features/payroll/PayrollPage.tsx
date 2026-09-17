import React, { useState } from 'react';
import {
  Card,
  Button,
  Typography,
  Table,
  Tag,
  Space,
  message,
  Popconfirm,
  Spin,
} from 'antd';
import {
  ReloadOutlined,
  RightOutlined,
  CloudSyncOutlined,
  TeamOutlined,
  EyeOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { payrollApi } from './api/payrollApi';
import type {
  SalaryPeriodSummary,
  PeriodPreview,
} from './types/payroll.types';
import SalaryMonthView from './components/SalaryMonthView';
import PeriodPreviewDrawer from './components/PeriodPreviewDrawer';

const { Title, Text } = Typography;

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });

const PayrollPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedPeriod, setSelectedPeriod] = useState<SalaryPeriodSummary | null>(null);
  const [accruingKey, setAccruingKey] = useState<string | null>(null);

  const [previewPeriod, setPreviewPeriod] = useState<SalaryPeriodSummary | null>(null);
  const [previewData, setPreviewData] = useState<PeriodPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const { data: periods = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['payroll-periods'],
    queryFn: payrollApi.getPeriods,
    staleTime: 30_000,
  });

  const handleAccruePeriod = async (period: SalaryPeriodSummary) => {
    const key = `${period.salary_year}-${period.salary_month}`;
    setAccruingKey(key);
    try {
      const res = await payrollApi.accruePeriod(
        period.salary_year,
        period.salary_month,
        false,
      );
      message.success(
        `Accrued ${res.success} of ${res.total} entries` +
          (res.failed ? ` (${res.failed} failed)` : ''),
      );
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
      queryClient.invalidateQueries({ queryKey: ['bank-payroll'] });
      refetch();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Accrue failed');
    } finally {
      setAccruingKey(null);
    }
  };

  const openPeriodAccounting = async (period: SalaryPeriodSummary) => {
    setPreviewPeriod(period);
    setPreviewLoading(true);
    setPreviewData(null);
    try {
      const data = await payrollApi.getPeriodPreview(
        period.salary_year,
        period.salary_month,
        false,
      );
      setPreviewData(data);
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to load accounting preview');
      setPreviewPeriod(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  if (selectedPeriod) {
    return (
      <div style={{ padding: 8 }}>
        <Card size="small" styles={{ body: { padding: 12 } }} bordered={false}>
          <SalaryMonthView
            period={selectedPeriod}
            onBack={() => {
              setSelectedPeriod(null);
              queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
            }}
          />
        </Card>
      </div>
    );
  }

  const columns = [
    {
      title: 'Period',
      key: 'period',
      render: (_: unknown, r: SalaryPeriodSummary) => (
        <div>
          <Text strong style={{ fontSize: 15 }}>
            {MONTH_NAMES[r.salary_month]} {r.salary_year}
          </Text>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {String(r.salary_month).padStart(2, '0')}/{r.salary_year}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Pending',
      key: 'pending',
      width: 110,
      align: 'center' as const,
      render: (_: unknown, r: SalaryPeriodSummary) => (
        <Tag color="orange" icon={<TeamOutlined />}>
          {r.pending_count}
        </Tag>
      ),
    },
    {
      title: 'Gross',
      key: 'gross',
      width: 130,
      align: 'right' as const,
      render: (_: unknown, r: SalaryPeriodSummary) => money(r.total_gross),
    },
    {
      title: 'Net Payable',
      key: 'net',
      width: 140,
      align: 'right' as const,
      render: (_: unknown, r: SalaryPeriodSummary) => (
        <Text strong>{money(r.total_net)}</Text>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 320,
      fixed: 'right' as const,
      render: (_: unknown, r: SalaryPeriodSummary) => {
        const key = `${r.salary_year}-${r.salary_month}`;
        const isBusy = accruingKey === key;
        return (
          <Space size="small" onClick={(e) => e.stopPropagation()}>
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => openPeriodAccounting(r)}
            >
              Accrual Preview
            </Button>
            <Popconfirm
              title="Accrue all entries for this period?"
              description="One batch voucher: totals on expense/statutory ledgers, one payable line per employee."
              okText="Accrue All"
              onConfirm={() => handleAccruePeriod(r)}
              disabled={r.pending_count === 0}
            >
              <Button
                type="primary"
                size="small"
                icon={<CloudSyncOutlined />}
                loading={isBusy}
                disabled={r.pending_count === 0}
              >
                Accrue All
              </Button>
            </Popconfirm>
            <Button
              size="small"
              icon={<RightOutlined />}
              onClick={() => setSelectedPeriod(r)}
            >
              Employees
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ padding: 8 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <div>
          <Title level={5} style={{ margin: 0 }}>
            Payroll / Salary
          </Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Accrue salary periods · View accounting entries · Open month for employee detail
          </Text>
        </div>
        <Button
          size="small"
          icon={<ReloadOutlined />}
          onClick={() => refetch()}
          loading={isLoading || isFetching}
        >
          Refresh
        </Button>
      </div>

      <Card size="small" styles={{ body: { padding: 0 } }} style={{ borderRadius: 8 }}>
        {isLoading && periods.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 48 }}>
            <Spin size="large" />
          </div>
        ) : (
          <Table
            rowKey={(r) => `${r.salary_year}-${r.salary_month}`}
            columns={columns}
            dataSource={periods}
            loading={isLoading}
            size="middle"
            pagination={false}
            locale={{ emptyText: 'No pending payroll periods' }}
            onRow={(r) => ({
              onClick: () => setSelectedPeriod(r),
              style: { cursor: 'pointer' },
            })}
          />
        )}
      </Card>

      <PeriodPreviewDrawer
        open={previewPeriod !== null}
        data={previewData}
        loading={previewLoading}
        onClose={() => {
          setPreviewPeriod(null);
          setPreviewData(null);
        }}
      />
    </div>
  );
};

export default PayrollPage;