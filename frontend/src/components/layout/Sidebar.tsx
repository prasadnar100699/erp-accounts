// frontend/src/components/layout/Sidebar.tsx
import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowDownLeft,
  BookOpen,
  PieChart,
  RefreshCcw,
  ShieldCheck,
  Settings,
  ChevronDown,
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
  Truck,
  ServerCog,
  Banknote,
  Ship,
  TrendingUp,
  Building2,
} from 'lucide-react';
import { AppRoute } from '@/types/types';

/* ───────────────────────── Navigation config ───────────────────────── */

interface NavLinkItem {
  to: string;
  icon: React.ReactNode;
  label: string;
}

interface NavSectionConfig {
  id: string;
  label: string;
  icon: React.ReactNode;
  items: NavLinkItem[];
}

const ic = 'w-3.5 h-3.5';
const sic = 'w-4 h-4';

const SECTIONS: NavSectionConfig[] = [
  {
    id: 'accounting',
    label: 'Accounting',
    icon: <BookOpen className={sic} />,
    items: [
      { to: AppRoute.CHART_OF_ACCOUNTS, icon: <TreeDeciduous className={ic} />, label: 'Chart of Accounts' },
      { to: AppRoute.GENERAL_LEDGER, icon: <Activity className={ic} />, label: 'General Ledger' },
      { to: '/accounting/vouchers', icon: <FileText className={ic} />, label: 'Vouchers' },
      { to: '/accounting/other-cash-received', icon: <Receipt className={ic} />, label: 'Other Cash Received Review' },
      { to: AppRoute.FX_REVALUATION, icon: <Coins className={ic} />, label: 'FX Revaluation' },
      { to: '/accounting/fixed-assets', icon: <Building2 className={ic} />, label: 'Fixed Assets' },
      { to: '/accounting/posting-center', icon: <ServerCog className={ic} />, label: 'Posting Center' },
    ],
  },
  {
    id: 'ar',
    label: 'AR Receivables',
    icon: <DollarSign className={sic} />,
    items: [
      // { to: AppRoute.CUSTOMERS, icon: <Users className={ic} />, label: 'Debtors' },
      { to: AppRoute.RECEIPTS, icon: <Receipt className={ic} />, label: 'Receipts' },
      { to: AppRoute.AR_AGING, icon: <History className={ic} />, label: 'AR Aging' },
      { to: '/accounting/sales-credit-notes', icon: <RefreshCcw className={ic} />, label: 'Sales Credit Note' },
    ],
  },
  {
    id: 'payables',
    label: 'Payables',
    icon: <ArrowDownLeft className={sic} />,
    items: [
      { to: '/payables/invoices', icon: <FileText className={ic} />, label: 'Purchase Invoices' },
      { to: AppRoute.SUPPLIER_PAYMENTS, icon: <CreditCard className={ic} />, label: 'Supplier Payments' },
      { to: AppRoute.SUPPLIER_LEDGER_PAGE, icon: <BookOpen className={ic} />, label: 'Supplier Ledger' },
      { to: AppRoute.AP_AGING, icon: <History className={ic} />, label: 'AP Aging' },
      { to: '/payables/agent-invoices', icon: <Truck className={ic} />, label: 'Agent Invoices' },
      { to: '/payables/purchase-expenses', icon: <Ship className={ic} />, label: 'Importation/DMC Expense' },
    ],
  },
  {
    id: 'expenses',
    label: 'Expenses',
    icon: <Banknote className={sic} />,
    items: [
      { to: '/expenses/sti-expenses', icon: <Receipt className={ic} />, label: 'Other Expenses' },
      { to: '/expenses/exoneration', icon: <FileText className={ic} />, label: 'Exoneration' },
      { to: '/accounting/employee-expenses', icon: <DollarSign className={ic} />, label: 'HRMS Expenses' },
    ],
  },
  {
    id: 'payroll',
    label: 'Payroll',
    icon: <Users className={sic} />,
    items: [
      { to: '/accounting/payroll', icon: <Users className={ic} />, label: 'Payroll' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: <PieChart className={sic} />,
    items: [
      { to: AppRoute.TRIAL_BALANCE, icon: <Activity className={ic} />, label: 'Trial Balance' },
      { to: AppRoute.PROFIT_LOSS, icon: <FileText className={ic} />, label: 'Profit & Loss' },
      { to: AppRoute.BALANCE_SHEET, icon: <BookOpen className={ic} />, label: 'Balance Sheet' },
      { to: AppRoute.CASH_FLOW, icon: <Repeat className={ic} />, label: 'Cash Flow Statement' },
      { to: '/reports/sales', icon: <TrendingUp className={ic} />, label: 'Cash Sales Report' },
      { to: '/reports/credit-sales', icon: <TrendingUp className={ic} />, label: 'Credit Sales Report' },
      { to: '/reports/expense-payments', icon: <Banknote className={ic} />, label: 'Expense & Payment Report' },
      { to: '/reports/foreign-currency-payments', icon: <Coins className={ic} />, label: 'Foreign Currency Payments' },
      { to: '/reports/payables-receivables', icon: <FileText className={ic} />, label: 'Payables & Receivables' },
      { to: '/reports/daily-cash', icon: <Banknote className={ic} />, label: 'Daily Cash Reports' },
    ],
  },
  {
    id: 'cashier',
    label: 'Cashier',
    icon: <Wallet className={sic} />,
    items: [
      { to: AppRoute.CASH_DESK, icon: <DollarSign className={ic} />, label: 'Cash Sales' },
      { to: AppRoute.CUSTOMER_RECEIPTS, icon: <Receipt className={ic} />, label: 'Client Receipts' },
      { to: '/cashier/cash-expenses', icon: <Banknote className={ic} />, label: 'All Cash Expense' },
      { to: '/cashier/other-cash-received', icon: <Receipt className={ic} />, label: 'Other Cash Received' },
      { to: '/cashier/handovers', icon: <Banknote className={ic} />, label: 'Cash Handover' },
      { to: '/cashier/sales-credit-note-cash', icon: <DollarSign className={ic} />, label: 'Sales Credit Note' },
      { to: '/cashier/daily-cash-reports', icon: <Banknote className={ic} />, label: 'Daily Cash Reports' },
      { to: '/cashier/client-sales-report', icon: <TrendingUp className={ic} />, label: 'Client Sales Report' },
      { to: AppRoute.STI_CASH, icon: <Wallet className={ic} />, label: 'STI Cash' },
      { to: '/cashier/cash-importation-expenses', icon: <Truck className={ic} />, label: 'Importation Cash' },
      { to: AppRoute.CASH_HISTORY, icon: <History className={ic} />, label: 'Cash History' },
    ],
  },
];

const SYSTEM_ITEMS: NavLinkItem[] = [
  { to: AppRoute.AUDIT_TRAIL, icon: <ShieldCheck className={sic} />, label: 'Audit Trail' },
  { to: AppRoute.SETTINGS, icon: <Settings className={sic} />, label: 'Settings' },
];

/** Section id whose items contain the current path (or null). */
const sectionForPath = (pathname: string): string | null => {
  const match = SECTIONS.find((s) =>
    s.items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`)),
  );
  return match ? match.id : null;
};

/* ───────────────────────── Building blocks ───────────────────────── */

interface NavItemProps extends NavLinkItem {
  nested?: boolean;
  end?: boolean;
}

const NavItem = ({ to, icon, label, nested = false, end = false }: NavItemProps) => (
  <NavLink
    to={to}
    end={end}
    title={label}
    className={({ isActive }) =>
      `flex items-center gap-2.5 rounded-md transition-colors text-[13px] leading-5
      ${nested ? 'px-2.5 py-1.5' : 'px-3 py-2'}
      ${
        isActive
          ? 'bg-[#2A4A97] text-white font-medium shadow-sm'
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100'
      }`
    }
  >
    <span className="shrink-0">{icon}</span>
    <span className="truncate">{label}</span>
  </NavLink>
);

interface NavSectionProps {
  section: NavSectionConfig;
  isOpen: boolean;
  hasActiveChild: boolean;
  onToggle: () => void;
}

const NavSection = ({ section, isOpen, hasActiveChild, onToggle }: NavSectionProps) => (
  <div>
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className={`flex items-center justify-between w-full px-3 py-2 text-[13px] font-semibold rounded-md transition-colors group
        ${
          hasActiveChild
            ? 'text-[#2A4A97] dark:text-blue-400'
            : 'text-slate-600 dark:text-slate-300'
        }
        hover:bg-slate-100 dark:hover:bg-slate-900`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <span
          className={`shrink-0 transition-colors ${
            hasActiveChild
              ? 'text-[#2A4A97] dark:text-blue-400'
              : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'
          }`}
        >
          {section.icon}
        </span>
        <span className="truncate">{section.label}</span>
      </span>
      <ChevronDown
        className={`w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
          isOpen ? 'rotate-180' : ''
        }`}
      />
    </button>

    {isOpen && (
      <div className="ml-[18px] mt-0.5 mb-1 space-y-0.5 border-l border-slate-200 dark:border-slate-800 pl-2.5">
        {section.items.map((item) => (
          <NavItem key={item.to} {...item} nested />
        ))}
      </div>
    )}
  </div>
);

/* ───────────────────────── Sidebar ───────────────────────── */

interface SidebarProps {
  /** Hide the sidebar completely (driven by the header hamburger). */
  collapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed = false }) => {
  const { pathname } = useLocation();

  // Closed by default. Only the section containing the current page opens,
  // and only one section is open at a time.
  const [openSection, setOpenSection] = useState<string | null>(() =>
    sectionForPath(pathname),
  );

  // Keep the section of the current page open when navigating (e.g. via links).
  useEffect(() => {
    const active = sectionForPath(pathname);
    if (active) setOpenSection(active);
  }, [pathname]);

  const activeSectionId = sectionForPath(pathname);

  return (
    <aside
      className={`h-screen font-sans bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 overflow-hidden transition-all duration-200 ${
        collapsed ? 'w-0 border-r-0' : 'w-56'
      }`}
      aria-hidden={collapsed}
    >
      <div className="w-56 h-full flex flex-col">
        {/* Logo */}
        <div className="h-[58px] px-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center shrink-0">
          <img
            src="/alchem_logo.png"
            alt="Alchem Industries Logo"
            className="h-7 w-auto"
          />
        </div>

        {/* Navigation (scrolls independently; System block stays pinned below) */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-0.5 scroll-smooth">
          <NavItem
            to={AppRoute.DASHBOARD}
            icon={<LayoutDashboard className={sic} />}
            label="Dashboard"
            end
          />

          {SECTIONS.map((section) => (
            <NavSection
              key={section.id}
              section={section}
              isOpen={openSection === section.id}
              hasActiveChild={activeSectionId === section.id}
              onToggle={() =>
                setOpenSection((prev) => (prev === section.id ? null : section.id))
              }
            />
          ))}
        </nav>

        {/* System (always visible, never pushed off-screen) */}
        <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 px-2.5 py-2.5 space-y-0.5">
          <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
            System
          </p>
          {SYSTEM_ITEMS.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
        </div>
      </div>
    </aside>
  );
};
