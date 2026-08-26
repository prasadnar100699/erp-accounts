// frontend/src/features/general-ledger/GeneralLedger.tsx
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FileText,
  Printer,
  Download,
  RefreshCw,
  Lock,
  Menu,
  X,
  Search,
  CalendarRange,
  Landmark,
  Wallet,
  TrendingUp,
  TrendingDown,
  Scale,
} from 'lucide-react';
import dayjs from 'dayjs';
import VoucherDetailModal from './voucher-drilldown/components/VoucherDetailModal';
import { DatePicker, Select } from 'antd';
import api from '@/lib/api';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

/* ════════════════════════════════════════════════════════════════════════
   TYPES
   ════════════════════════════════════════════════════════════════════════ */

interface Account {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  account_type: string;
  is_group: boolean;
  currency?: string | null;
  is_active: boolean;
  is_locked: boolean;
  parent_id: number | null;
  children?: Account[];
}

interface SelectedAccount {
  id: number;
  code: string;
  name: string;
  currency?: string | null;
  account_type: string;
  normal_balance?: string | null;
}

interface LedgerEntry {
  posting_date?: string;
  particulars: string;
  voucher_type?: string;
  voucher_no?: string;
  journal_id?: number;
  debit: number;
  credit: number;
  balance?: number;
  narration?: string;
}

interface LedgerSummary {
  opening_balance: number;
  opening_balance_type: 'DR' | 'CR';
  closing_balance: number;
  closing_balance_type: 'DR' | 'CR';
}

interface FilterState {
  from: string | undefined;
  to: string | undefined;
  period: string;
  voucherTypes: string[];
  search: string;
  minAmount: number | undefined;
  maxAmount: number | undefined;
  narration: string;
}

interface LedgerApiResponse {
  entries: LedgerEntry[];
  opening_balance: number;
  opening_balance_type: 'DR' | 'CR';
  closing_balance: number;
  closing_balance_type: 'DR' | 'CR';
  account_code: string;
  account_name: string;
  currency: string;
  account_type: string;
  normal_balance: string;
}

interface ColPrefs {
  showDebit: boolean;
  showCredit: boolean;
  showBalance: boolean;
  widths: { debit: number; credit: number; balance: number };
}

/* ════════════════════════════════════════════════════════════════════════
   CONSTANTS
   ════════════════════════════════════════════════════════════════════════ */

const SIDEBAR_KEY = 'gl_sidebar_width';
const COLS_KEY = 'gl_col_prefs';

const DEFAULT_FILTERS: FilterState = {
  from: undefined,
  to: undefined,
  period: 'current_fiscal',
  voucherTypes: [],
  search: '',
  minAmount: undefined,
  maxAmount: undefined,
  narration: '',
};

const DEFAULT_COL_PREFS: ColPrefs = {
  showDebit: true,
  showCredit: true,
  showBalance: true,
  widths: { debit: 90, credit: 90, balance: 100 },
};

const VOUCHER_TYPE_OPTIONS = [
  { label: 'Bank Receipt', value: 'BANK_RECEIPT' },
  { label: 'Cash Receipt', value: 'CASH_RECEIPT' },
  { label: 'Bank Payment', value: 'BANK_PAYMENT' },
  { label: 'Cash Payment', value: 'CASH_PAYMENT' },
  { label: 'Contra', value: 'CONTRA' },
  { label: 'Journal', value: 'JOURNAL' },
  { label: 'Sales', value: 'SALES' },
  { label: 'Purchase', value: 'PURCHASE' },
];

/* ════════════════════════════════════════════════════════════════════════
   HELPERS
   ════════════════════════════════════════════════════════════════════════ */

const filterAccounts = (nodes: Account[], q: string): Account[] => {
  if (!q) return nodes;
  const query = q.toLowerCase();

  const filterNode = (node: Account): Account | null => {
    const match =
      node.name.toLowerCase().includes(query) ||
      node.code.toLowerCase().includes(query);
    const children = node.children
      ?.map(filterNode)
      .filter(Boolean) as Account[] | undefined;
    if (match || (children && children.length > 0)) {
      return { ...node, children };
    }
    return null;
  };

  return nodes.map(filterNode).filter(Boolean) as Account[];
};

/* ── Account-type → icon map ─────────────────────────────────────────── */
const getAccountTypeStyle = (
  accountType: string,
): { icon: React.ElementType; color: string; bg: string } => {
  const t = accountType?.toUpperCase();
  if (t === 'ASSET')
    return { icon: Landmark, color: 'text-blue-600', bg: 'bg-blue-50' };
  if (t === 'LIABILITY')
    return { icon: Scale, color: 'text-red-600', bg: 'bg-red-50' };
  if (t === 'EQUITY')
    return { icon: Wallet, color: 'text-emerald-600', bg: 'bg-emerald-50' };
  if (t === 'INCOME')
    return { icon: TrendingUp, color: 'text-green-600', bg: 'bg-green-50' };
  if (t === 'EXPENSE')
    return {
      icon: TrendingDown,
      color: 'text-orange-600',
      bg: 'bg-orange-50',
    };
  return { icon: FileText, color: 'text-slate-500', bg: 'bg-slate-100' };
};

