// frontend/src/features/general-ledger/GeneralLedger.tsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Menu } from 'lucide-react';
import dayjs from 'dayjs';

import VoucherDetailModal from '../vouchers/voucher-drilldown/components/VoucherDetailModal';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

import { AccountTreeSidebar } from './components/AccountTree/AccountTreeSidebar';
import { LedgerTable } from './components/LedgerTable/LedgerTable';
import { PeriodSummaryBar } from './components/LedgerTable/PeriodSummaryBar';
import { FilterBar } from './components/FilterBar/FilterBar';
import { MoreFiltersDrawer } from './components/FilterBar/MoreFiltersDrawer';
import { OpenLedgerDialog } from './components/OpenLedgerDialog/OpenLedgerDialog';
import { PrintRegion } from './components/PrintRegion/PrintRegion';
import { LedgerToolbar } from './components/Toolbar/LedgerToolbar';

import { useAccountTree, flattenAccounts } from './hooks/useAccountTree';
import { useLedgerData } from './hooks/useLedgerData';
import { useResizableSidebar } from './hooks/useResizableSidebar';
import { useResizableColumns } from './hooks/useResizableColumns';
import { useFooterPosition } from './hooks/useFooterPosition';

import { injectPrintStyle } from './utils/print';
import { exportLedgerToExcel } from './utils/exportExcel';
import { isDefaultFilters } from './utils/filterHelpers';

import { DEFAULT_FILTERS } from './constants';
import type { Account, FilterState } from './types';

