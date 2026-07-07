import React from 'react';
import { Card, Col, Row, Statistic, Skeleton } from 'antd';
import {
  DatabaseOutlined,
  CalendarOutlined,
  DollarCircleOutlined,
  SettingOutlined,
  CloseCircleOutlined,
  LoginOutlined,
} from '@ant-design/icons';
import type { AuditStatusSummary } from '../types/audit.types';

interface Props {
  summary: AuditStatusSummary | null;
  loading: boolean;
}

const cardStyle: React.CSSProperties = {
  borderRadius: 8,
  border: '1px solid #f0f0f0',
};

const AuditStatistics: React.FC<Props> = ({ summary, loading }) => {
  const items = [
    {
      title: 'Total Audit Logs',
      value: summary?.total_logs,
      icon: <DatabaseOutlined />,
      color: '#1677ff',
    },
    {
      title: "Today's Activities",
      value: summary?.today_count,
      icon: <CalendarOutlined />,
      color: '#13c2c2',
    },
    {
      title: 'Financial Events',
      value: summary?.financial_events_count,
      icon: <DollarCircleOutlined />,
      color: '#52c41a',
    },
    {
      title: 'Configuration Changes',
      value: summary?.configuration_changes_count,
      icon: <SettingOutlined />,
      color: '#fa8c16',
    },
    {
      title: 'Failed Operations',
      value: summary?.failed_operations_count,
      icon: <CloseCircleOutlined />,
      color: '#cf1322',
    },
    {
      title: 'Login Events',
      value: summary?.login_events_count,
      icon: <LoginOutlined />,
      color: '#722ed1',
    },
  ];

  return (
    <Row gutter={12}>
      {items.map((item) => (
        <Col key={item.title} xs={12} sm={8} md={8} lg={4} style={{ marginBottom: 12 }}>
          <Card size="small" style={cardStyle} bodyStyle={{ padding: '12px 16px' }}>
            {loading ? (
              <Skeleton active paragraph={false} title={{ width: '80%' }} />
            ) : (
              <Statistic
                title={<span style={{ fontSize: 12 }}>{item.title}</span>}
                value={item.value ?? '—'}
                valueStyle={{ fontSize: 20, fontWeight: 700, color: item.color }}
                prefix={<span style={{ color: item.color, marginRight: 4 }}>{item.icon}</span>}
              />
            )}
          </Card>
        </Col>
      ))}
    </Row>
  );
};

export default AuditStatistics;