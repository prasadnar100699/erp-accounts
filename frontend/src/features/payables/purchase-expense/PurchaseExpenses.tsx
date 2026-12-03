// src/features/payables/purchase-expense/PurchaseExpenses.tsx

import { useMemo, useState } from 'react';
import { Tabs, message, Typography } from 'antd';

import { useCompany } from '@/context/CompanyContext';

import type { PurchaseExpense } from './types/purchaseExpense.types';
import type { PendingAllocation } from './types/cashAllocation.types';

import { usePurchaseExpenses } from './hooks/usePurchaseExpenses';
import { useCashPending } from './hooks/useCashPending';
import { useDmcs } from './hooks/useDmcs';
import { usePurchaseExpenseFilters } from './hooks/usePurchaseExpenseFilters';
import { useFilterOptions } from './hooks/useFilterOptions';
import { usePurchaseExpenseActions } from './hooks/usePurchaseExpenseActions';

import { exportPurchaseExpensesCsv } from './utils/exportCsv';
import { isExpenseBooked } from './utils/purchaseExpense.utils';

import { PurchaseExpenseToolbar } from './components/PurchaseExpenseToolbar';
import { PurchaseExpenseFilters } from './components/PurchaseExpenseFilters';
// import { PurchaseExpenseTotalsStrip } from './components/PurchaseExpenseTotalsStrip';
import { PurchaseExpenseActionLegend } from './components/PurchaseExpenseActionLegend';
import { PurchaseExpenseCashSummary } from './components/PurchaseExpenseCashSummary';
import { PurchaseExpenseTable } from './components/PurchaseExpenseTable';
import { PurchaseExpenseCashAllocationTable } from './components/PurchaseExpenseCashAllocationTable';
import { PurchaseExpenseCashBookingTable } from './components/PurchaseExpenseCashBookingTable';
import { PurchaseExpenseDetailsDrawer } from './components/PurchaseExpenseDetailsDrawer';
import { DmcTab } from './components/DmcTab';

import PurchaseExpenseBookExpenseModal from './components/PurchaseExpenseBookExpenseModal';
import PurchaseExpenseBookPaymentModal from './components/PurchaseExpenseBookPaymentModal';
import PurchaseExpenseCashAllocationModal from './components/PurchaseExpenseCashAllocationModal';

import type { PendingAllocation as PendingAllocationType } from './types/cashAllocation.types';

import type { Dmc } from './types/dmc.types';
import { DmcDetailsDrawer } from './components/DmcDetailsDrawer';
import DmcBookExpenseModal from './components/DmcBookExpenseModal';
import DmcCashAllocationModal from './components/DmcCashAllocationModal';
import { useDmcActions } from './hooks/useDmcActions';

import './styles/purchase-expense.css';

const { Text } = Typography;

/**
 * Build a PurchaseExpense-shaped object from a cash pending-allocation row.
 * Cash expenses leave the main PE list once cash is paid, so this is the
 * only data available when Book Expense is clicked from Cash Allocation.
 */
function pendingAllocationToExpense(
  row: PendingAllocationType,
  companyKey: number | null,
): PurchaseExpense {
  return {
    expenseId: row.expenseId,
    invoiceNumber: row.invoiceNumber ?? null,
    date: row.invoiceDate ?? null,
    amount: row.amount ?? null,
    amountLocal: row.localAmount ?? null,
    currencyCode: row.currencyCode ?? null,
    localCurrency: row.localCurrency ?? null,
    fxRate: row.exchangeRate ?? null,
    fxRateMissing: row.exchangeRate == null,
    supportingAccountName: row.payeeName ?? null,
    paymentMethod: 'CASH',
    status: row.status ?? 'CASH',
    expenseBooked: !!row.expenseBooked,
    expenseVoucherNumber: row.expenseVoucherNumber ?? null,
    expenseJournalEntryId: null,
    paymentId: row.paymentId ?? null,
    paymentStatus: row.isPosted ? 'PAID' : row.status,
    outstandingAmount: row.isPosted ? 0 : (row.amount ?? 0),
    outstandingAmountLocal: row.isPosted ? 0 : (row.localAmount ?? 0),
    companyKey: companyKey,
    remarks: row.narration ?? null,
    // remaining fields the type may require — safe defaults
    accountType: null,
    active: 1,
    chequeAmount: null,
    chequeNumber: null,
    containerNo: null,
    invoiceOrVoucherNumber: row.invoiceNumber ?? null,
    supportingAccountsKey: null,
    transportMode: null,
    currencyKey: null,
    parameterKeys: null,
    userId: null,
    bankKey: null,
    bankName: null,
    isLocal: true,
    isReimbursementClaim: false,
    reimbursementStatus: 'Normal',
    reimbursableAmount: 0,
  } as PurchaseExpense;
}

