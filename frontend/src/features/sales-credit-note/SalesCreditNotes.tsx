import React, { useState } from 'react';
import { Tabs } from 'antd';
import ManageOutstandingTab from './ManageOutstandingTab';
import DirectPaymentTab from './DirectPaymentTab';

const SalesCreditNotes: React.FC = () => {
  const [tab, setTab] = useState('outstanding');
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" style={{ minWidth: 0 }}>
      <Tabs activeKey={tab} onChange={setTab} style={{ marginBottom: 0 }}
        items={[
          { key: 'outstanding', label: 'Manage Outstanding' },
          { key: 'direct', label: 'Direct Payment Request' },
        ]} />
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'outstanding' ? <ManageOutstandingTab /> : <DirectPaymentTab />}
      </div>
    </div>
  );
};

export default SalesCreditNotes;
