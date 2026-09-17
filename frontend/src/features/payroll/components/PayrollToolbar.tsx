import React from 'react';
import { Button, Space, Typography, Badge, Tooltip } from 'antd';
import {
  ReloadOutlined,
  CheckCircleOutlined,
  CloudSyncOutlined,
} from '@ant-design/icons';

const { Title, Text } = Typography;

interface Props {
  pendingCount: number;
  loading?: boolean;
  onRefresh: () => void;
  onAccrueAll: () => void;
  accruingAll?: boolean;
}

const PayrollToolbar: React.FC<Props> = ({
  pendingCount,
  loading,
  onRefresh,
  onAccrueAll,
  accruingAll,
}) => {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
        flexWrap: 'wrap',
        gap: 12,
      }}
    >
      <div>
        <Title level={4} style={{ margin: 0 }}>
          Payroll / Salary
        </Title>
        <Text type="secondary">
          Accrue approved salaries from HRMS and disburse payments
        </Text>
      </div>

      <Space wrap>
        <Badge count={pendingCount} overflowCount={999} showZero>
          <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
            Refresh
          </Button>
        </Badge>

        <Tooltip title="Post accrual journals for all pending approved salaries">
          <Button
            type="primary"
            icon={<CloudSyncOutlined />}
            onClick={onAccrueAll}
            loading={accruingAll}
            disabled={pendingCount === 0}
          >
            Accrue All Pending
          </Button>
        </Tooltip>
      </Space>
    </div>
  );
};

export default PayrollToolbar;