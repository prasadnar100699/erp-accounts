// frontend/components/Sidebar.tsx
import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowUpRight,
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
  LogOut,
  Repeat,
  DollarSign,
  Users,
  CheckCircle2,
} from 'lucide-react';
import { AppRoute } from '@/types/types';
import { useAuth } from '@/context/AuthContext';

const getInitials = (name: string) => {
  return name
    .split(/[\s@.]+/)
    .filter(part => part.length > 0)
    .slice(0, 2)
    .map(part => part[0].toUpperCase())
    .join('');
};

const formatRole = (role: string) => {
  return role
    .replace('ROLE_', '')
    .toLowerCase()
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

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
      ${isActive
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
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="w-64 h-screen bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 transition-colors duration-200">
      {/* Header / Logo */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center">
        <img src="/alchem_logo.png" alt="Alchem Industries Logo" className="h-8 w-auto" />
      </div>

      {/* Main Navigation */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1 scroll-smooth">
        <NavItem to={AppRoute.DASHBOARD} icon={<LayoutDashboard className="w-5 h-5" />} label="Dashboard" />

        <div className="my-4 pt-2">
          <NavSection label="Accounting" icon={<BookOpen className="w-5 h-5" />} defaultOpen>
            <NavItem to={AppRoute.CHART_OF_ACCOUNTS} icon={<TreeDeciduous className="w-4 h-4" />} label="Chart of Accounts" />
            <NavItem to={AppRoute.GENERAL_LEDGER}    icon={<Activity className="w-4 h-4" />}       label="General Ledger" />
            <NavItem to={AppRoute.JOURNAL_ENTRIES}    icon={<FileText className="w-4 h-4" />}      label="Journal Entries" />
            <NavItem to={AppRoute.FX_REVALUATION}     icon={<Coins className="w-4 h-4" />}         label="FX Revaluation" />
            <NavItem to={AppRoute.ACCOUNTING_EVENTS} icon={<Settings className="w-4 h-4" />} label="Event Configuration" />
            {/* <NavItem to={AppRoute.ACCOUNTING_EVENT_MAPPINGS} icon={<FileText className="w-4 h-4" />} label="Event Mappings" /> */}
          </NavSection>

          <NavSection label="AR Receivables" icon={<DollarSign className="w-5 h-5" />} defaultOpen>
            <NavItem to={AppRoute.AR_DEMO_CUSTOMERS}  icon={<Users className="w-4 h-4" />}        label="Debtors" />
            <NavItem to={AppRoute.RECEIPTS}           icon={<Receipt className="w-4 h-4" />}      label="Receipts" />
            <NavItem to={AppRoute.AR_DEMO_LEDGER}     icon={<FileText className="w-4 h-4" />}     label="Debtor Ledger" />
            <NavItem to={AppRoute.AR_DEMO_AGING}      icon={<History className="w-4 h-4" />}     label="Aging Analysis" />
          </NavSection>

          <NavSection label="Payables" icon={<ArrowDownLeft className="w-5 h-5" />} defaultOpen>
            <NavItem
              to={AppRoute.SUPPLIERS}
              icon={<Users className="w-4 h-4" />}
              label="Suppliers"
            />
            <NavItem
              to={AppRoute.SUPPLIER_PAYMENTS}
              icon={<CreditCard className="w-4 h-4" />}
              label="Supplier Payments"
            />
            <NavItem
              to={AppRoute.SUPPLIER_LEDGER_PAGE}
              icon={<FileText className="w-4 h-4" />}
              label="Supplier Ledger"
            />
            <NavItem
              to={AppRoute.AP_AGING}
              icon={<History className="w-4 h-4" />}
              label="AP Aging"
            />
          </NavSection>

          <NavSection label="Expenses" icon={<Wallet className="w-5 h-5" />}>
            <NavItem to={AppRoute.EXPENSE_CLAIMS}   icon={<FileText className="w-4 h-4" />}    label="Expense Claims" />
            <NavItem to={AppRoute.MANUAL_EXPENSES}  icon={<CreditCard className="w-4 h-4" />}  label="Manual Expenses" />
          </NavSection>

          <NavSection label="Reports" icon={<PieChart className="w-5 h-5" />}>
            <NavItem to={AppRoute.TRIAL_BALANCE} icon={<Activity className="w-4 h-4" />} label="Trial Balance" />
            <NavItem to={AppRoute.PROFIT_LOSS}   icon={<FileText className="w-4 h-4" />} label="Profit & Loss" />
            <NavItem to={AppRoute.BALANCE_SHEET} icon={<FileText className="w-4 h-4" />} label="Balance Sheet" />
            <NavItem to={AppRoute.CASH_FLOW}     icon={<Repeat className="w-4 h-4" />}   label="Cash Flow" />
          </NavSection>

          <NavSection label="Integrations" icon={<RefreshCcw className="w-5 h-5" />}>
            <NavItem to={AppRoute.SYNC_SALES}    icon={<ArrowUpRight className="w-4 h-4" />} label="Sync Sales" />
            <NavItem to={AppRoute.SYNC_PURCHASE} icon={<ArrowDownLeft className="w-4 h-4" />} label="Sync Purchase" />
            <NavItem to={AppRoute.SYNC_LOGS}     icon={<History className="w-4 h-4" />}     label="Sync Logs" />
          </NavSection>

          <NavSection label="Approval Request" icon={<CheckCircle2 className="w-5 h-5" />}>
            <NavItem to={AppRoute.SUPPLIERS_PAYMENT_REQUEST} icon={<DollarSign className="w-4 h-4" />} label="Suppliers Payment Request" />
            <NavItem to={AppRoute.EXPENSE_PAYMENT_REQUEST} icon={<Wallet className="w-4 h-4" />} label="Expense Payment Request" />
            <NavItem to={AppRoute.EMPLOYEE_PAYMENT_REQUEST} icon={<Users className="w-4 h-4" />} label="Employee Payment Request" />
          </NavSection>
        </div>

        {/* System Section */}
        <div className="my-4 border-t border-slate-100 dark:border-slate-800 pt-4">
          <p className="px-4 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2">
            System
          </p>
          <NavItem to={AppRoute.AUDIT_TRAIL} icon={<ShieldCheck className="w-5 h-5" />} label="Audit Trail" />
          <NavItem to={AppRoute.SETTINGS}    icon={<Settings className="w-5 h-5" />}    label="Settings" />
        </div>
      </div>

      {/* User Profile & Logout */}
      <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
        {user ? (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-sm font-bold text-blue-600 dark:text-blue-400">
                {getInitials(user.username || user.email || 'U')}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 leading-none truncate max-w-32">
                  {user.username || user.email}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {user.roles?.[0] ? formatRole(user.roles[0]) : 'User'}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="text-slate-400 hover:text-red-600 dark:hover:text-red-500 transition-colors p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="text-center text-sm text-slate-500 dark:text-slate-400">Not logged in</div>
        )}
      </div>
    </div>
  );
};