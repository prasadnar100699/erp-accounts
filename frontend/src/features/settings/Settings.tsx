
import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Settings as SettingsIcon, Globe, Calendar, Database, Check, Building2, Loader } from 'lucide-react';
import PaymentModeSettings from "./PaymentModeSettings";
import CompanyBanksSettings from "./CompanyBanksSettings";
import GeneralInfoSettings from "./GeneralInfoSettings";
import CurrenciesSettings from "./CurrenciesSettings";
import FiscalPeriodsSettings from "./FiscalPeriodsSettings";
import AccountingEvents from "./AccountingEvents";
import PaymentModeLedgers from "./PaymentModeLedgers";
import BankLedgerMapping from "./BankLedgerMapping";
import FXMapping from "./FXMapping";

interface ForexRate {
  forex_rate_key: number;
  company_key: number;
  currency_key: number;
  forex_rate_avg: number;
  market_rate: number;
  forex_rate_date: string;
  active_status: number;
}

interface CurrencyMaster {
  currency_key: number;
  currency_name: string;
  currency_code: string;
  symbol: string;
  country_key?: number;
  delete_flag?: number;
  active_status?: number;
}


export const Settings: React.FC = () => {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<'general' | 'currencies' | 'fiscal' | 'payment_modes' | 'company_banks' | 'accounting_events' | 'payment_mode_ledgers' | 'bank_ledger_mapping' | 'fx_mapping'>('general');
  const [forexRates, setForexRates] = useState<ForexRate[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyMaster[]>([]);
  const [loadingForex, setLoadingForex] = useState(false);
  const [forexError, setForexError] = useState<string | null>(null);

  // Set active tab based on route
  useEffect(() => {
    if (location.pathname.includes('fiscal-periods')) {
      setActiveTab('fiscal');
    }
    if (location.pathname.includes('fx-mapping')) {
      setActiveTab('fx_mapping');
    }
  }, [location.pathname]);

  // Fetch forex rates and currencies on component mount
  useEffect(() => {
    const fetchData = async () => {
      setLoadingForex(true);
      setForexError(null);
      try {
        const token = localStorage.getItem('access_token');
        const forexRes = await fetch('/api/v1/forex/rates', {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });
        const currencyRes = await fetch('/api/v1/banks/currencies', {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        if (!forexRes.ok) {
          throw new Error('Failed to fetch forex rates');
        }
        if (!currencyRes.ok) {
          throw new Error('Failed to fetch currencies');
        }

        const forexData = await forexRes.json();
        const currencyData = await currencyRes.json();
        setForexRates(forexData);
        setCurrencies(currencyData);
      } catch (error) {
        console.error('Error fetching forex/currency:', error);
        setForexError(error instanceof Error ? error.message : 'Unknown error');
      } finally {
        setLoadingForex(false);
      }
    };
    fetchData();
  }, []);

  return (
    <div className="p-0 max-5xl mx-auto">
      {/* Horizontal Tab Bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 pt-4 overflow-x-auto">
        {[
          { id: 'general', label: 'General Info', icon: <SettingsIcon className="w-4 h-4" /> },
          { id: 'currencies', label: 'Currencies & FX', icon: <Globe className="w-4 h-4" /> },
          { id: 'fiscal', label: 'Fiscal Periods', icon: <Calendar className="w-4 h-4" /> },
          { id: 'payment_modes', label: 'Payment Modes', icon: <Database className="w-4 h-4" /> },
          { id: 'company_banks', label: 'Company Banks', icon: <Building2 className="w-4 h-4" /> },
          { id: 'accounting_events', label: 'Accounting Events', icon: <Check className="w-4 h-4" /> },
          { id: 'payment_mode_ledgers', label: 'Payment Mode Ledgers', icon: <Database className="w-4 h-4" /> },
          { id: 'bank_ledger_mapping', label: 'Bank Ledger Mapping', icon: <Building2 className="w-4 h-4" /> },
          { id: 'fx_mapping', label: 'FX Mapping', icon: <Globe className="w-4 h-4" /> }, 
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 px-5 py-2.5 text-sm font-semibold border-b-2 transition-all
              ${activeTab === tab.id
                ? 'border-blue-600 text-blue-700 bg-blue-50'
                : 'border-transparent text-slate-600 hover:bg-slate-100'}
            `}
            style={{ borderRadius: '8px 8px 0 0' }}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content Area */}
      <div className="bg-slate-50 min-h-[500px] rounded-b-xl shadow-sm border border-t-0 border-slate-200">
        {activeTab === 'general' && (
          <GeneralInfoSettings />
        )}
        {activeTab === 'currencies' && (
          <CurrenciesSettings forexRates={forexRates} currencies={currencies} loadingForex={loadingForex} forexError={forexError} />
        )}
        {activeTab === 'fiscal' && (
          <FiscalPeriodsSettings />
        )}

        {activeTab === 'payment_modes' && <PaymentModeSettings />}
        {activeTab === 'company_banks' && <CompanyBanksSettings />}
        {activeTab === 'accounting_events' && <AccountingEvents />}
        {activeTab === 'payment_mode_ledgers' && <PaymentModeLedgers />}
        {activeTab === 'bank_ledger_mapping' && <BankLedgerMapping />}
        {activeTab === 'fx_mapping' && <FXMapping />}
      </div>
    </div>
  );
};

export default Settings;
