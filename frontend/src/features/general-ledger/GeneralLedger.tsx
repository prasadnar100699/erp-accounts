// frontend/src/features/general-ledger/GeneralLedger.tsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FileText,
  Download,
  Printer,
  AlertCircle,
  Lock,
  Menu,
  X,
  Search,
  ExternalLink,
  Slash,
  Repeat,
} from 'lucide-react';
import api from '@/lib/api';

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
}

const filterAccounts = (nodes: Account[], q: string): Account[] => {
  if (!q) return nodes;
  const query = q.toLowerCase();

  const filterNode = (node: Account): Account | null => {
    const match = node.name.toLowerCase().includes(query) || node.code.toLowerCase().includes(query);
    const children = node.children?.map(filterNode).filter(Boolean) as Account[] | undefined;
    if (match || (children && children.length)) {
      return { ...node, children };
    }
    return null;
  };

  return nodes.map(filterNode).filter(Boolean) as Account[];
};

const AccountNode: React.FC<{
  account: Account;
  level: number;
  onSelectAccount: (id: number) => void;
}> = React.memo(({ account, level, onSelectAccount }) => {
  const [isOpen, setIsOpen] = useState(level < 2);
  const paddingLeft = level * 14;

  return (
    <div>
      <div
        className={`group flex items-center py-0.5 px-2 cursor-pointer hover:bg-slate-50 transition-colors text-[10px] border-b border-slate-100 last:border-none ${account.is_group ? 'font-medium text-slate-900' : 'text-slate-700'} ${!account.is_active ? 'opacity-60 line-through' : ''}`}
        style={{ paddingLeft: `${paddingLeft + 8}px` }}
        onClick={() => {
          if (!account.is_group) onSelectAccount(account.id);
          else setIsOpen(!isOpen);
        }}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {account.is_group ? (
            <>
              <Folder className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
              {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </>
          ) : (
            <FileText className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
          )}
          <span className="font-mono text-[10px] text-slate-500 w-14">{account.code}</span>
          <span className="truncate flex-1">{account.name}</span>
          {account.currency && (
            <span className="text-[9px] bg-slate-200 px-1.5 py-0.5 rounded-full">{account.currency}</span>
          )}
          {account.is_locked && (
            <Lock className="w-3 h-3 text-red-500" aria-label="Locked account" role="img" />
          )}
        </div>
      </div>

      {isOpen && account.children?.map((child) => (
        <AccountNode key={child.id} account={child} level={level + 1} onSelectAccount={onSelectAccount} />
      ))}
    </div>
  );
});

const SIDEBAR_KEY = 'gl_sidebar_width';
const COLS_KEY = 'gl_col_prefs';

export const GeneralLedger: React.FC = () => {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [filteredAccounts, setFilteredAccounts] = useState<Account[]>([]);
  const [ledgerData, setLedgerData] = useState<any[]>([]);
  const [loadingTree, setLoadingTree] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<SelectedAccount | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const v = localStorage.getItem(SIDEBAR_KEY);
    return v ? Number(v) : 272;
  });

  const [isDesktop, setIsDesktop] = useState<boolean>(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const resizerRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const [footerPos, setFooterPos] = useState<{ left: number; width: number; height: number }>({ left: 0, width: window.innerWidth, height: 64 });

  useEffect(() => {
    const updateFooter = () => {
      const main = mainRef.current;
      const footer = footerRef.current;
      if (!main) {
        const left = isDesktop ? sidebarWidth : 0;
        setFooterPos({ left, width: window.innerWidth - left, height: footer?.offsetHeight || 64 });
        return;
      }
      const rect = main.getBoundingClientRect();
      setFooterPos({ left: rect.left, width: rect.width, height: footer?.offsetHeight || 64 });
    };

    updateFooter();
    window.addEventListener('resize', updateFooter);
    return () => window.removeEventListener('resize', updateFooter);
  }, [isDesktop, sidebarWidth]);

  const [colPrefs, setColPrefs] = useState(() => {
    const v = localStorage.getItem(COLS_KEY);
    if (v) return JSON.parse(v);
    return { showDebit: true, showCredit: true, showBalance: true, widths: { debit: 90, credit: 90, balance: 100 } };
  });

  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const fetchCOA = async () => {
      try {
        const response = await api.get('/accounting/coa/tree');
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

  useEffect(() => {
    if (!searchMode || !searchQuery) {
      setFilteredAccounts(accounts);
      return;
    }
    setFilteredAccounts(filterAccounts(accounts, searchQuery));
  }, [searchQuery, searchMode, accounts]);

  const onStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const w = Math.max(200, Math.min(600, startWidth + dx));
      setSidebarWidth(w);
    };

    const onUp = () => {
      localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    localStorage.setItem(COLS_KEY, JSON.stringify(colPrefs));
  }, [colPrefs]);

  const loadLedger = useCallback(async (accountId: number, filters: any = {}) => {
    setLoadingLedger(true);
    setError(null);
    setLedgerData([]);
    try {
      const response = await api.get(`/accounting/general-ledger/${accountId}`, {
        params: { period: filters.period || 'current_fiscal', ...filters },
      });
      const data = response.data;
      setLedgerData(data.entries || []);
      setSelectedAccount({
        id: accountId,
        code: data.account_code || 'N/A',
        name: data.account_name || 'Unknown',
        currency: data.currency || 'INR',
        account_type: data.account_type || 'Unknown',
      });
    } catch (err: any) {
      console.error('Ledger error:', err);
      setError(err.response?.status === 404 ? 'Account not found' : 'Failed to load ledger data');
    } finally {
      setLoadingLedger(false);
      if (window.innerWidth < 1024) setSidebarOpen(false);
    }
  }, []);

  const startColResize = (colKey: 'debit' | 'credit' | 'balance', startX: number, startWidth: number) => {
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const w = Math.max(60, startWidth + dx);
      setColPrefs((p: any) => ({ ...p, widths: { ...p.widths, [colKey]: w } }));
    };
    const onUp = () => {
      localStorage.setItem(COLS_KEY, JSON.stringify(colPrefs));
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const onStartColResize = (colKey: 'debit' | 'credit' | 'balance') => (e: React.MouseEvent) => {
    const startX = e.clientX;
    const startWidth = colPrefs.widths[colKey];
    startColResize(colKey, startX, startWidth);
  };

  const openingBalance = useMemo(() => {
    const ob = ledgerData[0]?.opening_balance;
    return Number(ob) || 0;
  }, [ledgerData]);

  const totals = useMemo(() => {
    const totalDebit = ledgerData.reduce((s, e) => s + (Number(e.debit) || 0), 0);
    const totalCredit = ledgerData.reduce((s, e) => s + (Number(e.credit) || 0), 0);
    const net = totalDebit - totalCredit;
    const closing = openingBalance + net;
    return { totalDebit, totalCredit, net, closing };
  }, [ledgerData, openingBalance]);

  const [filters, setFilters] = useState<{ from?: string; to?: string; q?: string; dc?: 'debit' | 'credit' | 'both'; period?: string }>({
    period: 'current_fiscal'
  });

  const applyFilters = (extra: any = {}) => {
    if (!selectedAccount) return;
    const merged = { ...filters, ...extra };
    setFilters(merged);
    loadLedger(selectedAccount.id, merged);
  };

  const setQuickPeriod = (p: string) => {
    setFilters((f) => ({ ...f, period: p }));
    applyFilters({ period: p });
  };

  const LedgerRow: React.FC<{ entry: any }> = React.memo(({ entry }) => {
    const isNegative = entry.balance && Number(entry.balance) < 0;
    const hasLongDesc = entry.description && entry.description.length > 20;

    return (
      <tr className="hover:bg-slate-50/70 transition-colors text-[11px] h-8 leading-snug">
        <td className="px-3 py-1 text-slate-600 font-mono whitespace-nowrap">
          {entry.posting_date
            ? new Date(entry.posting_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
            : '-'}
        </td>

        <td className="px-3 py-0.5 font-medium text-blue-700 max-w-[120px] truncate">
          {entry.reference_number ? (
            <a
              href={`/journals/${entry.journal_id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
            >
              <span className="truncate">{entry.reference_number}</span>
              <ExternalLink className="w-3 h-3 text-slate-400 flex-shrink-0" />
            </a>
          ) : '-'}
          <div className="mt-px flex items-center gap-1 text-slate-400">
            {entry.system_generated && <AlertCircle className="w-3 h-3" aria-label="System generated" role="img" />}
            {entry.is_reversal && <Repeat className="w-3 h-3" aria-label="Reversal" role="img" />}
            {entry.fx_revaluation && <Slash className="w-3 h-3" aria-label="FX Revaluation" role="img" />}
            {entry.locked && <Lock className="w-3 h-3 text-red-500" aria-label="Locked period" role="img" />}
          </div>
        </td>

        <td
          className={`px-3 py-1 text-slate-700 max-w-[120px] sm:max-w-[160px] md:max-w-[200px] lg:max-w-[240px] xl:max-w-[260px] truncate relative group`}
        >
          <div className="truncate text-[11px]">{entry.description || '-'}</div>
          {hasLongDesc && (
            <div
              className={`invisible group-hover:visible opacity-0 group-hover:opacity-100 absolute z-50 left-0 top-full mt-1 max-w-sm p-2.5 bg-slate-900 text-white text-[10px] rounded shadow-xl border border-slate-700 whitespace-pre-wrap break-words leading-tight pointer-events-none transition-opacity duration-100`}
            >
              {entry.description}
            </div>
          )}
        </td>

        {colPrefs.showDebit && (
          <td
            style={{ width: colPrefs.widths.debit, minWidth: colPrefs.widths.debit }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px]"
          >
            {Number(entry.debit) > 0 ? Number(entry.debit).toLocaleString('en-IN') : '—'}
          </td>
        )}

        {colPrefs.showCredit && (
          <td
            style={{ width: colPrefs.widths.credit, minWidth: colPrefs.widths.credit }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px]"
          >
            {Number(entry.credit) > 0 ? Number(entry.credit).toLocaleString('en-IN') : '—'}
          </td>
        )}

        {colPrefs.showBalance && (
          <td
            style={{ width: colPrefs.widths.balance, minWidth: colPrefs.widths.balance }}
            className={`px-3 py-1 text-right font-semibold ${isNegative ? 'text-red-400' : 'text-emerald-400'} text-[11px]`}
          >
            {entry.balance ? Number(entry.balance).toLocaleString('en-IN') : '0.00'}
          </td>
        )}
      </tr>
    );
  });

  const headerStyleFor = (key: 'debit' | 'credit' | 'balance') => ({
    width: colPrefs.widths[key],
    minWidth: colPrefs.widths[key],
  });

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 overflow-hidden text-[13px]">
      {/* Mobile Header */}
      <div className="lg:hidden h-12 bg-white border-b px-4 flex items-center justify-between shadow-sm flex-shrink-0">
        <button onClick={() => setSidebarOpen(true)} className="p-1.5 hover:bg-slate-100 rounded">
          <Menu className="w-5 h-5 text-slate-700" />
        </button>
        <h1 className="text-sm font-semibold text-slate-800">General Ledger</h1>
        <div className="w-8" />
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside
          ref={sidebarRef}
          style={{ width: sidebarWidth }}
          className={`fixed inset-y-0 left-0 z-40 bg-white border-r transform transition-transform duration-200 lg:relative lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex flex-col h-full">
            <div className="p-3 border-b flex items-center justify-between lg:hidden bg-slate-50 flex-shrink-0">
              <h3 className="text-sm font-semibold text-slate-800">Accounts</h3>
              <button onClick={() => setSidebarOpen(false)} className="p-1.5 hover:bg-slate-100 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-shrink-0 p-2.5 border-b bg-slate-50 flex items-center justify-between">
              <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Chart of Accounts</h3>
              <button onClick={() => setSearchMode(!searchMode)} className="p-1 hover:bg-slate-200 rounded">
                <Search className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>

            {searchMode && (
              <div className="flex-shrink-0 p-3 border-b bg-white">
                <div className="flex gap-2 items-center">
                  <input
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="flex-1 text-sm border px-2 py-1 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="Search accounts..."
                  />
                  <button className="p-1.5 hover:bg-slate-100 rounded" onClick={() => setSearchQuery('')}>
                    Clear
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-hidden">
              <div className="h-full overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-slate-300 scrollbar-track-transparent hover:scrollbar-thumb-slate-400">
                <div className="py-1 min-h-[200px]">
                  {loadingTree ? (
                    <div className="p-6 text-center text-slate-400">Loading...</div>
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
                        onSelectAccount={(id) => loadLedger(id, filters)}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>

            <div
              ref={resizerRef}
              onMouseDown={onStartResize}
              className="hidden lg:block absolute top-0 right-0 h-full w-1 cursor-col-resize hover:bg-blue-400 transition-colors"
            />
          </div>
        </aside>

        {sidebarOpen && <div className="fixed inset-0 bg-black/30 z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />}

        {/* Main Content */}
        <main ref={mainRef} className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white relative">
          {/* Fixed Header & Filters */}
          <div className="flex-shrink-0 px-4 py-2 border-b bg-white shadow-sm z-20">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="min-w-0">
                {selectedAccount ? (
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-sm font-bold text-slate-900">
                      {selectedAccount.code} — {selectedAccount.name}
                    </h2>
                    {selectedAccount.currency && (
                      <span className="text-[10px] text-slate-500 uppercase font-medium bg-slate-100 px-1.5 rounded">
                        {selectedAccount.currency}
                      </span>
                    )}
                  </div>
                ) : (
                  <h2 className="text-sm font-medium text-slate-400">Select an account</h2>
                )}
              </div>

              <div className="flex items-center gap-1">
                <div className="flex items-center border rounded overflow-hidden">
                  {['today', 'this_month', 'current_fiscal'].map((p) => (
                    <button
                      key={p}
                      onClick={() => setQuickPeriod(p)}
                      className={`px-2 py-1 text-[10px] font-medium border-r last:border-0 ${
                        filters.period === p ? 'bg-blue-50 text-blue-600' : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {p === 'current_fiscal' ? 'FY' : p.replace('_', ' ')}
                    </button>
                  ))}
                </div>
                <button className="p-1.5 hover:bg-slate-100 rounded text-slate-500">
                  <Printer className="w-4 h-4" />
                </button>
                <button className="p-1.5 hover:bg-slate-100 rounded text-slate-500">
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded border">
                <input
                  type="date"
                  className="bg-transparent text-[11px] outline-none"
                  value={filters.from || ''}
                  onChange={(e) => setFilters({ ...filters, from: e.target.value })}
                />
                <span className="text-slate-300">|</span>
                <input
                  type="date"
                  className="bg-transparent text-[11px] outline-none"
                  value={filters.to || ''}
                  onChange={(e) => setFilters({ ...filters, to: e.target.value })}
                />
              </div>
              <input
                className="text-[11px] border rounded px-2 py-1 w-28"
                placeholder="Ref..."
                value={filters.q || ''}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              />
              <div className="hidden xl:flex items-center gap-3 ml-auto border-l pl-3">
                {['Debit', 'Credit', 'Balance'].map((col) => (
                  <label key={col} className="flex items-center gap-1.5 text-[10px] font-medium text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      className="rounded text-blue-600 w-3 h-3"
                      checked={colPrefs[`show${col}`]}
                      onChange={(e) => setColPrefs({ ...colPrefs, [`show${col}`]: e.target.checked })}
                    />
                    {col}
                  </label>
                ))}
              </div>
              <button
                className="bg-blue-600 text-white text-[11px] font-bold px-4 py-1.5 rounded hover:bg-blue-700 shadow-sm"
                onClick={() => applyFilters()}
              >
                Apply
              </button>
            </div>
          </div>

          {/* Scrolling Ledger Table Area */}
          <div className="relative flex-1 bg-slate-50/30">
            <div
              className="absolute inset-0 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-300 hover:scrollbar-thumb-slate-400"
              style={{ paddingBottom: footerPos.height + 16 }} // ← space for fixed summary bar (measured)
            >
              {loadingLedger ? (
                <div className="h-full flex items-center justify-center">
                  <div className="animate-spin h-8 w-8 border-2 border-blue-500 border-t-transparent rounded-full" />
                </div>
              ) : ledgerData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                  {selectedAccount ? 'No transactions found' : 'Select an account to view ledger'}
                </div>
              ) : (
                <table className="w-full border-separate border-spacing-0 min-w-max">
                  <thead className="sticky top-0 z-30 bg-slate-100 shadow-sm">
                    <tr className="text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Date</th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Ref</th>
                      <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Description</th>
                      {colPrefs.showDebit && (
                        <th className="px-3 py-2 text-right font-semibold border-b border-slate-200" style={headerStyleFor('debit')}>
                          Debit
                        </th>
                      )}
                      {colPrefs.showCredit && (
                        <th className="px-3 py-2 text-right font-semibold border-b border-slate-200" style={headerStyleFor('credit')}>
                          Credit
                        </th>
                      )}
                      {colPrefs.showBalance && (
                        <th className="px-3 py-2 text-right font-semibold border-b border-slate-200" style={headerStyleFor('balance')}>
                          Balance
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {ledgerData.map((entry: any, i: number) => (
                      <LedgerRow key={i} entry={entry} />
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Fixed Period Summary Bar */}
            {ledgerData.length > 0 && (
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
                {/* Wrapper that limits width and centers content */}
                <div 
                  className="mx-auto w-full max-w-screen-2xl px-4 lg:px-6 pointer-events-auto"
                  // You can also try these alternatives:
                  // max-w-[1400px]   ← good for most large monitors
                  // max-w-[1200px]   ← narrower, more compact
                  // max-w-[1000px]   ← quite narrow, very focused
                >
                  <div className="py-2.5 flex flex-wrap items-center justify-between gap-4 sm:gap-6 md:gap-10">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 whitespace-nowrap">
                      PERIOD SUMMARY
                    </span>

                    <div className="flex gap-6 sm:gap-8 md:gap-12 lg:gap-16 flex-wrap justify-end">
                      <div className="text-right min-w-[80px]">
                        <div className="text-[9px] uppercase text-slate-500 font-bold">OPENING</div>
                        <div className="text-xs font-mono font-bold text-slate-200">
                          {openingBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </div>
                      </div>

                      {colPrefs.showDebit && (
                        <div className="text-right min-w-[80px]">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">DEBIT</div>
                          <div className="text-xs font-mono font-bold text-slate-200">
                            {totals.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      )}

                      {colPrefs.showCredit && (
                        <div className="text-right min-w-[80px]">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">CREDIT</div>
                          <div className="text-xs font-mono font-bold text-slate-200">
                            {totals.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      )}

                      {colPrefs.showBalance && (
                        <div className="text-right min-w-[110px] border-l border-slate-700 pl-4">
                          <div className="text-[9px] uppercase text-slate-500 font-bold">CLOSING</div>
                          <div
                            className={`text-xs font-mono font-bold ${
                              totals.closing < 0 ? 'text-red-400' : 'text-emerald-400'
                            }`}
                          >
                            {totals.closing.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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