export const GeneralLedger: React.FC = () => {
  /* ── Voucher drill-down ─────────────────────────────────────────────── */
  const [drilldownJournalId, setDrilldownJournalId] = useState<number | null>(null);

  /* ── UI state ───────────────────────────────────────────────────────── */
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingAccount, setPendingAccount] = useState<Account | null>(null);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true),
  );

  /* ── Filters ────────────────────────────────────────────────────────── */
  const [filters, setFilters] = useState<FilterState>(() => ({
    ...DEFAULT_FILTERS,
    from: dayjs().format('YYYY-MM-DD'),
    to: dayjs().format('YYYY-MM-DD'),
  }));
  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  /* ── Fiscal period ──────────────────────────────────────────────────── */
  const { currentFiscalPeriod } = useFiscalPeriod();
  const previousFiscalPeriodId = useRef<number | null>(null);

  /* ── Data hooks ─────────────────────────────────────────────────────── */
  const { accounts, filteredAccounts, loadingTree } = useAccountTree(searchMode, searchQuery);

  const {
    entries,
    availableCurrencies,
    summary,
    totals: rawTotals,
    selectedAccount,
    loading: loadingLedger,
    error,
    loadLedger,
  } = useLedgerData({
    fiscalPeriodId: currentFiscalPeriod?.id,
    onLoaded: () => {
      if (window.innerWidth < 1024) setSidebarOpen(false);
    },
  });

  const selectedAccountRef = useRef(selectedAccount);
  useEffect(() => {
    selectedAccountRef.current = selectedAccount;
  }, [selectedAccount]);

  const { sidebarWidth, onStartResize } = useResizableSidebar();
  const { colPrefs, setColPrefs, onStartColResize, headerStyleFor } = useResizableColumns();

  const handleColumnsChange = useCallback(
    (patch: Partial<Pick<typeof colPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>>) => {
      setColPrefs((prev) => ({ ...prev, ...patch }));
    },
    [setColPrefs],
  );

  const mainRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const footerPos = useFooterPosition(mainRef, footerRef, isDesktop, sidebarWidth);

  /* ════ Effects ══════════════════════════════════════════════════════════ */

  useEffect(() => {
    injectPrintStyle();
  }, []);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Silent background refresh on window focus
  useEffect(() => {
    const handleWindowFocus = () => {
      const acc = selectedAccountRef.current;
      if (acc) loadLedger(acc.id, filtersRef.current);
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [loadLedger]);

  // Reload when fiscal period changes
  useEffect(() => {
    if (!currentFiscalPeriod) return;
    if (previousFiscalPeriodId.current === currentFiscalPeriod.id) return;
    previousFiscalPeriodId.current = currentFiscalPeriod.id;

    if (selectedAccount) loadLedger(selectedAccount.id, filtersRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFiscalPeriod, selectedAccount?.id]);

  /* ════ Dialog handlers ══════════════════════════════════════════════════ */

  const handleRequestOpenLedger = useCallback((account: Account) => {
    setPendingAccount(account);
  }, []);

  const handleCancelOpenLedger = useCallback(() => setPendingAccount(null), []);

  const handleConfirmOpenLedger = useCallback(
    (
      newFilters: FilterState,
      columns: Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>,
    ) => {
      if (!pendingAccount) return;
      setFilters(newFilters);
      setColPrefs((prev) => ({ ...prev, ...columns })); // apply chosen columns
      loadLedger(pendingAccount.id, newFilters);
      setPendingAccount(null);
    },
    [pendingAccount, loadLedger, setColPrefs],
  );

  /* ════ Filter actions — every change here triggers a fresh backend call ═ */

  const patchFilters = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyFilters = useCallback(
    (next?: FilterState) => {
      if (!selectedAccount) return;
      const toApply = next ?? filtersRef.current;
      setFilters(toApply);
      loadLedger(selectedAccount.id, toApply);
    },
    [selectedAccount, loadLedger],
  );

  const clearAllFilters = useCallback(() => {
    const cleared = { ...DEFAULT_FILTERS, from: filters.from, to: filters.to };
    setFilters(cleared);
    if (selectedAccount) loadLedger(selectedAccount.id, cleared);
  }, [selectedAccount, loadLedger, filters.from, filters.to]);

  const handleRefresh = useCallback(() => {
    if (selectedAccount) loadLedger(selectedAccount.id, filtersRef.current);
  }, [selectedAccount, loadLedger]);

  const handleMoreFiltersApply = useCallback(
    (next: FilterState) => {
      applyFilters(next);
      setMoreFiltersOpen(false);
    },
    [applyFilters],
  );

  /* ════ Derived values ═══════════════════════════════════════════════════ */

  const dialogDefaultFrom = useMemo(
    () => dayjs().format('YYYY-MM-DD'),
    [],
  );
  const dialogDefaultTo = useMemo(
    () => dayjs().format('YYYY-MM-DD'),
    [],
  );

  const openingBalance = useMemo(() => Number(summary.opening_balance) || 0, [summary.opening_balance]);

  // Sign the closing balance for display (backend returns absolute value +
  // a DR/CR indicator) so the summary bar / print footer can color it.
  const signedClosing = useMemo(() => {
    const abs = Number(summary.closing_balance) || 0;
    if (!selectedAccount?.normal_balance) return abs;
    const normal = selectedAccount.normal_balance.toUpperCase();
    const isAssetOrExpense = normal === 'DEBIT';
    const isUnusualForAsset = isAssetOrExpense && summary.closing_balance_type === 'CR';
    const isUnusualForLiability = !isAssetOrExpense && summary.closing_balance_type === 'DR';
    return isUnusualForAsset || isUnusualForLiability ? -abs : abs;
  }, [summary, selectedAccount]);

  const totals = useMemo(
    () => ({ totalDebit: rawTotals.totalDebit, totalCredit: rawTotals.totalCredit, closing: signedClosing }),
    [rawTotals, signedClosing],
  );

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

  const fiscalPeriodLabel = currentFiscalPeriod?.period_name ?? 'Current Fiscal Period';

  /* ════ Action handlers ══════════════════════════════════════════════════ */

  const handlePrint = useCallback(() => window.print(), []);

  const handleExportExcel = useCallback(() => {
    if (!selectedAccount) return;
    exportLedgerToExcel(selectedAccount, openingBalance, entries, totals);
  }, [selectedAccount, openingBalance, entries, totals]);

  /* ════════════════════════════════════════════════════════════════════════
     RENDER
     ════════════════════════════════════════════════════════════════════════ */

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 overflow-hidden text-[13px]">
      <OpenLedgerDialog
        account={pendingAccount}
        fiscalPeriodLabel={fiscalPeriodLabel}
        defaultFrom={dialogDefaultFrom}
        defaultTo={dialogDefaultTo}
        colPrefs={colPrefs}                 // ← pass current prefs
        onCancel={handleCancelOpenLedger}
        onConfirm={handleConfirmOpenLedger}
      />

      <MoreFiltersDrawer
        open={moreFiltersOpen}
        filters={filters}
        availableCurrencies={availableCurrencies}
        onClose={() => setMoreFiltersOpen(false)}
        onApply={handleMoreFiltersApply}
      />

      <VoucherDetailModal
        journalId={drilldownJournalId}
        currentAccountId={selectedAccount?.id}
        onClose={() => setDrilldownJournalId(null)}
        onOpenLedger={(accountId) => {
          setDrilldownJournalId(null);
          const target = flattenAccounts(accounts).find((a) => a.id === accountId);
          if (target) handleRequestOpenLedger(target);
        }}
      />

      <PrintRegion
        selectedAccount={selectedAccount}
        periodLabel={periodLabel}
        entries={entries}
        colPrefs={colPrefs}
        openingBalance={openingBalance}
        totals={totals}
      />

      {/* Mobile Header */}
      <div className="lg:hidden h-12 bg-white border-b px-4 flex items-center justify-between shadow-sm flex-shrink-0">
        <button onClick={() => setSidebarOpen(true)} className="p-1.5 hover:bg-slate-100 rounded">
          <Menu className="w-5 h-5 text-slate-700" />
        </button>
        <h1 className="text-sm font-semibold text-slate-800">General Ledger</h1>
        <div className="w-8" />
      </div>

      <div className="flex flex-1 overflow-hidden">
        <AccountTreeSidebar
          sidebarWidth={sidebarWidth}
          sidebarOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          onStartResize={onStartResize}
          searchMode={searchMode}
          onToggleSearchMode={() => setSearchMode((v) => !v)}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          loadingTree={loadingTree}
          filteredAccounts={filteredAccounts}
          onRequestOpen={handleRequestOpenLedger}
          activeAccountId={selectedAccount?.id}
        />

        <main ref={mainRef} className="flex-1 flex flex-col min-w-0 overflow-hidden bg-white relative">
          <div className="flex-shrink-0 border-b bg-white shadow-sm z-20">
            <LedgerToolbar
              selectedAccount={selectedAccount}
              periodLabel={periodLabel}
              loading={loadingLedger}
              onRefresh={handleRefresh}
              onExportExcel={handleExportExcel}
              onPrint={handlePrint}
            />
            <FilterBar
              filters={filters}
              onPatch={patchFilters}
              onApplyDateRange={() => applyFilters()}
              onReset={clearAllFilters}
              onOpenMoreFilters={() => setMoreFiltersOpen(true)}
              colPrefs={colPrefs}
              onColumnsChange={handleColumnsChange}
            />
          </div>

          {error && (
            <div className="flex-shrink-0 px-4 py-2 bg-red-50 border-b border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          <div className="relative flex-1 bg-slate-50/30">
            {/*
              overflow-x-auto is required here: without it, columns past the
              visible width (Balance, Rate, etc.) are silently clipped by the
              overflow-hidden ancestors instead of being scrollable to.
            */}
            <div
              className="absolute inset-0 overflow-auto scrollbar-thin scrollbar-thumb-slate-300 hover:scrollbar-thumb-slate-400"
              style={{ paddingBottom: footerPos.height + 16 }}
            >
              <LedgerTable
                loading={loadingLedger}
                selectedAccount={selectedAccount}
                entries={entries}
                colPrefs={colPrefs}
                headerStyleFor={headerStyleFor}
                onStartColResize={onStartColResize}
                onOpenVoucher={setDrilldownJournalId}
                paddingBottom={0}
              />
            </div>

            {selectedAccount && (
              <PeriodSummaryBar
                footerRef={footerRef}
                footerPos={footerPos}
                openingBalance={openingBalance}
                totals={totals}
                colPrefs={colPrefs}
                currencyCode={selectedAccount.currency}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default GeneralLedger;
