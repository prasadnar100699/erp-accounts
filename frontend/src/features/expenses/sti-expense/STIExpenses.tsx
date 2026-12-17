import React from 'react';
import { Card, Tabs, Typography } from 'antd';
import MergedStiTab from './components/MergedStiTab';
import CashExpenses from '../../cashier/CashExpenses';

const STIExpenses: React.FC = () => (
  <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
    <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }}>
      <Typography.Title level={5} style={{ margin: 0 }}>Expenses — Accounts Review</Typography.Title>
    </Card>
    <Tabs
      size="small"
      destroyInactiveTabPane={false}
      items={[
        {
          key: 'sti',
          label: 'STI Expenses',
          children: <MergedStiTab />,
        },
        {
          key: 'employee',
          label: 'Employee Expenses (Paid)',
          children: <CashExpenses paidOnly />,
        },
      ]}
    />
  </div>
);

export default STIExpenses;
