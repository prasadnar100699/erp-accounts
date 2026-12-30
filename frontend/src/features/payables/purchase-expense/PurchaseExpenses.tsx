// src/features/payables/purchase-expense/PurchaseExpenses.tsx
import { useState } from 'react';
import { Tabs, message } from 'antd';
import { useCompany } from '@/context/CompanyContext';
import type { PurchaseExpense } from './types/purchaseExpense.types';
import type { PendingAllocation } from './types/cashAllocation.types';
import type { Dmc } from './types/dmc.types';
import { usePurchaseExpenses } from './hooks/usePurchaseExpenses';
import { useCashPending } from './hooks/useCashPending';
import { useDmcs } from './hooks/useDmcs';
import { usePurchaseExpenseFilters } from './hooks/usePurchaseExpenseFilters';
import { useFilterOptions } from './hooks/useFilterOptions';
import { usePurchaseExpenseActions } from './hooks/usePurchaseExpenseActions';
import { useDmcActions } from './hooks/useDmcActions';
import { ImportationTab } from './components/ImportationTab';
import { PurchaseExpenseDetailsDrawer } from './components/PurchaseExpenseDetailsDrawer';
import PurchaseExpenseBookExpenseModal from './components/PurchaseExpenseBookExpenseModal';
import PurchaseExpenseBookPaymentModal from './components/PurchaseExpenseBookPaymentModal';
import PurchaseExpenseCashAllocationModal from './components/PurchaseExpenseCashAllocationModal';
import { DmcTab } from './components/DmcTab';
import { DmcDetailsDrawer } from './components/DmcDetailsDrawer';
import DmcBookExpenseModal from './components/DmcBookExpenseModal';
import DmcCashAllocationModal from './components/DmcCashAllocationModal';
import './styles/purchase-expense.css';

/** Cash expenses leave the main list once paid, so build one from the allocation row. */
function toExpense(row: PendingAllocation, companyKey: number | null): PurchaseExpense {
  return {
    expenseId: row.expenseId,
    invoiceNumber: row.invoiceNumber ?? null,
    invoiceOrVoucherNumber: row.invoiceNumber ?? null,
    date: row.invoiceDate ?? null,
    amount: row.amount ?? null,
    amountLocal: row.localAmount ?? null,
    currencyCode: row.currencyCode ?? undefined,
    localCurrency: row.localCurrency ?? undefined,
    fxRate: row.exchangeRate ?? null,
    fxRateMissing: row.exchangeRate == null,
    supportingAccountName: row.payeeName ?? undefined,
    paymentMethod: 'CASH',
    status: row.status ?? 'CASH',
    expenseBooked: !!row.expenseBooked,
    expenseVoucherNumber: row.expenseVoucherNumber ?? null,
    expenseJournalEntryId: null,
    paymentId: row.paymentId ?? null,
    paymentStatus: row.isPosted ? 'PAID' : row.status,
    outstandingAmount: row.isPosted ? 0 : (row.amount ?? 0),
    outstandingAmountLocal: row.isPosted ? 0 : (row.localAmount ?? 0),
    companyKey,
    remarks: row.narration ?? null,
    accountType: null,
    active: 1,
    chequeAmount: null,
    chequeNumber: null,
    containerNo: null,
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
  };
}

const currentPeriod = () => Number(localStorage.getItem('current_fiscal_period_id')) || null;