/* ── Print stylesheet ─────────────────────────────────────────────────── */
const PRINT_STYLE = `
@media print {
  body * { visibility: hidden !important; }
  #gl-print-region, #gl-print-region * { visibility: visible !important; }
  #gl-print-region {
    display: block !important;
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    background: #fff !important;
    padding: 24px 32px !important;
    box-sizing: border-box !important;
    overflow: visible !important;
  }
  .print-header { display: flex !important; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; padding-bottom: 10px; border-bottom: 2px solid #1e293b; }
  .print-header-left h1 { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0 0 2px 0; }
  .print-header-left p { font-size: 10px; color: #64748b; margin: 0; }
  .print-header-right { text-align: right; font-size: 10px; color: #64748b; }
  .print-table { width: 100%; border-collapse: collapse; font-size: 10px; }
  .print-table thead tr { background: #1e293b !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-table thead th { color: #fff !important; padding: 6px 10px; text-align: left; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
  .print-table thead th.text-right { text-align: right; }
  .print-table tbody tr { border-bottom: 1px solid #e2e8f0; }
  .print-table tbody tr:nth-child(even) { background: #f8fafc !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-table tbody td { padding: 5px 10px; color: #1e293b; }
  .print-table tbody td.text-right { text-align: right; font-family: monospace; }
  .print-table tbody td.text-blue { color: #1d4ed8; }
  .print-table tbody td.text-green { color: #059669; font-weight: 600; }
  .print-table tbody td.text-red { color: #dc2626; font-weight: 600; }
  .print-table tbody td .narration { font-size: 9px; color: #94a3b8; font-style: italic; display: block; margin-top: 1px; }
  .print-footer { margin-top: 12px; padding: 8px 12px; background: #1e293b !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; border-radius: 4px; display: flex; justify-content: space-between; align-items: center; }
  .print-footer .pf-label { font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; font-weight: 700; }
  .print-footer .pf-value { font-size: 11px; font-family: monospace; font-weight: 700; color: #e2e8f0; }
  .print-footer .pf-value.green { color: #34d399; }
  .print-footer .pf-value.red { color: #f87171; }
  .print-footer .pf-cell { text-align: right; }
  @page { margin: 12mm 10mm; size: A4 landscape; }
}
`;

function injectPrintStyle() {
  if (document.getElementById('gl-print-style')) return;
  const s = document.createElement('style');
  s.id = 'gl-print-style';
  s.innerHTML = PRINT_STYLE;
  document.head.appendChild(s);
}

