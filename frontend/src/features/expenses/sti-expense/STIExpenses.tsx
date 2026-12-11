import React from 'react';
import { Card, Typography } from 'antd';
import MergedStiTab from './components/MergedStiTab';

const STIExpenses: React.FC = () => (
  <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
    <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }}>
      <Typography.Title level={5} style={{ margin: 0 }}>STI Expenses — Cashier Paid Groups</Typography.Title>
    </Card>
    <MergedStiTab />
  </div>
);
export default STIExpenses;