export default function PurchaseExpenses() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const [mainTab, setMainTab] = useState<'pe' | 'dmc'>('pe');
  const [activeTab, setActiveTab] = useState<'bank' | 'cash'>('bank');

  const peFilters = usePurchaseExpenseFilters();
  const filterOptions = useFilterOptions(companyKey);

  const pe = usePurchaseExpenses(companyKey, peFilters.bankQuery);
  const cash = useCashPending(companyKey, true, peFilters.cashQuery);
  const dmc = useDmcs(companyKey, true);

  const hasActiveFilters =
    activeTab === 'cash'
      ? peFilters.hasCashFilters
      : peFilters.hasBankFilters;

  const [dmcDetails, setDmcDetails] = useState<Dmc | null>(null);
  const [dmcBookExpenseRow, setDmcBookExpenseRow] = useState<Dmc | null>(null);
  const handleDmcBookExpense = (record: Dmc) => {
    setDmcVoucherMode('expense');
    setDmcBookExpenseRow(record);
  };

  const handleDmcCreateReimbursementJV = (record: Dmc) => {
    setDmcVoucherMode('reimbursement');
    setDmcBookExpenseRow(record);
  };
  const [dmcVoucherMode, setDmcVoucherMode] = useState<'expense' | 'reimbursement'>('expense');
  const [dmcAllocationRow, setDmcAllocationRow] = useState<Dmc | null>(null);

  const dmcActions = useDmcActions();
  const actions = usePurchaseExpenseActions(pe.refresh);

  const [detailsExpense, setDetailsExpense] =
    useState<PurchaseExpense | null>(null);

  const [bookExpenseRow, setBookExpenseRow] =
    useState<PurchaseExpense | null>(null);

  const [bookPaymentExpense, setBookPaymentExpense] =
    useState<PurchaseExpense | null>(null);

  const [allocationRow, setAllocationRow] =
    useState<PendingAllocation | null>(null);

  // Cash rows that still need to be booked:
  // Dr Expense / Cr Payee before cash payment + allocation.
  // Note: once cash is paid these leave pe.filtered; they only appear
  // in cash.cashPending with expenseBooked === false.
  const cashNeedingBooking = useMemo(
    () =>
      pe.filtered.filter(
        (e) =>
          (e.paymentMethod || '').toUpperCase() === 'CASH' &&
          !isExpenseBooked(e),
      ),
    [pe.filtered],
  );

  const handleCreate = () =>
    message.info('Create form will be wired in next task');

  const handleRefresh = () => {
    filterOptions.refresh();

    if (mainTab === 'dmc') {
      return dmc.refresh();
    }

    if (activeTab === 'cash') {
      return cash.refresh();
    }

    return pe.refresh();
  };

  /**
   * Opens the Book Expense modal.
   *
   * Used by:
   * - Bank / Cheque Purchase Expense table
   * - Cash expenses awaiting booking (pre-payment)
   * - Cash Allocation table (via handleBookExpenseFromCashRow)
   */
  const handleBookExpense = (record: PurchaseExpense) => {
    console.log('[Purchase Expenses] Book Expense clicked');
    console.log('[Purchase Expenses] Selected expense:', record);

    setBookExpenseRow(record);
  };

  /**
   * Book Expense from a cash pending-allocation row.
   *
   * Cash expenses are removed from the main PE list once a cash payment
   * exists, so a direct lookup in pe.expenses usually fails. Prefer the
   * full record when present; otherwise synthesize from the allocation row.
   */
  const handleBookExpenseFromCashRow = (row: PendingAllocationType) => {
    const full = pe.expenses.find((e) => e.expenseId === row.expenseId);

    if (full) {
      handleBookExpense(full);
      return;
    }

    console.log(
      '[Purchase Expenses] Expense not in main list (cash already paid) — building from allocation row',
      row,
    );

    handleBookExpense(pendingAllocationToExpense(row, companyKey));
  };

  /**
   * Bank / Cheque: open payment modal with no preconditions.
   * User may create payment before booking expense (and in any order).
   */
  const handleCreatePayment = (record: PurchaseExpense) => {
    setBookPaymentExpense(record);
  };

  /**
   * View Details for a cash pending-allocation row.
   *
   * PendingAllocation is intentionally a slim row, so resolve the
   * complete PurchaseExpense from the full purchase-expense list when
   * available; otherwise synthesize so the drawer still opens.
   */
  const handleViewCashRow = (row: PendingAllocationType) => {
    const full = pe.expenses.find((e) => e.expenseId === row.expenseId);

    if (full) {
      setDetailsExpense(full);
    } else {
      setDetailsExpense(pendingAllocationToExpense(row, companyKey));
    }
  };

  const handleDownloadCashVoucher = (row: PendingAllocationType) => {
    if (!row.paymentId) {
      message.error('Payment not found');
      return;
    }

    actions.downloadVoucherByPaymentId(row.paymentId);
  };

  /**
   * Close Book Expense modal.
   */
  const handleCloseBookExpense = () => {
    setBookExpenseRow(null);
  };

  /**
   * Successful Book Expense operation.
   *
   * Refresh both Purchase Expenses and Cash Pending because booking
   * changes the state of the cash allocation workflow.
   */
  const handleBookExpenseSuccess = () => {
    setBookExpenseRow(null);

    pe.refresh();
    cash.refresh();
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: '#fff',
      }}
    >
      <Tabs
        activeKey={mainTab}
        onChange={(key) => setMainTab(key as 'pe' | 'dmc')}
        style={{ padding: '0 12px 0' }}
        items={[
          {
            key: 'pe',
            label: `Importation Expenses (${pe.expenses.length})`,
            children: (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  height: '100%',
                }}
              >
                <PurchaseExpenseToolbar
                  total={pe.filtered.length}
                  onRefresh={handleRefresh}
                  onCreate={handleCreate}
                  onExport={() => exportPurchaseExpensesCsv(pe.filtered)}
                  search={peFilters.filters.search}
                  onSearchChange={peFilters.setSearch}
                  loading={activeTab === 'cash' ? cash.loading : pe.loading}
                />

                <PurchaseExpenseFilters
                  tab={activeTab}
                  filters={peFilters.filters}
                  options={filterOptions.peOptions}
                  setFilters={peFilters.setFilters}
                  onReset={peFilters.resetFilters}
                  hasActiveFilters={hasActiveFilters}
                />

                {/* <PurchaseExpenseTotalsStrip
                  totalAmount={pe.totals.totalAmount}
                  outstanding={pe.totals.outstanding}
                  shown={pe.filtered.length}
                  total={pe.expenses.length}
                /> */}

                {activeTab === 'bank' && <PurchaseExpenseActionLegend />}

                {activeTab === 'cash' && (
                  <>
                    <PurchaseExpenseActionLegend />

                    <PurchaseExpenseCashSummary data={cash.cashPending} />
                  </>
                )}

                <Tabs
                  activeKey={activeTab}
                  onChange={(key) => setActiveTab(key as 'bank' | 'cash')}
                  items={[
                    {
                      key: 'bank',
                      label: `Bank / Cheque${pe.expenses.length ? ` (${pe.expenses.length})` : ''}`,
                      children: (
                        // Non-cash only: pe.filtered comes from /purchase-expenses,
                        // which excludes payment_method = CASH.
                        <PurchaseExpenseTable
                          data={pe.filtered}
                          loading={pe.loading}
                          hasFilters={peFilters.hasBankFilters}
                          onResetFilters={peFilters.resetFilters}
                          onCreate={handleCreate}
                          onView={setDetailsExpense}
                          onBookExpense={handleBookExpense}
                          onCreatePayment={handleCreatePayment}
                          onDownloadVoucher={actions.downloadVoucher}
                        />
                      ),
                    },
                    {
                      key: 'cash',
                      label: `Cash Allocation${
                        cash.cashPending.length ? ` (${cash.cashPending.length})` : ''
                      }`,
                      children: (
                        // All cash expenses (not paid / cash paid / allocated).
                        <PurchaseExpenseCashAllocationTable
                          data={cash.cashPending}
                          loading={cash.loading}
                          onAddEntries={setAllocationRow}
                          onView={handleViewCashRow}
                          onDownloadVoucher={handleDownloadCashVoucher}
                          onBookExpense={handleBookExpenseFromCashRow}
                        />
                      ),
                    },
                  ]}
                />
              </div>
            ),
          },

          {
            key: 'dmc',
            label: `DMC (${dmc.dmcs.length})`,
            children: (
              <DmcTab
                data={dmc.filtered}
                totalCount={dmc.dmcs.length}
                loading={dmc.loading}
                search={dmc.search}
                onSearchChange={dmc.setSearch}
                onRefresh={() => {
                  filterOptions.refresh();
                  dmc.refresh();
                }}
                filters={dmc.filters}
                filterOptions={filterOptions.dmcOptions}
                onFiltersChange={dmc.setFilters}
                onResetFilters={dmc.resetFilters}
                hasActiveFilters={dmc.hasActiveFilters}
                totals={dmc.totals}
                onView={setDmcDetails}
                onBookExpense={handleDmcBookExpense}
                onAddEntries={setDmcAllocationRow}
                onCreateReimbursementJV={handleDmcCreateReimbursementJV}
                onDownloadVoucher={dmcActions.downloadVoucher}
              />
            ),
          },
        ]}
      />

      {/* Purchase Expense Details */}
      <PurchaseExpenseDetailsDrawer
        open={!!detailsExpense}
        expense={detailsExpense}
        onClose={() => setDetailsExpense(null)}
      />

      {/* Book Expense */}
      <PurchaseExpenseBookExpenseModal
        open={!!bookExpenseRow}
        expense={bookExpenseRow}
        onClose={handleCloseBookExpense}
        onSuccess={handleBookExpenseSuccess}
      />

      {/* Book Payment */}
      <PurchaseExpenseBookPaymentModal
        open={!!bookPaymentExpense}
        expense={bookPaymentExpense}
        onClose={() => setBookPaymentExpense(null)}
        onSuccess={pe.refresh}
      />

      {/* Cash Allocation / Add Entries */}
      <PurchaseExpenseCashAllocationModal
        open={!!allocationRow}
        row={allocationRow}
        fiscalPeriodId={
          Number(localStorage.getItem('current_fiscal_period_id')) || null
        }
        onClose={() => setAllocationRow(null)}
        onSuccess={cash.refresh}
      />

      {/* DMC Cash Allocation */}
      <DmcCashAllocationModal
        open={!!dmcAllocationRow}
        dmc={dmcAllocationRow}
        fiscalPeriodId={
          Number(localStorage.getItem('current_fiscal_period_id')) || null
        }
        onClose={() => setDmcAllocationRow(null)}
        onSuccess={dmc.refresh}
      />

      {/* DMC Details */}
      <DmcDetailsDrawer
        open={!!dmcDetails}
        dmc={dmcDetails}
        onClose={() => setDmcDetails(null)}
      />

      {/* DMC Book Expense */}
      <DmcBookExpenseModal
        open={!!dmcBookExpenseRow}
        dmc={dmcBookExpenseRow}
        mode={dmcVoucherMode}
        onClose={() => setDmcBookExpenseRow(null)}
        onSuccess={dmc.refresh}
      />
    </div>
  );
}