export default function PurchaseExpenses() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const [mainTab, setMainTab] = useState<'pe' | 'dmc'>('pe');
  const [activeTab, setActiveTab] = useState<'bank' | 'cash'>('bank');
  const [details, setDetails] = useState<PurchaseExpense | null>(null);
  const [bookRow, setBookRow] = useState<PurchaseExpense | null>(null);
  const [payRow, setPayRow] = useState<PurchaseExpense | null>(null);
  const [allocationRow, setAllocationRow] = useState<PendingAllocation | null>(null);
  const [dmcDetails, setDmcDetails] = useState<Dmc | null>(null);
  const [dmcBookRow, setDmcBookRow] = useState<Dmc | null>(null);
  const [dmcMode, setDmcMode] = useState<'expense' | 'reimbursement'>('expense');
  const [dmcAllocationRow, setDmcAllocationRow] = useState<Dmc | null>(null);

  const peFilters = usePurchaseExpenseFilters();
  const filterOptions = useFilterOptions(companyKey);
  const pe = usePurchaseExpenses(companyKey, peFilters.bankQuery);
  const cash = useCashPending(companyKey, true, peFilters.cashQuery);
  const dmc = useDmcs(companyKey, true);
  const actions = usePurchaseExpenseActions(pe.refresh);
  const dmcActions = useDmcActions();

  const findExpense = (row: PendingAllocation) =>
    pe.expenses.find((e) => e.expenseId === row.expenseId) ?? toExpense(row, companyKey);

  const openDmcBooking = (record: Dmc, mode: 'expense' | 'reimbursement') => {
    setDmcMode(mode);
    setDmcBookRow(record);
  };

  const refreshList = () => {
    filterOptions.refresh();
    return activeTab === 'cash' ? cash.refresh() : pe.refresh();
  };

  const downloadCashVoucher = (row: PendingAllocation) => {
    if (!row.paymentId) {
      message.error('Payment not found');
      return;
    }
    actions.downloadVoucherByPaymentId(row.paymentId);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <Tabs
        activeKey={mainTab}
        onChange={(k) => setMainTab(k as 'pe' | 'dmc')}
        style={{ padding: '0 12px' }}
        items={[
          {
            key: 'pe',
            label: `Importation Expenses (${pe.expenses.length})`,
            children: (
              <ImportationTab
                tab={activeTab}
                onTabChange={setActiveTab}
                pe={pe}
                cash={cash}
                peFilters={peFilters}
                options={filterOptions.peOptions}
                onRefresh={refreshList}
                onCreate={() => message.info('Create form will be wired in next task')}
                onView={setDetails}
                onBookExpense={setBookRow}
                onCreatePayment={setPayRow}
                onDownloadVoucher={actions.downloadVoucher}
                onCashView={(row) => setDetails(findExpense(row))}
                onCashBook={(row) => setBookRow(findExpense(row))}
                onCashAllocate={setAllocationRow}
                onCashVoucher={downloadCashVoucher}
              />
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
                onRefresh={() => { filterOptions.refresh(); dmc.refresh(); }}
                filters={dmc.filters}
                filterOptions={filterOptions.dmcOptions}
                onFiltersChange={dmc.setFilters}
                onResetFilters={dmc.resetFilters}
                hasActiveFilters={dmc.hasActiveFilters}
                totals={dmc.totals}
                onView={setDmcDetails}
                onBookExpense={(r) => openDmcBooking(r, 'expense')}
                onAddEntries={setDmcAllocationRow}
                onCreateReimbursementJV={(r) => openDmcBooking(r, 'reimbursement')}
                onDownloadVoucher={dmcActions.downloadVoucher}
              />
            ),
          },
        ]}
      />

      <PurchaseExpenseDetailsDrawer open={!!details} expense={details} onClose={() => setDetails(null)} />
      <PurchaseExpenseBookExpenseModal open={!!bookRow} expense={bookRow} onClose={() => setBookRow(null)}
        onSuccess={() => { setBookRow(null); pe.refresh(); cash.refresh(); }} />
      <PurchaseExpenseBookPaymentModal open={!!payRow} expense={payRow} onClose={() => setPayRow(null)}
        onSuccess={pe.refresh} />
      <PurchaseExpenseCashAllocationModal open={!!allocationRow} row={allocationRow}
        fiscalPeriodId={currentPeriod()} onClose={() => setAllocationRow(null)} onSuccess={cash.refresh} />
      <DmcCashAllocationModal open={!!dmcAllocationRow} dmc={dmcAllocationRow}
        fiscalPeriodId={currentPeriod()} onClose={() => setDmcAllocationRow(null)} onSuccess={dmc.refresh} />
      <DmcDetailsDrawer open={!!dmcDetails} dmc={dmcDetails} onClose={() => setDmcDetails(null)} />
      <DmcBookExpenseModal open={!!dmcBookRow} dmc={dmcBookRow} mode={dmcMode}
        onClose={() => setDmcBookRow(null)} onSuccess={dmc.refresh} />
    </div>
  );
}