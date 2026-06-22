import React, { useState } from 'react';
import { Settings as SettingsIcon, Globe, Calendar, Shield, Database, Key, Check, Building2 } from 'lucide-react';
import PaymentModeSettings from "./PaymentModeSettings";
import PaymentApproverSettings from "./PaymentApproverSettings";
import CompanyBanksSettings from "./CompanyBanksSettings";

export const Settings: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'general' | 'currencies' | 'fiscal' | 'api' | 'payment_modes' | 'payment_approver' | 'company_banks'>('general');

  return (
    <div className="p-0 max-5xl mx-auto">
      {/* Horizontal Tab Bar */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 pt-4">
        {[
          { id: 'general', label: 'General Info', icon: <SettingsIcon className="w-4 h-4" /> },
          { id: 'currencies', label: 'Currencies & FX', icon: <Globe className="w-4 h-4" /> },
          { id: 'fiscal', label: 'Fiscal Periods', icon: <Calendar className="w-4 h-4" /> },
          { id: 'api', label: 'API & Integrations', icon: <Key className="w-4 h-4" /> },
          { id: 'payment_modes', label: 'Payment Modes', icon: <Database className="w-4 h-4" /> },
          { id: 'payment_approver', label: 'Payment Approver', icon: <Shield className="w-4 h-4" /> },
          { id: 'company_banks', label: 'Company Banks', icon: <Building2 className="w-4 h-4" /> },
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
      <div className="bg-slate-50 min-h-[500px] px-8 py-10 rounded-b-xl shadow-sm border border-t-0 border-slate-200">
        {activeTab === 'general' && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-slate-900 border-b pb-4">Company Profile</h3>
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase">Company Name</label>
                <input type="text" defaultValue="Alchem Industries (Global)" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500/20" />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase">Tax ID / VAT Registration</label>
                <input type="text" defaultValue="GB 123 4567 89" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500/20" />
              </div>
              <div className="col-span-2 space-y-2">
                <label className="text-xs font-bold text-slate-500 uppercase">Primary Address</label>
                <textarea defaultValue="Alchem Tower, 45 Science Park, London, EC1 2PB, United Kingdom" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded text-sm font-medium h-24 outline-none focus:ring-2 focus:ring-blue-500/20" />
              </div>
            </div>
            <div className="flex justify-end pt-4">
              <button className="px-6 py-2 bg-blue-600 text-white font-bold rounded hover:bg-blue-700 transition-all flex items-center gap-2">
                <Check className="w-4 h-4" /> Save Changes
              </button>
            </div>
          </div>
        )}

        {activeTab === 'currencies' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center border-b pb-4">
              <h3 className="text-lg font-bold text-slate-900">Currency Management</h3>
              <button className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded text-xs font-bold hover:bg-slate-200 transition-all">+ Add Currency</button>
            </div>
            <div className="space-y-3">
              {[
                { code: 'USD', name: 'US Dollar', rate: '1.0000', primary: true },
                { code: 'EUR', name: 'Euro', rate: '1.0850', primary: false },
                { code: 'CHF', name: 'Swiss Franc', rate: '1.1020', primary: false },
                { code: 'GBP', name: 'British Pound', rate: '1.2540', primary: false },
              ].map((ccy) => (
                <div key={ccy.code} className="flex items-center justify-between p-4 bg-slate-50 rounded-lg border border-slate-200 group">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-white border border-slate-200 rounded flex items-center justify-center font-bold text-slate-700">{ccy.code}</div>
                    <div>
                      <p className="text-sm font-bold text-slate-800">{ccy.name}</p>
                      <p className="text-xs text-slate-400">Base Currency: {ccy.primary ? 'Yes' : 'No'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-8">
                    <div className="text-right">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Exchange Rate (vs USD)</p>
                      <p className="text-sm font-mono font-bold text-slate-900">{ccy.rate}</p>
                    </div>
                    <button className="text-xs font-bold text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity">Edit</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'fiscal' && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-slate-900 border-b pb-4">Fiscal Year & Periods</h3>
            <div className="p-6 bg-blue-50 border border-blue-100 rounded-xl">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h4 className="font-bold text-blue-900">Current Active Year: FY 2024</h4>
                  <p className="text-xs text-blue-700">Fiscal cycle starts Jan 1, ends Dec 31</p>
                </div>
                <button className="px-4 py-2 bg-blue-600 text-white rounded text-xs font-bold">New Fiscal Year</button>
              </div>
              <div className="grid grid-cols-4 gap-3">
                {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => (
                  <div key={q} className="p-3 bg-white border border-blue-200 rounded text-center">
                    <p className="text-xs font-bold text-slate-400 uppercase">{q}</p>
                    <span className="inline-block mt-2 px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded">OPEN</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'api' && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold text-slate-900 border-b pb-4">Integration API Keys</h3>
            <div className="space-y-6">
              <div className="p-4 border border-slate-200 rounded-lg">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Database className="w-4 h-4 text-slate-400" />
                    Sales Distribution Module
                  </h4>
                  <span className="text-[10px] font-bold text-green-600 uppercase">Connected</span>
                </div>
                <div className="relative">
                  <input type="password" value="sk_test_51MzZ2pC6l6Xf..." readOnly className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded font-mono text-xs text-slate-500" />
                  <button className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-blue-600 hover:underline">Reveal Key</button>
                </div>
              </div>
              <div className="p-4 border border-slate-200 rounded-lg">
                <div className="flex justify-between items-center mb-4">
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Database className="w-4 h-4 text-slate-400" />
                    Procurement API
                  </h4>
                  <span className="text-[10px] font-bold text-green-600 uppercase">Connected</span>
                </div>
                <div className="relative">
                  <input type="password" value="sk_test_99Az2pC6l6Xf..." readOnly className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded font-mono text-xs text-slate-500" />
                  <button className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-blue-600 hover:underline">Reveal Key</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'payment_modes' && <PaymentModeSettings />}
        {activeTab === 'payment_approver' && <PaymentApproverSettings />}
        {activeTab === 'company_banks' && <CompanyBanksSettings />}
      </div>
    </div>
  );
};

export default Settings;
