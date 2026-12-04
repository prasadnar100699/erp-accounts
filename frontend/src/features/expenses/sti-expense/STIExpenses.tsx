import React, { useState } from 'react';
import { Card, Tabs } from 'antd';
import AvailableStiTab from './components/AvailableStiTab';
import MergedStiTab from './components/MergedStiTab';

const STIExpenses: React.FC = () => {
  const [activeTab, setActiveTab] = useState('available');

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <Tabs
          size="small"
          tabBarGutter={18}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 12px' }}
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            { key: 'available', label: 'Approved STI Invoices' },
            { key: 'merged', label: 'Merged STI Groups' },
          ]}
        />
      </Card>
      {activeTab === 'available' ? <AvailableStiTab /> : <MergedStiTab />}
    </div>
  );
};

export default STIExpenses;
