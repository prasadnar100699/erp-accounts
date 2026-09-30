// frontend/src/features/settings/Settings.tsx
import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Tabs, Select, Grid } from 'antd';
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

const { useBreakpoint } = Grid;

type SettingsTab =
  | 'general'
  | 'currencies'
  | 'fiscal'
  | 'data_import'
  | 'payment_modes'
  | 'company_banks'
  | 'accounting_events'
  | 'fx_mapping';

const TABS: { key: SettingsTab; icon: React.ReactNode; label: string; node: React.ReactNode }[] = [
  { key: 'general', icon: <SettingOutlined />, label: 'General Info', node: <GeneralInfoSettings /> },
  { key: 'currencies', icon: <GlobalOutlined />, label: 'Currencies', node: <CurrenciesSettings /> },
  { key: 'fiscal', icon: <CalendarOutlined />, label: 'Fiscal Periods', node: <FiscalPeriodsSettings /> },
  { key: 'data_import', icon: <UploadOutlined />, label: 'Data Import', node: <DataImport /> },
  { key: 'payment_modes', icon: <DatabaseOutlined />, label: 'Payment Modes', node: <PaymentModeSettings /> },
  { key: 'company_banks', icon: <BankOutlined />, label: 'Company Banks', node: <CompanyBanksSettings /> },
  { key: 'accounting_events', icon: <CheckSquareOutlined />, label: 'Accounting Events', node: <AccountingEvents /> },
  // { key: 'fx_mapping', icon: <SwapOutlined />, label: 'FX Mapping', node: <FXMapping /> },
];

export const Settings: React.FC = () => {
  const location = useLocation();
  const screens = useBreakpoint();
  const isMobile = screens.md === false; // undefined on first paint => treat as desktop
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  useEffect(() => {
    const p = location.pathname;
    if (p.includes('fiscal-periods')) setActiveTab('fiscal');
    else if (p.includes('fx-mapping')) setActiveTab('fx_mapping');
    else if (p.includes('data-import') || p.includes('opening-balance')) setActiveTab('data_import');
  }, [location.pathname]);

  // Phones: a dropdown is far easier than a scrolling tab strip.
  if (isMobile) {
    return (
      <div className="p-2 max-w-[1400px] mx-auto">
        <Select
          value={activeTab}
          onChange={(k) => setActiveTab(k as SettingsTab)}
          size="large"
          className="w-full mb-2"
          options={TABS.map((t) => ({
            value: t.key,
            label: (
              <span>
                {t.icon} <span className="ml-1">{t.label}</span>
              </span>
            ),
          }))}
        />
        {TABS.find((t) => t.key === activeTab)?.node}
      </div>
    );
  }

  return (
    <div className="p-2 sm:p-4 max-w-[1400px] mx-auto">
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as SettingsTab)}
        type="card"
        size={screens.lg ? 'large' : 'middle'}
        items={TABS.map((t) => ({
          key: t.key,
          label: (
            <span>
              {t.icon} {t.label}
            </span>
          ),
          children: t.node,
        }))}
      />
    </div>
  );
};

export default Settings;