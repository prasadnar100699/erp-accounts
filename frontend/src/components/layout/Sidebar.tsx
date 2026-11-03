// frontend/src/components/layout/Sidebar.tsx
import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowDownLeft,
  BookOpen,
  PieChart,
  RefreshCcw,
  ShieldCheck,
  Settings,
  ChevronDown,
  ChevronRight,
  FileText,
  CreditCard,
  History,
  Coins,
  Receipt,
  TreeDeciduous,
  Wallet,
  Activity,
  Repeat,
  DollarSign,
  Users,
  CheckCircle2,
  Truck,
  ServerCog,
  Banknote,
} from 'lucide-react';
import { AppRoute } from '@/types/types';

interface NavItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
}

const NavItem = ({ to, icon, label }: NavItemProps) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `flex items-center gap-3 px-4 py-2 text-sm font-medium rounded-md transition-colors
      ${
        isActive
          ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border-l-2 border-blue-600 rounded-l-none'
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100'
      }`
    }
  >
    {icon}
    <span>{label}</span>
  </NavLink>
);

interface NavSectionProps {
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}

const NavSection = ({ label, icon, children, defaultOpen = false }: NavSectionProps) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="mb-1">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between w-full px-4 py-2 text-sm font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-md transition-colors group"
      >
        <div className="flex items-center gap-3">
          <span className="text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 transition-colors">
            {icon}
          </span>
          <span>{label}</span>
        </div>
        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>
      {isOpen && (
        <div className="ml-6 mt-1 space-y-0.5 border-l border-slate-100 dark:border-slate-800 pl-4">
          {children}
        </div>
      )}
    </div>
  );
};

export const Sidebar: React.FC = () => {
  return (
    <div className="w-64 h-screen bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 transition-colors duration-200">
      {/* Header / Logo */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center">
        <img src="/alchem_logo.png" alt="Alchem Industries Logo" className="h-8 w-auto" />
      </div>

      {/* Main Navigation */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1 scroll-smooth">
        <NavItem
          to={AppRoute.DASHBOARD}
          icon={<LayoutDashboard className="w-5 h-5" />}
          label="Dashboard"
        />

        <div className="my-4 pt-2">
          {/* Accounting */}
          <NavSection label="Accounting" icon={<BookOpen className="w-5 h-5" />} defaultOpen>
            <NavItem
              to={AppRoute.CHART_OF_ACCOUNTS}
              icon={<TreeDeciduous className="w-4 h-4" />}
              label="Chart of Accounts"
            />
            <NavItem
              to={AppRoute.GENERAL_LEDGER}
              icon={<Activity className="w-4 h-4" />}
              label="General Ledger"
            />
            <NavItem
              to="/accounting/vouchers"
              icon={<FileText className="w-4 h-4" />}
              label="Vouchers"
            />
            <NavItem
              to={AppRoute.FX_REVALUATION}
              icon={<Coins className="w-4 h-4" />}
              label="FX Revaluation"
            />
            <NavItem
              to="/accounting/posting-center"
              icon={<ServerCog className="w-4 h-4" />}
              label="Posting Center"
            />
            <NavItem
              to="/accounting/sales-credit-notes"
              icon={<RefreshCcw className="w-4 h-4" />}
              label="Sales Credit Note"
            />
          </NavSection>

          {/* AR Receivables */}
          <NavSection label="AR Receivables" icon={<DollarSign className="w-5 h-5" />} defaultOpen>
            <NavItem to={AppRoute.CUSTOMERS} icon={<Users className="w-4 h-4" />} label="Debtors" />
            <NavItem to={AppRoute.RECEIPTS} icon={<Receipt className="w-4 h-4" />} label="Receipts" />
            <NavItem to={AppRoute.AR_AGING} icon={<History className="w-4 h-4" />} label="AR Aging" />
          </NavSection>

          {/* Payables */}
          <NavSection label="Payables" icon={<ArrowDownLeft className="w-5 h-5" />} defaultOpen>
            <NavItem to={AppRoute.SUPPLIERS} icon={<Users className="w-4 h-4" />} label="Suppliers" />
            <NavItem
              to={AppRoute.SUPPLIER_PAYMENTS}
              icon={<CreditCard className="w-4 h-4" />}
              label="Supplier Payments"
            />
            <NavItem to={AppRoute.AP_AGING} icon={<History className="w-4 h-4" />} label="AP Aging" />
            <NavItem
              to="/payables/agent-invoices"
              icon={<Truck className="w-4 h-4" />}
              label="Agent Invoices"
            />
            <NavItem
              to="/payables/purchase-expenses"
              icon={<Receipt className="w-4 h-4" />}
              label="Importation/DMC Expense Payable"
            />
          </NavSection>

          {/* Expenses — Payroll lives here */}
          <NavSection label="Expenses" icon={<Banknote className="w-5 h-5" />} defaultOpen>
            <NavItem
              to="/expenses/sti-expenses"
              icon={<Receipt className="w-4 h-4" />}
              label="STI Expenses"
            />
            <NavItem
              to="/accounting/payroll"
              icon={<Users className="w-4 h-4" />}
              label="Payroll"
            />
            <NavItem
              to="/accounting/employee-expenses"
              icon={<DollarSign className="w-4 h-4" />}
              label="Employee Expenses"
            />
          </NavSection>

          {/* Reports */}
          <NavSection label="Reports" icon={<PieChart className="w-5 h-5" />} defaultOpen>
            <NavItem
              to={AppRoute.TRIAL_BALANCE}
              icon={<Activity className="w-4 h-4" />}
              label="Trial Balance"
            />
            <NavItem
              to={AppRoute.PROFIT_LOSS}
              icon={<FileText className="w-4 h-4" />}
              label="Profit & Loss"
            />
            <NavItem
              to={AppRoute.BALANCE_SHEET}
              icon={<BookOpen className="w-4 h-4" />}
              label="Balance Sheet"
            />
            <NavItem
              to={AppRoute.CASH_FLOW}
              icon={<Repeat className="w-4 h-4" />}
              label="Cash Flow Statement"
            />
          </NavSection>

          {/* Cashier */}
          <NavSection label="Cashier" icon={<Wallet className="w-4 h-4" />}>
            <NavItem
              to="/accounting/cashier/si-expenses"
              icon={<Receipt className="w-4 h-4" />}
              label="SI Expenses"
            />
            {/* <NavItem
              to="/accounting/cashier/cash-payroll"
              icon={<Users className="w-4 h-4" />}
              label="Cash Payroll"
            /> */}
            <NavItem
              to="/accounting/cashier/purchase-cash-expenses"
              icon={<Banknote className="w-4 h-4" />}
              label="Purchase Cash Expenses"
            />
            <NavItem
              to="/accounting/cashier/payment-history"
              icon={<CheckCircle2 className="w-4 h-4" />}
              label="Payment History"
            />
          </NavSection>
        </div>

        {/* System */}
        <div className="my-4 border-t border-slate-100 dark:border-slate-800 pt-4">
          <p className="px-4 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2">
            System
          </p>
          <NavItem
            to={AppRoute.AUDIT_TRAIL}
            icon={<ShieldCheck className="w-5 h-5" />}
            label="Audit Trail"
          />
          <NavItem
            to={AppRoute.SETTINGS}
            icon={<Settings className="w-5 h-5" />}
            label="Settings"
          />
        </div>
      </div>
    </div>
  );
};