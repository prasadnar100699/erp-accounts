// frontend/src/features/settings/Settings.tsx
import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Tabs, Typography } from 'antd';
import {
  SettingOutlined,
  GlobalOutlined,
  CalendarOutlined,
  DatabaseOutlined,
  BankOutlined,
  CheckSquareOutlined,
  SwapOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import PaymentModeSettings from './PaymentModeSettings';
import CompanyBanksSettings from './CompanyBanksSettings';
import GeneralInfoSettings from './GeneralInfoSettings';
import CurrenciesSettings from './CurrenciesSettings';
import FiscalPeriodsSettings from './FiscalPeriodsSettings';
import AccountingEvents from './AccountingEvents';
import FXMapping from './FXMapping';
import DataImport from './DataImport';

const { Title, Text } = Typography;

type SettingsTab =
  | 'general'
  | 'currencies'
  | 'fiscal'
  | 'data_import'
  | 'payment_modes'
  | 'company_banks'
  | 'accounting_events'
  | 'fx_mapping';

export const Settings: React.FC = () => {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  useEffect(() => {
    if (location.pathname.includes('fiscal-periods')) {
      setActiveTab('fiscal');
    }
    if (location.pathname.includes('fx-mapping')) {
      setActiveTab('fx_mapping');
    }
    if (
      location.pathname.includes('data-import') ||
      location.pathname.includes('opening-balance')
    ) {
      setActiveTab('data_import');
    }
  }, [location.pathname]);

  const items = [
    {
      key: 'general',
      label: (
        <span>
          <SettingOutlined /> General Info
        </span>
      ),
      children: <GeneralInfoSettings />,
    },
    {
      key: 'currencies',
      label: (
        <span>
          <GlobalOutlined /> Currencies
        </span>
      ),
      children: <CurrenciesSettings />,
    },
    {
      key: 'fiscal',
      label: (
        <span>
          <CalendarOutlined /> Fiscal Periods
        </span>
      ),
      children: <FiscalPeriodsSettings />,
    },
    {
      key: 'data_import',
      label: (
        <span>
          <UploadOutlined /> Data Import
        </span>
      ),
      children: <DataImport />,
    },
    {
      key: 'payment_modes',
      label: (
        <span>
          <DatabaseOutlined /> Payment Modes
        </span>
      ),
      children: <PaymentModeSettings />,
    },
    {
      key: 'company_banks',
      label: (
        <span>
          <BankOutlined /> Company Banks
        </span>
      ),
      children: <CompanyBanksSettings />,
    },
    {
      key: 'accounting_events',
      label: (
        <span>
          <CheckSquareOutlined /> Accounting Events
        </span>
      ),
      children: <AccountingEvents />,
    },
    {
      key: 'fx_mapping',
      label: (
        <span>
          <SwapOutlined /> FX Mapping
        </span>
      ),
      children: <FXMapping />,
    },
  ];

  return (
    <div className="p-4 max-w-[1400px] mx-auto">
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as SettingsTab)}
        type="card"
        size="large"
        items={items}
      />
    </div>
  );
};

export default Settings;
