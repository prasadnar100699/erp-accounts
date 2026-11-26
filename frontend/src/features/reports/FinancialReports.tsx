
import React, { useState } from 'react';
import { Download, Printer, ChevronRight, ChevronDown, Filter, Calendar, FileText } from 'lucide-react';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

interface ReportProps {
  // Support Balance Sheet, Profit & Loss, and Cash Flow Statement
  type: 'BS' | 'PL' | 'CF';
}

const MOCK_REPORT_DATA = {
  BS: [
    { name: 'ASSETS', type: 'header' },
    { name: 'Current Assets', type: 'subhead', amount: 5240500 },
    { name: 'Bank Accounts', type: 'detail', amount: 4250000, level: 1 },
    { name: 'Accounts Receivable', type: 'detail', amount: 990500, level: 1 },
    { name: 'Fixed Assets', type: 'subhead', amount: 1250000 },
    { name: 'Office Equipment', type: 'detail', amount: 250000, level: 1 },
    { name: 'Machinery', type: 'detail', amount: 1000000, level: 1 },
    { name: 'TOTAL ASSETS', type: 'total', amount: 6490500 },
    { name: 'LIABILITIES & EQUITY', type: 'header' },
    { name: 'Current Liabilities', type: 'subhead', amount: 840000 },
    { name: 'Accounts Payable', type: 'detail', amount: 840000, level: 1 },
    { name: 'Equity', type: 'subhead', amount: 5650500 },
    { name: 'Capital Stock', type: 'detail', amount: 5000000, level: 1 },
    { name: 'Retained Earnings', type: 'detail', amount: 650500, level: 1 },
    { name: 'TOTAL LIABILITIES & EQUITY', type: 'total', amount: 6490500 },
  ],
  PL: [
    { name: 'REVENUE', type: 'header' },
    { name: 'Sales Revenue', type: 'detail', amount: 1250000 },
    { name: 'Service Revenue', type: 'detail', amount: 150000 },
    { name: 'TOTAL REVENUE', type: 'total', amount: 1400000 },
    { name: 'COST OF GOODS SOLD', type: 'header' },
    { name: 'Pharmaceutical Supplies', type: 'detail', amount: 650000 },
    { name: 'TOTAL COGS', type: 'total', amount: 650000 },
    { name: 'GROSS PROFIT', type: 'total-final', amount: 750000 },
    { name: 'OPERATING EXPENSES', type: 'header' },
    { name: 'Salaries & Wages', type: 'detail', amount: 220000 },
    { name: 'Rent & Utilities', type: 'detail', amount: 45000 },
    { name: 'Marketing', type: 'detail', amount: 12000 },
    { name: 'FX Revaluation G/L', type: 'detail', amount: -11465 },
    { name: 'TOTAL EXPENSES', type: 'total', amount: 265535 },
    { name: 'NET INCOME', type: 'total-final', amount: 484465 },
  ],
  // Mock data for Cash Flow Statement
  CF: [
    { name: 'CASH FLOW FROM OPERATING ACTIVITIES', type: 'header' },
    { name: 'Net Income', type: 'detail', amount: 484465 },
    { name: 'Depreciation & Amortization', type: 'detail', amount: 4500 },
    { name: 'Change in Accounts Receivable', type: 'detail', amount: -50000 },
    { name: 'Change in Accounts Payable', type: 'detail', amount: 30000 },
    { name: 'NET CASH FROM OPERATING ACTIVITIES', type: 'total', amount: 468965 },
    { name: 'CASH FLOW FROM INVESTING ACTIVITIES', type: 'header' },
    { name: 'Purchase of Equipment', type: 'detail', amount: -120000 },
    { name: 'NET CASH FROM INVESTING ACTIVITIES', type: 'total', amount: -120000 },
    { name: 'CASH FLOW FROM FINANCING ACTIVITIES', type: 'header' },
    { name: 'Repayment of Loans', type: 'detail', amount: -25000 },
    { name: 'NET CASH FROM FINANCING ACTIVITIES', type: 'total', amount: -25000 },
    { name: 'NET INCREASE IN CASH', type: 'total-final', amount: 323965 },
  ]
};

