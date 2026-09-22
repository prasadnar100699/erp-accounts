import { useState } from 'react';
import { Tabs, message } from 'antd';
import { useCompany } from '@/context/CompanyContext';
import type { PurchaseExpense } from './types/purchaseExpense.types';
import type { PendingAllocation } from './types/cashAllocation.types';
import { usePurchaseExpenses } from './hooks/usePurchaseExpenses';
import { useCashPending } from './hooks/useCashPending';
import { useDmcs } from './hooks/useDmcs';
import {
  usePurchaseExpenseActions,
  type ConfirmPaymentTarget,
} from './hooks/usePurchaseExpenseActions';
import { exportPurchaseExpensesCsv } from './utils/exportCsv';
import { PurchaseExpenseToolbar } from './components/PurchaseExpenseToolbar';
import { PurchaseExpenseFilters } from './components/PurchaseExpenseFilters';
import { PurchaseExpenseTotalsStrip } from './components/PurchaseExpenseTotalsStrip';
import { PurchaseExpenseActionLegend } from './components/PurchaseExpenseActionLegend';
import { PurchaseExpenseCashSummary } from './components/PurchaseExpenseCashSummary';
import { PurchaseExpenseTable } from './components/PurchaseExpenseTable';
import { PurchaseExpenseCashAllocationTable } from './components/PurchaseExpenseCashAllocationTable';
import { PurchaseExpenseDetailsDrawer } from './components/PurchaseExpenseDetailsDrawer';
import { DmcTab } from './components/DmcTab';
import PurchaseExpenseBookPaymentModal from './components/PurchaseExpenseBookPaymentModal';
import PurchaseExpensePaymentConfirmationModal from './components/PurchaseExpensePaymentConfirmationModal';
import PurchaseExpenseCashAllocationModal from './components/PurchaseExpenseCashAllocationModal';
import './styles/purchase-expense.css';

export default function PurchaseExpenses() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const [mainTab, setMainTab] = useState<'pe' | 'dmc'>('pe');
  const [activeTab, setActiveTab] = useState<'bank' | 'cash'>('bank');

  // ── Data ────────────────────────────────────────────────────────────────
  const pe = usePurchaseExpenses(companyKey);
  const cash = useCashPending(companyKey, activeTab === 'cash');
  const dmc = useDmcs(companyKey, mainTab === 'dmc');
  const actions = usePurchaseExpenseActions(pe.refresh);

  // ── Modal / drawer state ────────────────────────────────────────────────
  const [detailsExpense, setDetailsExpense] = useState<PurchaseExpense | null>(null);
  const [bookPaymentExpense, setBookPaymentExpense] = useState<PurchaseExpense | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmPaymentTarget | null>(null);
  const [allocationRow, setAllocationRow] = useState<PendingAllocation | null>(null);

  // ── Handlers ────────────────────────────────────────────────────────────
  const handleCreate = () => message.info('Create form will be wired in next task');

  const handleRefresh = () => {
    if (mainTab === 'dmc') return dmc.refresh();
    if (activeTab === 'cash') return cash.refresh();
    return pe.refresh();
  };

  const handleCreatePayment = (record: PurchaseExpense) => {
    if ((record.paymentMethod || '').toUpperCase() === 'CASH') {
      message.info('Use the Cash Allocation tab for cash payments');
      return;
    }
    setBookPaymentExpense(record);
  };

  const handleConfirmPayment = async (record: PurchaseExpense) => {
    const target = await actions.prepareConfirmPayment(record);
    if (target) setConfirmTarget(target);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <Tabs
        activeKey={mainTab}
        onChange={(key) => setMainTab(key as 'pe' | 'dmc')}
        style={{ padding: '0 12px 0' }}
        items={[
          {
            key: 'pe',
            label: `Purchase Expenses (${pe.expenses.length})`,
            children: (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <PurchaseExpenseToolbar
                  total={pe.filtered.length}
                  onRefresh={handleRefresh}
                  onCreate={handleCreate}
                  onExport={() => exportPurchaseExpensesCsv(pe.filtered)}
                  search={pe.search}
                  onSearchChange={pe.setSearch}
                  loading={pe.loading}
                />

                <PurchaseExpenseFilters
                  filters={pe.filters}
                  setFilters={pe.setFilters}
                  onReset={pe.resetAll}
                  hasActiveFilters={pe.hasActiveFilters}
                />

                <PurchaseExpenseTotalsStrip
                  totalAmount={pe.totals.totalAmount}
                  outstanding={pe.totals.outstanding}
                  shown={pe.filtered.length}
                  total={pe.expenses.length}
                />

                {activeTab === 'bank' && <PurchaseExpenseActionLegend />}
                {activeTab === 'cash' && (
                  <PurchaseExpenseCashSummary
                    pendingCount={cash.cashPending.length}
                    localTotal={cash.localTotal}
                  />
                )}

                <Tabs
                  activeKey={activeTab}
                  onChange={(key) => setActiveTab(key as 'bank' | 'cash')}
                  items={[
                    {
                      key: 'bank',
                      label: 'Bank / Cheque',
                      children: (
                        <PurchaseExpenseTable
                          data={pe.filtered}
                          loading={pe.loading}
                          hasFilters={pe.hasActiveFilters}
                          slipGeneratingId={actions.slipGeneratingId}
                          onResetFilters={pe.resetAll}
                          onCreate={handleCreate}
                          onView={setDetailsExpense}
                          onCreatePayment={handleCreatePayment}
                          onGenerateBankSlip={actions.confirmGenerateBankSlip}
                          onDownloadBankSlip={actions.downloadBankSlip}
                          onConfirmPayment={handleConfirmPayment}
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
                        <PurchaseExpenseCashAllocationTable
                          data={cash.cashPending}
                          loading={cash.loading}
                          onAddEntries={setAllocationRow}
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
                onRefresh={dmc.refresh}
                totals={dmc.totals}
              />
            ),
          },
        ]}
      />

      {/* Drawers & modals – outside the tabs so they work from any tab */}
      <PurchaseExpenseDetailsDrawer
        open={!!detailsExpense}
        expense={detailsExpense}
        onClose={() => setDetailsExpense(null)}
      />

      <PurchaseExpenseBookPaymentModal
        open={!!bookPaymentExpense}
        expense={bookPaymentExpense}
        onClose={() => setBookPaymentExpense(null)}
        onSuccess={pe.refresh}
      />

      <PurchaseExpensePaymentConfirmationModal
        open={!!confirmTarget}
        paymentId={confirmTarget?.paymentId ?? null}
        invoiceNo={confirmTarget?.invoiceNumber ?? undefined}
        onClose={() => setConfirmTarget(null)}
        onSuccess={pe.refresh}
      />

      <PurchaseExpenseCashAllocationModal
        open={!!allocationRow}
        row={allocationRow}
        fiscalPeriodId={Number(localStorage.getItem('current_fiscal_period_id')) || null}
        onClose={() => setAllocationRow(null)}
        onSuccess={cash.refresh}
      />
    </div>
  );
}