import React from 'react';
import { Card, Col, Row, Tag, Typography, Empty, Spin } from 'antd';
import { RightOutlined, TeamOutlined } from '@ant-design/icons';
import type { SalaryPeriodSummary } from '../types/payroll.types';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface Props {
  periods: SalaryPeriodSummary[];
  loading?: boolean;
  onSelect: (period: SalaryPeriodSummary) => void;
}

const PeriodList: React.FC<Props> = ({ periods, loading, onSelect }) => {
  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 48 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!periods.length) {
    return <Empty description="No pending payroll periods" style={{ padding: 48 }} />;
  }

  return (
    <Row gutter={[12, 12]}>
      {periods.map((r) => (
        <Col key={`${r.salary_year}-${r.salary_month}`} xs={24} sm={12} md={8} lg={6}>
          <Card
            size="small"
            hoverable
            onClick={() => onSelect(r)}
            styles={{ body: { padding: '12px 14px' } }}
            style={{ borderRadius: 8 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <Title level={5} style={{ margin: 0, fontSize: 15 }}>
                  {MONTH_NAMES[r.salary_month]} {r.salary_year}
                </Title>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {String(r.salary_month).padStart(2, '0')}/{r.salary_year}
                </Text>
              </div>
              <Tag color="orange" style={{ margin: 0 }}>
                <TeamOutlined /> {r.pending_count}
              </Tag>
            </div>

            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <Text type="secondary" style={{ fontSize: 11, display: 'block' }}>
                  Gross
                </Text>
                <Text style={{ fontSize: 13 }}>
                  {formatCurrency(r.total_gross, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </Text>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Text type="secondary" style={{ fontSize: 11, display: 'block' }}>
                  Net Payable
                </Text>
                <Text strong style={{ fontSize: 13 }}>
                  {formatCurrency(r.total_net, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                </Text>
              </div>
            </div>

            <div style={{ marginTop: 10, textAlign: 'right' }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Open <RightOutlined style={{ fontSize: 10 }} />
              </Text>
            </div>
          </Card>
        </Col>
      ))}
    </Row>
  );
};

export default PeriodList;