export const FinancialReports: React.FC<ReportProps> = ({ type }) => {
  // Map report type to display title
  const title = type === 'BS' ? 'Balance Sheet' : type === 'PL' ? 'Profit & Loss Statement' : 'Cash Flow Statement';
  const data = MOCK_REPORT_DATA[type];

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-end border-b-2 border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">{title}</h1>
          <p className="text-slate-500 mt-1 uppercase text-xs font-bold tracking-widest">Alchem Industries | FY 2024</p>
        </div>
        <div className="flex gap-2">
          <button className="p-2 hover:bg-slate-100 rounded text-slate-500 border border-slate-200 shadow-sm"><Printer className="w-4 h-4" /></button>
          <button className="p-2 hover:bg-slate-100 rounded text-slate-500 border border-slate-200 shadow-sm"><Download className="w-4 h-4" /></button>
          <button className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-md text-sm font-medium hover:bg-slate-50 flex items-center gap-2 shadow-sm">
            <Calendar className="w-4 h-4 text-slate-400" />
            As of May 15, 2024
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-md overflow-hidden p-8">
        <div className="flex flex-col items-center mb-10 text-center">
          <div className="w-12 h-12 bg-blue-600 rounded flex items-center justify-center text-white font-bold text-xl mb-4">A</div>
          <h2 className="text-xl font-bold text-slate-900">Alchem Industries - International Distribution</h2>
          <p className="text-slate-500 text-sm">{title}</p>
          <p className="text-slate-400 text-xs mt-1 italic">Values in USD ($)</p>
        </div>

        <div className="space-y-1">
          <div className="grid grid-cols-2 px-4 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100 mb-2">
            <span>Description</span>
            <span className="text-right">Amount (USD)</span>
          </div>
          {data.map((item, i) => {
            const isHeader = item.type === 'header';
            const isSubhead = item.type === 'subhead';
            const isTotal = item.type === 'total' || item.type === 'total-final';
            const isFinal = item.type === 'total-final';
            const level = (item as any).level || 0;

            return (
              <div 
                key={i} 
                className={`grid grid-cols-2 px-4 py-1.5 transition-colors items-center
                  ${isHeader ? 'bg-slate-50 font-bold text-slate-900 mt-6 border-l-4 border-blue-600' : ''}
                  ${isSubhead ? 'font-bold text-slate-700' : ''}
                  ${isTotal ? 'border-t border-slate-200 mt-2 font-bold text-slate-900' : ''}
                  ${isFinal ? 'bg-blue-50/50 border-b-2 border-blue-200 text-blue-900 mb-4 py-3 text-lg' : ''}
                  ${!isHeader && !isTotal ? 'hover:bg-slate-50/50' : ''}
                `}
              >
                <span className={`text-sm ${level === 1 ? 'pl-6 text-slate-500' : ''}`}>
                  {item.name}
                </span>
                <span className={`text-right font-mono ${isHeader ? 'hidden' : ''} ${isFinal ? 'text-blue-700' : 'text-slate-900'}`}>
                  {formatCurrencyFromMaster(item.amount || 0)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-16 pt-8 border-t border-dashed border-slate-200 grid grid-cols-3 gap-8">
          <div className="text-center">
            <div className="h-[1px] bg-slate-400 w-full mb-2"></div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Prepared By</p>
            <p className="text-xs text-slate-700 mt-1 font-medium">John Doe, Senior Accountant</p>
          </div>
          <div className="text-center">
            <div className="h-[1px] bg-slate-400 w-full mb-2"></div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Verified By</p>
            <p className="text-xs text-slate-700 mt-1 font-medium">Jane Smith, Finance Manager</p>
          </div>
          <div className="text-center">
            <div className="h-[1px] bg-slate-400 w-full mb-2"></div>
            <p className="text-[10px] font-bold text-slate-400 uppercase">Approved By</p>
            <p className="text-xs text-slate-700 mt-1 font-medium">Chief Financial Officer</p>
          </div>
        </div>
      </div>
      
      <div className="text-center py-6">
        <p className="text-[10px] text-slate-400 font-medium">CONFIDENTIAL - For Internal Use Only by Alchem Industries Financial Group</p>
        <p className="text-[10px] text-slate-300 mt-1">Generated: 2024-05-15 14:30:12 GMT</p>
      </div>
    </div>
  );
};

export default FinancialReports; 