/* ── Excel export ─────────────────────────────────────────────────────── */
function exportLedgerToExcel(
  account: SelectedAccount,
  openingBalance: number,
  rows: LedgerEntry[],
  totals: { totalDebit: number; totalCredit: number; closing: number },
) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const fmt = (n: number) =>
    n
      ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })
      : '';

  const headerCells = [
    'Date',
    'Particulars',
    'Voucher Type',
    'Voucher No',
    'Debit',
    'Credit',
    'Balance',
  ]
    .map(
      (h) =>
        `<th style="background:#1e293b;color:#fff;padding:6px;">${h}</th>`,
    )
    .join('');

  const bodyRows = rows
    .map(
      (e) => `<tr>
        <td>${e.posting_date ? new Date(e.posting_date).toLocaleDateString('en-IN') : ''}</td>
        <td>${esc(e.particulars)}</td>
        <td>${esc(e.voucher_type)}</td>
        <td>${esc(e.voucher_no)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.debit)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.credit)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.balance ?? 0)}</td>
      </tr>`,
    )
    .join('');

  const summaryRow = `<tr style="background:#1e293b;color:#fff;font-weight:bold;">
    <td colspan="4">Period Summary</td>
    <td>${fmt(totals.totalDebit)}</td>
    <td>${fmt(totals.totalCredit)}</td>
    <td>${fmt(totals.closing)}</td>
  </tr>`;

  const html = `
    <html><head><meta charset="UTF-8"></head><body>
    <h3>${esc(account.code)} — ${esc(account.name)} (General Ledger)</h3>
    <p>Opening Balance: ${fmt(openingBalance)}</p>
    <table border="1" cellspacing="0" cellpadding="4">
      <thead><tr>${headerCells}</tr></thead>
      <tbody>${bodyRows}${summaryRow}</tbody>
    </table>
    </body></html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GL_${account.code}_${dayjs().format('YYYYMMDD_HHmm')}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ════════════════════════════════════════════════════════════════════════
   ACCOUNT NODE  (moved outside main component — FIX Bug 7)
   ════════════════════════════════════════════════════════════════════════ */
const AccountNode: React.FC<{
  account: Account;
  level: number;
  onRequestOpen: (account: Account) => void;
  activeAccountId?: number | null;
}> = React.memo(({ account, level, onRequestOpen, activeAccountId }) => {
  const [isOpen, setIsOpen] = useState(level < 2);
  const paddingLeft = level * 14;
  const isActive = !account.is_group && activeAccountId === account.id;

  return (
    <div>
      <div
        className={[
          'group flex items-center py-1 px-2 cursor-pointer transition-colors text-[11px] border-b border-slate-100 last:border-none',
          account.is_group
            ? 'font-semibold text-slate-800 hover:bg-slate-50'
            : 'text-slate-700 hover:bg-blue-50/70',
          isActive ? 'bg-blue-50 border-l-2 border-l-blue-600' : '',
          !account.is_active ? 'opacity-50 line-through' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ paddingLeft: `${paddingLeft + 8}px` }}
        onClick={() => {
          if (!account.is_group) onRequestOpen(account);
          else setIsOpen((v) => !v);
        }}
      >
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          {account.is_group ? (
            <>
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              )}
              <Folder className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
            </>
          ) : (
            <span className="w-4 h-4 rounded flex items-center justify-center flex-shrink-0 bg-slate-100">
              <FileText className="w-2.5 h-2.5 text-slate-500" />
            </span>
          )}
          <span className="font-mono text-[10px] text-slate-400 w-12 flex-shrink-0">
            {account.code}
          </span>
          <span className="truncate flex-1">{account.name}</span>
          {account.currency && account.currency !== 'INR' && (
            <span className="text-[9px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-full flex-shrink-0">
              {account.currency}
            </span>
          )}
          {account.is_locked && (
            <Lock
              className="w-3 h-3 text-red-400 flex-shrink-0"
              aria-label="Locked account"
              role="img"
            />
          )}
        </div>
      </div>

      {isOpen &&
        account.children?.map((child) => (
          <AccountNode
            key={child.id}
            account={child}
            level={level + 1}
            onRequestOpen={onRequestOpen}
            activeAccountId={activeAccountId}
          />
        ))}
    </div>
  );
});
AccountNode.displayName = 'AccountNode';

/* ════════════════════════════════════════════════════════════════════════
   LEDGER ROW  (moved outside main component — FIX Bug 7)
   ════════════════════════════════════════════════════════════════════════ */
interface LedgerRowProps {
  entry: LedgerEntry;
  colPrefs: ColPrefs;
  onOpenVoucher: (journalId: number) => void;
}

const LedgerRow: React.FC<LedgerRowProps> = React.memo(
  ({ entry, colPrefs, onOpenVoucher }) => { 
    const isNegative = entry.balance !== undefined && Number(entry.balance) < 0;

    return (
      <tr className="odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/60 transition-colors text-[11px] h-8 leading-snug">
        <td className="px-3 py-1 text-slate-600 font-mono whitespace-nowrap">
          {entry.posting_date
            ? new Date(entry.posting_date).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
              })
            : '-'}
        </td>
        <td className="px-3 py-1 text-slate-900 max-w-[220px] min-w-[120px]">
          <div className="font-medium truncate">{entry.particulars || '-'}</div>
          {entry.narration && (
            <div className="text-[10px] text-slate-400 italic truncate mt-0.5">
              {entry.narration}
            </div>
          )}
        </td>
        <td className="px-3 py-1 whitespace-nowrap text-slate-700 font-medium">
          {entry.voucher_type || '-'}
        </td>
        <td className="px-3 py-1 text-slate-700 font-mono whitespace-nowrap">
          {entry.voucher_no ? (
            <button
              type="button"
              onClick={() => entry.journal_id && onOpenVoucher(entry.journal_id)}
              className="hover:underline text-blue-700 font-medium"
            >
              {entry.voucher_no}
            </button>
          ) : ( '-' )}
        </td>
        {colPrefs.showDebit && (
          <td
            style={{
              width: colPrefs.widths.debit,
              minWidth: colPrefs.widths.debit,
            }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-slate-700"
          >
            {Number(entry.debit) > 0
              ? Number(entry.debit).toLocaleString('en-IN')
              : '—'}
          </td>
        )}
        {colPrefs.showCredit && (
          <td
            style={{
              width: colPrefs.widths.credit,
              minWidth: colPrefs.widths.credit,
            }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-slate-700"
          >
            {Number(entry.credit) > 0
              ? Number(entry.credit).toLocaleString('en-IN')
              : '—'}
          </td>
        )}
        {colPrefs.showBalance && (
          <td
            style={{
              width: colPrefs.widths.balance,
              minWidth: colPrefs.widths.balance,
            }}
            className={`px-3 py-1 text-right font-semibold whitespace-nowrap ${
              isNegative ? 'text-red-600' : 'text-emerald-700'
            } text-[11px]`}
          >
            {entry.balance
              ? Number(entry.balance).toLocaleString('en-IN')
              : '0.00'}
          </td>
        )}
      </tr>
    );
  },
);
LedgerRow.displayName = 'LedgerRow';

/* ════════════════════════════════════════════════════════════════════════
   OPEN LEDGER DIALOG
   ════════════════════════════════════════════════════════════════════════ */

interface OpenLedgerDialogProps {
  account: Account | null;
  fiscalPeriodLabel: string;
  defaultFrom: string;
  defaultTo: string;
  onCancel: () => void;
  onConfirm: (from: string, to: string) => void;
}

const OpenLedgerDialog: React.FC<OpenLedgerDialogProps> = ({
  account,
  fiscalPeriodLabel,
  defaultFrom,
  defaultTo,
  onCancel,
  onConfirm,
}) => {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);

  // Reset dates whenever a new account is staged or fiscal period changes
  useEffect(() => {
    setFrom(defaultFrom);
    setTo(defaultTo);
  }, [defaultFrom, defaultTo, account?.id]);

  // Keyboard: Escape → cancel
  useEffect(() => {
    if (!account) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [account, onCancel]);

  if (!account) return null;

  const typeStyle = getAccountTypeStyle(account.account_type);
  const TypeIcon = typeStyle.icon;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-ledger-title"
    >
      <div className="w-full max-w-md bg-white rounded-lg shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center gap-2">
          <span
            className={`w-7 h-7 rounded flex items-center justify-center flex-shrink-0 ${typeStyle.bg}`}
          >
            <TypeIcon className={`w-4 h-4 ${typeStyle.color}`} />
          </span>
          <h2
            id="open-ledger-title"
            className="text-sm font-bold text-slate-800"
          >
            Open Ledger
          </h2>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Account
            </div>
            <div className="text-sm font-semibold text-slate-900">
              <span className="font-mono text-slate-500 mr-1.5">
                {account.code}
              </span>
              {account.name}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Fiscal Period
            </div>
            <div className="text-sm text-slate-700">{fiscalPeriodLabel}</div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                From Date
              </label>
              <DatePicker
                value={from ? dayjs(from) : null}
                onChange={(date) => setFrom(date ? date.format('YYYY-MM-DD') : '')}
                format="DD-MMM-YYYY"
                className="w-full"
                allowClear={false}
                disabledDate={(current) => !!current && current.isAfter(dayjs(), 'day')}
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                To Date
              </label>
              <DatePicker
                value={to ? dayjs(to) : null}
                onChange={(date) => setTo(date ? date.format('YYYY-MM-DD') : '')}
                format="DD-MMM-YYYY"
                className="w-full"
                allowClear={false}
                disabledDate={(current) => !!current && current.isAfter(dayjs(), 'day')}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t bg-slate-50 flex items-center justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(from, to)}
            autoFocus
            className="px-4 py-1.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded shadow-sm transition-colors"
          >
            Open Ledger
          </button>
        </div>
      </div>
    </div>
  );
};

/* ════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ════════════════════════════════════════════════════════════════════════ */

export const GeneralLedger: React.FC = () => {
  /* ── Tree state ─────────────────────────────────────────────────────── */
  const [drilldownJournalId, setDrilldownJournalId] = useState<number | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [filteredAccounts, setFilteredAccounts] = useState<Account[]>([]);
  const [loadingTree, setLoadingTree] = useState(true);

  /* ── Ledger state ───────────────────────────────────────────────────── */
  // rawEntries = exactly what the API returned for the current date range.
  // Voucher type / search are NOT sent to the API — they are applied
  // client-side via the `filteredEntries` memo below.
  const [rawEntries, setRawEntries] = useState<LedgerEntry[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<LedgerSummary>({
    opening_balance: 0,
    opening_balance_type: 'DR',
    closing_balance: 0,
    closing_balance_type: 'DR',
  });
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] =
    useState<SelectedAccount | null>(null);

  /* ── Dialog state ───────────────────────────────────────────────────── */
  const [pendingAccount, setPendingAccount] = useState<Account | null>(null);

  /* ── UI state ───────────────────────────────────────────────────────── */
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  /* ── Filters ────────────────────────────────────────────────────────── */
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);

  /* ── Column prefs ───────────────────────────────────────────────────── */
  const [colPrefs, setColPrefs] = useState<ColPrefs>(() => {
    try {
      const v = localStorage.getItem(COLS_KEY);
      return v ? (JSON.parse(v) as ColPrefs) : DEFAULT_COL_PREFS;
    } catch {
      return DEFAULT_COL_PREFS;
    }
  });

  /* ── Sidebar width ──────────────────────────────────────────────────── */
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const v = localStorage.getItem(SIDEBAR_KEY);
    return v ? Number(v) : 320;
  });
  const sidebarWidthRef = useRef(sidebarWidth);
  useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  const colPrefsRef = useRef(colPrefs);
  useEffect(() => {
    colPrefsRef.current = colPrefs;
    localStorage.setItem(COLS_KEY, JSON.stringify(colPrefs));
  }, [colPrefs]);

  /* ── Fiscal period ──────────────────────────────────────────────────── */
  const { currentFiscalPeriod } = useFiscalPeriod();
  const previousFiscalPeriodId = useRef<number | null>(null);

  /* ── Layout refs ────────────────────────────────────────────────────── */
  const mainRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const [footerPos, setFooterPos] = useState<{
    left: number;
    width: number;
    height: number;
  }>({
    left: 0,
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: 64,
  });

  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true),
  );

  /* ── Current values as refs for window focus handler ──────────────── */
  const selectedAccountRef = useRef(selectedAccount);
  const filtersRef = useRef(filters);
  useEffect(() => {
    selectedAccountRef.current = selectedAccount;
  }, [selectedAccount]);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  /* ════ Effects ══════════════════════════════════════════════════════════ */

  useEffect(() => {
    injectPrintStyle();
  }, []);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const updateFooter = () => {
      const main = mainRef.current;
      const footer = footerRef.current;
      if (!main) {
        const left = isDesktop ? sidebarWidth : 0;
        setFooterPos({
          left,
          width: window.innerWidth - left,
          height: footer?.offsetHeight ?? 64,
        });
        return;
      }
      const rect = main.getBoundingClientRect();
      setFooterPos({
        left: rect.left,
        width: rect.width,
        height: footer?.offsetHeight ?? 64,
      });
    };
    updateFooter();
    window.addEventListener('resize', updateFooter);
    return () => window.removeEventListener('resize', updateFooter);
  }, [isDesktop, sidebarWidth]);

  /* ── Fetch COA tree ─────────────────────────────────────────────────── */
  useEffect(() => {
    const fetchCOA = async () => {
      try {
        const response = await api.get<Account[]>('/accounting/coa/tree');
        setAccounts(response.data);
        setFilteredAccounts(response.data);
      } catch (err) {
        console.error('Failed to load COA:', err);
        setError('Failed to load Chart of Accounts');
      } finally {
        setLoadingTree(false);
      }
    };
    fetchCOA();
  }, []);

  /* ── Filter tree on search ──────────────────────────────────────────── */
  useEffect(() => {
    if (!searchMode || !searchQuery) {
      setFilteredAccounts(accounts);
      return;
    }
    setFilteredAccounts(filterAccounts(accounts, searchQuery));
  }, [searchQuery, searchMode, accounts]);

  /* ── Window focus: silent background refresh ────────────────────────── */
  useEffect(() => {
    const handleWindowFocus = () => {
      const acc = selectedAccountRef.current;
      const f = filtersRef.current;
      if (acc) loadLedger(acc.id, f);
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally empty — reads via refs

  /* ════ Core API call ════════════════════════════════════════════════════
     Only the date range (and fiscal period) is ever sent to the backend.
     voucherTypes / search / minAmount / maxAmount / narration are
     deliberately NOT included in `params` — they are pure client-side
     filters applied to `rawEntries` via the `filteredEntries` memo.
     ════════════════════════════════════════════════════════════════════════ */

  const loadLedger = useCallback(
    async (accountId: number, currentFilters: FilterState) => {
      setLoadingLedger(true);
      setError(null);
      setRawEntries([]);

      try {
        const params: Record<string, unknown> = {
          from: currentFilters.from,
          to: currentFilters.to,
        };

        if (currentFiscalPeriod?.id) {
          params.fiscal_period_id = currentFiscalPeriod.id;
        }

        const hasDateRange = !!(currentFilters.from || currentFilters.to);
        if (!hasDateRange) {
          params.period = currentFilters.period || 'current_fiscal';
        }

        const response = await api.get<LedgerApiResponse>(
          `/general-ledger/${accountId}`,
          { params },
        );

        const data = response.data;
        console.log(
          'API Response Entries:',
          data.entries?.map(x => ({
            voucher: x.voucher_no,
            type: x.voucher_type,
            journal: x.journal_id,
          })),
        );
        setRawEntries(data.entries ?? []);
        setLedgerSummary({
          opening_balance: data.opening_balance ?? 0,
          opening_balance_type: data.opening_balance_type ?? 'DR',
          closing_balance: data.closing_balance ?? 0,
          closing_balance_type: data.closing_balance_type ?? 'DR',
        });
        setSelectedAccount({
          id: accountId,
          code: data.account_code || 'N/A',
          name: data.account_name || 'Unknown',
          currency: data.currency || 'INR',
          account_type: data.account_type || 'Unknown',
          normal_balance: data.normal_balance || 'DEBIT',
        });
      } catch (err: unknown) {
        const axiosErr = err as {
          response?: { status?: number };
          message?: string;
        };
        console.error('Ledger error:', err);
        setError(
          axiosErr.response?.status === 404
            ? 'Account not found'
            : 'Failed to load ledger data',
        );
      } finally {
        setLoadingLedger(false);
        if (window.innerWidth < 1024) setSidebarOpen(false);
      }
    },
    [currentFiscalPeriod], // only re-create when fiscal period changes
  );

  /* ── Reload when fiscal period changes ─────────────────────────────── */
  useEffect(() => {
    if (!currentFiscalPeriod) return;
    if (previousFiscalPeriodId.current === currentFiscalPeriod.id) return;
    previousFiscalPeriodId.current = currentFiscalPeriod.id;

    if (selectedAccount) {
      loadLedger(selectedAccount.id, filtersRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFiscalPeriod, selectedAccount?.id]); // intentional: only id, not full object

  /* ════ Dialog handlers ══════════════════════════════════════════════════ */

  const handleRequestOpenLedger = useCallback((account: Account) => {
    setPendingAccount(account);
  }, []);

  const handleCancelOpenLedger = useCallback(() => {
    setPendingAccount(null);
  }, []);

  const handleConfirmOpenLedger = useCallback(
    (from: string, to: string) => {
      if (!pendingAccount) return;
      setFilters((prev) => {
        const newFilters: FilterState = {
          ...prev,
          from: from || undefined,
          to: to || undefined,
        };
        loadLedger(pendingAccount.id, newFilters);
        return newFilters;
      });
      setPendingAccount(null);
    },
    [pendingAccount, loadLedger],
  );

  /* ════ Filter actions ═══════════════════════════════════════════════════
     Only date-range changes ("Apply" button) trigger an API refetch.
     Voucher type / search update `filters` directly and are picked up
     instantly by the `filteredEntries` memo — no network call involved.
     ════════════════════════════════════════════════════════════════════════ */

  const applyFilters = useCallback(
    (extra: Partial<FilterState> = {}) => {
      if (!selectedAccount) return;
      setFilters((prev) => {
        const merged: FilterState = { ...prev, ...extra };
        loadLedger(selectedAccount.id, merged);
        return merged;
      });
    },
    [selectedAccount, loadLedger],
  );

  const clearAllFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    if (selectedAccount) loadLedger(selectedAccount.id, DEFAULT_FILTERS);
  }, [selectedAccount, loadLedger]);

  const handleRefresh = useCallback(() => {
    if (selectedAccount) loadLedger(selectedAccount.id, filtersRef.current);
  }, [selectedAccount, loadLedger]);

  /* ════ Resize handlers ══════════════════════════════════════════════════ */

  const onStartResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidthRef.current;

    const onMove = (ev: MouseEvent) => {
      const w = Math.max(240, Math.min(600, startWidth + (ev.clientX - startX)));
      setSidebarWidth(w);
      sidebarWidthRef.current = w;
    };
    const onUp = () => {
      localStorage.setItem(SIDEBAR_KEY, String(sidebarWidthRef.current));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, []);

  const onStartColResize = useCallback(
    (colKey: keyof ColPrefs['widths']) => (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = colPrefsRef.current.widths[colKey];

      const onMove = (ev: MouseEvent) => {
        const w = Math.max(60, startWidth + (ev.clientX - startX));
        setColPrefs((p) => ({
          ...p,
          widths: { ...p.widths, [colKey]: w },
        }));
      };
      const onUp = () => {
        localStorage.setItem(COLS_KEY, JSON.stringify(colPrefsRef.current));
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    },
    [],
  );

  /* ════ Derived values ═══════════════════════════════════════════════════ */

  const dialogDefaultFrom = useMemo(
    () =>
      currentFiscalPeriod?.start_date ??
      dayjs().startOf('year').format('YYYY-MM-DD'),
    [currentFiscalPeriod],
  );
  const dialogDefaultTo = useMemo(
    () =>
      currentFiscalPeriod?.end_date ?? dayjs().format('YYYY-MM-DD'),
    [currentFiscalPeriod],
  );

  const openingBalance = useMemo(
    () => Number(ledgerSummary.opening_balance) || 0,
    [ledgerSummary.opening_balance],
  );

  /* ── CLIENT-SIDE FILTERING ─────────────────────────────────────────────
     This is the piece that was previously missing entirely: voucher type
     and free-text search are applied here, against the already-fetched
     `rawEntries`, with no backend round-trip. */
  const filteredEntries = useMemo(() => {
    let rows = rawEntries;

    if (filters.voucherTypes.length > 0) {
      const wanted = new Set(
        filters.voucherTypes.map((v) => v.toUpperCase()),
      );

      rows = rows.filter((e) =>
        wanted.has((e.voucher_type || '').toUpperCase()),
      );
    }

    const q = filters.search.trim().toLowerCase();

    if (q) {
      rows = rows.filter((e) =>
        [e.particulars, e.voucher_no, e.narration]
          .filter(Boolean)
          .some((field) =>
            (field as string)
              .toLowerCase()
              .includes(q),
          ),
      );
    }

    console.log(
      'Raw Entries',
      rawEntries.map(x => x.voucher_no),
    );

    console.log(
      'Filtered Entries',
      rows.map(x => x.voucher_no),
    );

    return rows;
  }, [
    rawEntries,
    filters.voucherTypes,
    filters.search,
  ]);

  const totals = useMemo(() => {
    const totalDebit = filteredEntries.reduce(
      (s, e) => s + (Number(e.debit) || 0),
      0,
    );
    const totalCredit = filteredEntries.reduce(
      (s, e) => s + (Number(e.credit) || 0),
      0,
    );
    const closing = Number(ledgerSummary.closing_balance || 0);
    return { totalDebit, totalCredit, closing };
  }, [filteredEntries, ledgerSummary.closing_balance]);

  const periodLabel = useMemo(() => {
    if (filters.from && filters.to) {
      return `${new Date(filters.from).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })} – ${new Date(filters.to).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`;
    }
    return currentFiscalPeriod?.period_name ?? 'Current Fiscal Period';
  }, [filters.from, filters.to, currentFiscalPeriod]);

  const fiscalPeriodLabel =
    currentFiscalPeriod?.period_name ?? 'Current Fiscal Period';

  /* ════ Action handlers ══════════════════════════════════════════════════ */

  const handlePrint = useCallback(() => window.print(), []);

  const handleExportExcel = useCallback(() => {
    if (!selectedAccount) return;
    exportLedgerToExcel(
      selectedAccount,
      openingBalance,
      filteredEntries,
      totals,
    );
  }, [selectedAccount, openingBalance, filteredEntries, totals]);

  const colSpan =
    4 +
    (colPrefs.showDebit ? 1 : 0) +
    (colPrefs.showCredit ? 1 : 0) +
    (colPrefs.showBalance ? 1 : 0);

  const headerStyleFor = (key: keyof ColPrefs['widths']) => ({
    width: colPrefs.widths[key],
    minWidth: colPrefs.widths[key],
  });

  /* ════════════════════════════════════════════════════════════════════════
     RENDER
     ════════════════════════════════════════════════════════════════════════ */

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 overflow-hidden text-[13px]">
      {/* ── Open Ledger Dialog ── */}
      <OpenLedgerDialog
        account={pendingAccount}
        fiscalPeriodLabel={fiscalPeriodLabel}
        defaultFrom={dialogDefaultFrom}
        defaultTo={dialogDefaultTo}
        onCancel={handleCancelOpenLedger}
        onConfirm={handleConfirmOpenLedger}
      />

      {/* ── Voucher Drill-Down Modal ── */}
      <VoucherDetailModal
        journalId={drilldownJournalId}
        currentAccountId={selectedAccount?.id}
        onClose={() => setDrilldownJournalId(null)}
        onOpenLedger={(accountId) => {
          setDrilldownJournalId(null);
          const flatten = (nodes: Account[]): Account[] =>
            nodes.flatMap((n) => [n, ...(n.children ? flatten(n.children) : [])]);
          const target = flatten(accounts).find((a) => a.id === accountId);
          if (target) handleRequestOpenLedger(target);
        }}
      />


      {/* ── Hidden Print Region ── */}
      <div id="gl-print-region" style={{ display: 'none' }} aria-hidden="true">
        {selectedAccount && (
          <>
            <div className="print-header">
              <div className="print-header-left">
                <h1>
                  {selectedAccount.code} — {selectedAccount.name}
                </h1>
                <p>
                  {selectedAccount.account_type}
                  {selectedAccount.currency
                    ? ` · ${selectedAccount.currency}`
                    : ''}
                  {' · '}Period: {periodLabel}
                </p>
              </div>
              <div className="print-header-right">
                <div>General Ledger</div>
                <div>
                  Printed:{' '}
                  {new Date().toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </div>
              </div>
            </div>

            <table className="print-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Particulars</th>
                  <th>Voucher Type</th>
                  <th>Voucher No</th>
                  {colPrefs.showDebit && (
                    <th className="text-right">Debit</th>
                  )}
                  {colPrefs.showCredit && (
                    <th className="text-right">Credit</th>
                  )}
                  {colPrefs.showBalance && (
                    <th className="text-right">Balance</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry, i) => {
                  const isNeg =
                    entry.balance !== undefined && Number(entry.balance) < 0;
                  return (
                    <tr key={i}>
                      <td>
                        {entry.posting_date
                          ? new Date(entry.posting_date).toLocaleDateString(
                              'en-IN',
                              { day: '2-digit', month: 'short' },
                            )
                          : '-'}
                      </td>
                      <td>
                        {entry.particulars || '-'}
                        {entry.narration && (
                          <span className="narration">{entry.narration}</span>
                        )}
                      </td>
                      <td>{entry.voucher_type || '-'}</td>
                      <td className="text-blue">{entry.voucher_no || '-'}</td>
                      {colPrefs.showDebit && (
                        <td className="text-right">
                          {Number(entry.debit) > 0
                            ? Number(entry.debit).toLocaleString('en-IN')
                            : '—'}
                        </td>
                      )}
                      {colPrefs.showCredit && (
                        <td className="text-right">
                          {Number(entry.credit) > 0
                            ? Number(entry.credit).toLocaleString('en-IN')
                            : '—'}
                        </td>
                      )}
                      {colPrefs.showBalance && (
                        <td
                          className={`text-right ${isNeg ? 'text-red' : 'text-green'}`}
                        >
                          {entry.balance
                            ? Number(entry.balance).toLocaleString('en-IN')
                            : '0.00'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="print-footer">
              <span className="pf-label">Period Summary</span>
              <div style={{ display: 'flex', gap: '32px' }}>
                <div className="pf-cell">
                  <div className="pf-label">Opening</div>
                  <div className="pf-value">
                    {openingBalance.toLocaleString('en-IN', {
                      minimumFractionDigits: 2,
                    })}
                  </div>
                </div>
                {colPrefs.showDebit && (
                  <div className="pf-cell">
                    <div className="pf-label">Debit</div>
                    <div className="pf-value">
                      {totals.totalDebit.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                )}
                {colPrefs.showCredit && (
                  <div className="pf-cell">
                    <div className="pf-label">Credit</div>
                    <div className="pf-value">
                      {totals.totalCredit.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                )}
                {colPrefs.showBalance && (
                  <div className="pf-cell">
                    <div className="pf-label">Closing</div>
                    <div
                      className={`pf-value ${totals.closing < 0 ? 'red' : 'green'}`}
                    >
                      {totals.closing.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mobile Header */}
      <div className="lg:hidden h-12 bg-white border-b px-4 flex items-center justify-between shadow-sm flex-shrink-0">
        <button
          onClick={() => setSidebarOpen(true)}
          className="p-1.5 hover:bg-slate-100 rounded"
        >
          <Menu className="w-5 h-5 text-slate-700" />
        </button>
        <h1 className="text-sm font-semibold text-slate-800">
          General Ledger
        </h1>
        <div className="w-8" />
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* ════════ LEFT PANEL ════════ */}
        <aside
          style={{ width: sidebarWidth }}
          className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-slate-200 transform transition-transform duration-200 lg:relative lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex flex-col h-full relative">
            {/* Mobile close */}
            <div className="p-3 border-b flex items-center justify-between lg:hidden bg-slate-50 flex-shrink-0">
              <h3 className="text-sm font-semibold text-slate-800">
                Chart of Accounts
              </h3>
              <button
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 hover:bg-slate-100 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sticky search */}
            <div className="flex-shrink-0 sticky top-0 z-10 bg-white border-b border-slate-200">
              <div className="p-2.5 flex items-center justify-between bg-slate-50">
                <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Chart of Accounts
                </h3>
                <button
                  onClick={() => setSearchMode((v) => !v)}
                  className="p-1 hover:bg-slate-200 rounded"
                >
                  <Search className="w-3.5 h-3.5 text-slate-500" />
                </button>
              </div>
              {searchMode && (
                <div className="p-2.5 bg-white border-t border-slate-100">
                  <div className="flex gap-2 items-center">
                    <input
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="flex-1 text-sm border px-2 py-1 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="Search accounts..."
                    />
                    <button
                      className="p-1.5 text-xs hover:bg-slate-100 rounded text-slate-500"
                      onClick={() => setSearchQuery('')}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scrollable tree */}
            <div className="flex-1 overflow-hidden">
              <div className="h-full overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent hover:scrollbar-thumb-slate-400">
                <div className="py-1 min-h-[200px]">
                  {loadingTree ? (
                    <div className="p-6 text-center text-slate-400">
                      Loading...
                    </div>
                  ) : filteredAccounts.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 text-sm">
                      {searchQuery ? 'No matches' : 'No accounts'}
                    </div>
                  ) : (
                    filteredAccounts.map((acc) => (
                      <AccountNode
                        key={acc.id}
                        account={acc}
                        level={0}
                        onRequestOpen={handleRequestOpenLedger}
                        activeAccountId={selectedAccount?.id}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Drag resizer */}
            <div
              onMouseDown={onStartResize}
              className="hidden lg:block absolute top-0 right-0 h-full w-1 cursor-col-resize hover:bg-blue-400 transition-colors"
            />
          </div>
        </aside>

        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/30 z-30 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ════════ MAIN CONTENT ════════ */}
        <main
          ref={mainRef}
          className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white relative"
        >
          {/* TOP HEADER */}
          <div className="flex-shrink-0 border-b bg-white shadow-sm z-20">
            <div className="px-4 py-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-base font-bold text-slate-900 mb-1">
                  General Ledger
                </h1>
                {selectedAccount ? (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
                    <span>
                      <span className="text-slate-400 mr-1">Account:</span>
                      <span className="font-mono font-semibold text-slate-700">
                        {selectedAccount.code}
                      </span>{' '}
                      <span className="font-medium text-slate-700">
                        {selectedAccount.name}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
                      <span className="text-slate-400">Period:</span>
                      <span className="font-medium text-slate-700">
                        {periodLabel}
                      </span>
                    </span>
                    <span>
                      <span className="text-slate-400 mr-1">Currency:</span>
                      <span className="font-medium text-slate-700">
                        {selectedAccount.currency || 'INR'}
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Select an account from the chart of accounts to open its
                    ledger
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={handleRefresh}
                  disabled={!selectedAccount || loadingLedger}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded transition-colors font-medium text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Refresh ledger"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingLedger ? 'animate-spin' : ''}`}
                  />
                  Refresh
                </button>
                <button
                  onClick={handleExportExcel}
                  disabled={!selectedAccount}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded transition-colors font-medium text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Export to Excel"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                <button
                  onClick={handlePrint}
                  disabled={!selectedAccount}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded transition-colors font-medium text-xs shadow-sm disabled:bg-slate-300 disabled:cursor-not-allowed"
                  title="Print ledger"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
              </div>
            </div>

            {/* COMPACT FILTER BAR */}
            <div className="flex items-center gap-2 px-4 py-2 border-t bg-slate-50/70 overflow-x-auto whitespace-nowrap">
              <DatePicker
                value={filters.from ? dayjs(filters.from) : null}
                onChange={(date) => setFilters((prev) => ({ ...prev, from: date?.format('YYYY-MM-DD') }))}
                format="DD-MMM-YYYY"
                placeholder="From date"
                style={{ width: 128 }}
                size="small"
                disabledDate={(current) => !!current && current.isAfter(dayjs(), 'day')}
              />
              <span className="text-slate-300">—</span>
              <DatePicker
                value={filters.to ? dayjs(filters.to) : null}
                onChange={(date) => setFilters((prev) => ({ ...prev, to: date?.format('YYYY-MM-DD') }))}
                format="DD-MMM-YYYY"
                placeholder="To date"
                style={{ width: 128 }}
                size="small"
                disabledDate={(current) => !!current && current.isAfter(dayjs(), 'day')}
              />

              {/* Voucher type: client-side only — updates filters, no API call */}
              <Select
                mode="multiple"
                placeholder="Voucher Type: All"
                style={{ width: 200 }}
                size="small"
                value={filters.voucherTypes}
                onChange={(values: string[]) =>
                  setFilters((prev) => ({ ...prev, voucherTypes: values }))
                }
                options={VOUCHER_TYPE_OPTIONS.filter((o) => o.value)}
                maxTagCount={1}
              />

              {/* Search: client-side only — updates filters, no API call */}
              <input
                className="text-xs border rounded px-3 py-[5px] bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 flex-1 min-w-[200px]"
                placeholder="Search voucher no, particulars, narration..."
                value={filters.search}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, search: e.target.value }))
                }
              />

              {/* Apply only refetches when the date range changed; voucher
                  type / search are already live via filteredEntries. */}
              <button
                onClick={() => applyFilters()}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded text-xs font-semibold flex-shrink-0"
                title="Apply date range"
              >
                Apply
              </button>
              <button
                onClick={clearAllFilters}
                className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 rounded text-xs font-medium border border-slate-300 bg-white flex-shrink-0"
              >
                Reset
              </button>
            </div>
          </div>

          {error && (
            <div className="flex-shrink-0 px-4 py-2 bg-red-50 border-b border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          {/* LEDGER GRID */}
          <div className="relative flex-1 bg-slate-50/30">
            <div
              className="absolute inset-0 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 hover:scrollbar-thumb-slate-400"
              style={{ paddingBottom: footerPos.height + 16 }}
            >
              {loadingLedger ? (
                <div className="h-full flex items-center justify-center">
                  <div className="animate-spin h-8 w-8 border-2 border-blue-500 border-t-transparent rounded-full" />
                </div>
              ) : selectedAccount === null ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
                  <FileText className="w-10 h-10 text-slate-300" />
                  Select an account to view its ledger
                </div>
              ) : (
                <table className="w-full border-separate border-spacing-0 min-w-max">
                  <thead className="sticky top-0 z-30 bg-slate-100 shadow-sm">
                    <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                        Date
                      </th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                        Particulars
                      </th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                        Voucher Type
                      </th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">
                        Voucher No
                      </th>
                      {colPrefs.showDebit && (
                        <th
                          className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
                          style={headerStyleFor('debit')}
                        >
                          Debit
                          <span
                            className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                            onMouseDown={onStartColResize('debit')}
                          />
                        </th>
                      )}
                      {colPrefs.showCredit && (
                        <th
                          className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
                          style={headerStyleFor('credit')}
                        >
                          Credit
                          <span
                            className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                            onMouseDown={onStartColResize('credit')}
                          />
                        </th>
                      )}
                      {colPrefs.showBalance && (
                        <th
                          className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
                          style={headerStyleFor('balance')}
                        >
                          Balance
                          <span
                            className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                            onMouseDown={onStartColResize('balance')}
                          />
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={colSpan}
                          className="px-3 py-12 text-center text-slate-500 text-sm"
                        >
                          {rawEntries.length === 0
                            ? 'No transactions found in the selected date range'
                            : 'No transactions match the current filters'}
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => (
                        <LedgerRow
                          key={`${entry.journal_id}-${entry.voucher_no}`}
                          entry={entry}
                          colPrefs={colPrefs}
                          onOpenVoucher={setDrilldownJournalId}
                        />
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {/* FIXED PERIOD SUMMARY BAR */}
            {selectedAccount && (
              <div
                ref={footerRef}
                style={{
                  position: 'fixed',
                  bottom: 0,
                  left: footerPos.left,
                  width: footerPos.width,
                  zIndex: 40,
                }}
                className="bg-slate-900 text-white border-t border-slate-700 shadow-2xl pointer-events-none"
              >
                <div className="mx-auto w-full max-w-screen-2xl px-4 lg:px-6 pointer-events-auto">
                  <div className="py-2.5 flex flex-wrap items-center justify-between gap-4 sm:gap-6 md:gap-10">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 whitespace-nowrap">
                      Period Summary
                    </span>

                    <div className="flex gap-6 sm:gap-8 md:gap-12 lg:gap-16 flex-wrap justify-end">
                      <div className="text-right min-w-[80px]">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">
                          Opening
                        </div>
                        <div className="text-xs font-mono font-bold text-slate-200">
                          {openingBalance.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                          })}
                        </div>
                      </div>

                      {colPrefs.showDebit && (
                        <div className="text-right min-w-[80px]">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">
                            Debit
                          </div>
                          <div className="text-xs font-mono font-bold text-slate-200">
                            {totals.totalDebit.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                      )}

                      {colPrefs.showCredit && (
                        <div className="text-right min-w-[80px]">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">
                            Credit
                          </div>
                          <div className="text-xs font-mono font-bold text-slate-200">
                            {totals.totalCredit.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                      )}

                      {colPrefs.showBalance && (
                        <div className="text-right min-w-[110px] border-l border-slate-700 pl-4">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">
                            Closing
                          </div>
                          <div
                            className={`text-xs font-mono font-bold ${
                              totals.closing < 0
                                ? 'text-red-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {totals.closing.toLocaleString('en-IN', {
                              minimumFractionDigits: 2,
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default GeneralLedger;