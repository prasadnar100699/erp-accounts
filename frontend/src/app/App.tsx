// src/app/App.tsx
import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';

// React Query
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Layout & Public Components
import { Layout } from '../components/layout/Layout';
import { Login } from '../components/Login';
import { Toaster } from 'react-hot-toast';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { CurrencyFormattingProvider } from '../components/common/CurrencyFormattingProvider';

// Context & Types
import { useAuth } from '../context/AuthContext';
import { AppRoute } from '../types/types';

// Global QueryClient
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
    },
  },
});

// 404 Page
const NotFound = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
    <div className="text-center px-4">
      <h1 className="text-6xl md:text-8xl font-bold text-gray-800 dark:text-gray-100">404</h1>
      <p className="mt-6 text-xl md:text-2xl text-gray-600 dark:text-gray-400">Page not found</p>
      <p className="mt-3 text-gray-500 dark:text-gray-500 mb-8">
        The page you're looking for doesn't exist or has been moved.
      </p>
      <button
        onClick={() => (window.location.href = AppRoute.DASHBOARD)}
        className="px-8 py-3 bg-indigo-600 text-white font-medium rounded-lg hover:bg-indigo-700 transition shadow-md"
      >
        Return to Dashboard
      </button>
    </div>
  </div>
);

// ─── Lazy-loaded pages ────────────────────────────────────────────────────────

const Dashboard                 = lazy(() => import('../features/dashboard/Dashboard'));
const ChartOfAccounts           = lazy(() => import('../features/chart-of-accounts/ChartOfAccounts'));
const GeneralLedger             = lazy(() => import('../features/general-ledger/GeneralLedger'));
const VouchersList              = lazy(() => import('../features/vouchers/components/VouchersList'));
const NewJournalVoucher         = lazy(() => import('../features/vouchers/components/NewJournalVoucher'));
const NewReceiptVoucher         = lazy(() => import('../features/vouchers/components/NewReceiptVoucher'));
const NewPaymentVoucher         = lazy(() => import('../features/vouchers/components/NewPaymentVoucher'));
const ContraVoucher             = lazy(() => import('../features/vouchers/components/ContraVoucher'));
const FXRevaluation             = lazy(() => import('../features/fx-revaluation/FXRevaluation'));

// ── NEW ──
const AccountingPostingCenter   = lazy(() => import('../features/accounting-posting/AccountingPostingCenter'));
const SalesCreditNotes          = lazy(() => import('../features/sales-credit-note/SalesCreditNotes'));


// ── NEW: Cashier ──
// ── NEW: Cashier ──
const CashDesk                 = lazy(() => import('../features/cashier/CashDesk'));
const CashierOtherCashReceivedPage = lazy(() => import('../features/cashier/CashierOtherCashReceivedPage'));
const AccountsOtherCashReceivedPage = lazy(() => import('../features/cashier/AccountsOtherCashReceivedPage'));
const CashHistory              = lazy(() => import('../features/cashier/CashHistory'));
const CashExpenses             = lazy(() => import('../features/cashier/CashExpenses'));
const StiCash                  = lazy(() => import('../features/cashier/StiCash'));
const CashImportationExpenses  = lazy(() => import('../features/cashier/CashImportationExpenses'));
const CashHandoverPage         = lazy(() => import('../features/cashier/CashHandover'));
const SalesCreditNoteCashPage  = lazy(() => import('../features/cashier/SalesCreditNoteCash'));
const CreditClientPaymentListPage = lazy(() => import('../features/cashier/credit-client-payments/CreditClientPaymentListPage'));
const CreditClientPaymentFormPage = lazy(() => import('../features/cashier/credit-client-payments/CreditClientPaymentFormPage'));
const CreditClientPaymentViewPage = lazy(() => import('../features/cashier/credit-client-payments/CreditClientPaymentViewPage'));


const ARReceipts                = lazy(() => import('../features/ar/Receipts'));
const ARClientsPage             = lazy(() => import('../features/ar/ARClientsPage'));
const ARCustomerDetails         = lazy(() => import('../features/ar/ARCustomerDetails'));
const ARAgingPage               = lazy(() => import('../features/ar/ARAgingPage'));
const PurchaseInvoices          = lazy(() => import('../features/ap/PurchaseInvoices'));
const APAging                   = lazy(() => import('../features/ap/APAging'));
const TrialBalance              = lazy(() => import('../features/reports/TrialBalance'));
const ExpensePaymentReport      = lazy(() => import('../features/reports/ExpensePaymentReport'));
const ForeignCurrencyPaymentsReport = lazy(() => import('../features/reports/ForeignCurrencyPaymentsReport'));
const PayablesReceivablesReport = lazy(() => import('../features/reports/PayablesReceivablesReport'));
const DailyCashReport           = lazy(() => import('../features/reports/DailyCashReport'));
const AuditTrail                = lazy(() => import('../features/audit/AuditTrail'));
const Settings                  = lazy(() => import('../features/settings/Settings'));
const AccountingEventConfig     = lazy(() => import('../features/accounting/AccountingEventConfig'));
const SupplierPayments          = lazy(() => import('../features/ap/SupplierPayments'));
const SupplierLedger            = lazy(() => import('../features/ap/SupplierLedger'));
const AddPayment                = lazy(() => import('../features/ap/AddPayment'));
const AgentInvoices             = lazy(() => import('../features/payables/AgentInvoices'));
const PurchaseExpenses          = lazy(() => import('../features/payables/purchase-expense/PurchaseExpenses'));
const STIExpensesPage           = lazy(() => import('../features/expenses/sti-expense/STIExpenses'));
const ExonerationPage           = lazy(() => import('../features/expenses/exoneration/Exoneration'));
const ProfitAndLoss             = lazy(() => import('../features/reports/ProfitAndLoss'));
const BalanceSheet              = lazy(() => import('../features/reports/BalanceSheet'));
const CashFlowStatement         = lazy(() => import('../features/reports/CashFlowStatement'));
const SalesReport               = lazy(() => import('../features/sales-reports/CashSalesReport'));
const CreditSalesReport         = lazy(() => import('../features/sales-reports/CreditSalesReport'));
const ClientSalesReport          = lazy(() => import('../features/sales-reports/ClientSalesReport'));
const BankPayroll               = lazy(() => import('../features/payroll/BankPayroll'));
const EmployeeExpenses          = lazy(() => import('../features/expenses/employee-expense/EmployeeExpenses'));
const FixedAssets                = lazy(() => import('../features/fixed-assets/FixedAssets'));

const SupplierRedirect = () => {
  const { id } = useParams();
  return <Navigate to={`/payables/invoices?supplier=${id}`} replace />;
};

// ─── App ──────────────────────────────────────────────────────────────────────

const App: React.FC = () => {
  const { isAuthenticated, isAuthReady } = useAuth();

  const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
    if (!isAuthReady) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
          <LoadingSpinner size="large" />
        </div>
      );
    }
    return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
  };

  const PublicRoute = ({ children }: { children: React.ReactNode }) => {
    if (!isAuthReady) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
          <LoadingSpinner size="large" />
        </div>
      );
    }
    return isAuthenticated ? <Navigate to={AppRoute.DASHBOARD} replace /> : <>{children}</>;
  };

  return (
    <QueryClientProvider client={queryClient}>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
            <LoadingSpinner size="large" />
          </div>
        }
      >
        <Routes>
          {/* Public routes */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />

          {/* Protected routes – all wrapped in Layout */}
          <Route element={<ProtectedRoute><CurrencyFormattingProvider><Layout /></CurrencyFormattingProvider></ProtectedRoute>}>
            {/* Dashboard */}
            <Route path={AppRoute.DASHBOARD} element={<Dashboard />} />

            {/* ── Accounting ──────────────────────────────────────────────── */}
            <Route path="/accounting">
              <Route path="coa"              element={<ChartOfAccounts />} />
              <Route path="ledger"           element={<GeneralLedger />} />
              <Route path="vouchers/*"       element={<VouchersList />} />
              <Route path="fx-revaluation"   element={<FXRevaluation />} />
              <Route path="events"           element={<AccountingEventConfig />} />
              <Route path="event-mappings"   element={<AccountingEventConfig />} />

              {/* ── NEW: Accounting Posting Center ── */}
              <Route path="posting-center"   element={<AccountingPostingCenter />} />
              <Route path="sales-credit-notes" element={<SalesCreditNotes />} />
              <Route path="fixed-assets" element={<FixedAssets />} />
              <Route path="other-cash-received" element={<AccountsOtherCashReceivedPage />} />
              <Route path="other-cash-received/:id" element={<AccountsOtherCashReceivedPage />} />

              {/* ── NEW: Payroll ── */}
              <Route path="payroll"          element={<BankPayroll />} />
              <Route path="employee-expenses" element={<EmployeeExpenses />} />
            </Route>

            {/* ── Receivables ─────────────────────────────────────────────── */}
            <Route path="/receivables">
              <Route path="customers"        element={<ARClientsPage />} />
              <Route path="customers/:id"    element={<ARCustomerDetails />} />
              <Route path="receipts"         element={<ARReceipts />} />
              <Route path="aging"            element={<ARAgingPage />} />
            </Route>

            {/* ── Payables ────────────────────────────────────────────────── */}
            <Route path="/payables">
              <Route path="invoices"         element={<PurchaseInvoices />} />
              <Route path="suppliers"        element={<Navigate to="/payables/invoices" replace />} />
              <Route path="suppliers/:id"    element={<SupplierRedirect />} />
              <Route path="payments"         element={<SupplierPayments />} />
              <Route path="payments/:id/add" element={<AddPayment />} />
              <Route path="suppliers/supplier-ledger" element={<SupplierLedger />} />
              <Route path="aging"            element={<APAging />} />
              <Route path="agent-invoices"   element={<AgentInvoices />} />
              <Route path="purchase-expenses" element={<PurchaseExpenses />} />
            </Route>

            {/* ── Reports ─────────────────────────────────────────────────── */}
            <Route path="/reports">
              <Route path="trial-balance"    element={<TrialBalance />} />
              <Route path="profit-loss"      element={<ProfitAndLoss />} />
              <Route path="balance-sheet"    element={<BalanceSheet />} />
              <Route path="cash-flow"        element={<CashFlowStatement />} />
              <Route path="sales"            element={<SalesReport />} />
              <Route path="credit-sales"     element={<CreditSalesReport />} />
              <Route path="expense-payments" element={<ExpensePaymentReport />} />
              <Route path="foreign-currency-payments" element={<ForeignCurrencyPaymentsReport />} />
              <Route path="payables-receivables" element={<PayablesReceivablesReport />} />
              <Route path="daily-cash"       element={<DailyCashReport />} />
            </Route>

            {/* ── Expenses ────────────────────────────────────────────────── */}
            <Route path="/expenses">
              <Route path="sti-expenses"   element={<STIExpensesPage />} />  
              <Route path="exoneration"    element={<ExonerationPage />} />
            </Route>

            {/* ── Cashier ─────────────────────────────────────────────────── */}
            <Route path="/cashier">
              <Route path="cash-desk"      element={<CashDesk />} />
              <Route path="other-cash-received" element={<CashierOtherCashReceivedPage />} />
              <Route path="other-cash-received/:id" element={<CashierOtherCashReceivedPage />} />
              <Route path="client-sales-report" element={<ClientSalesReport />} />
              <Route path="cash-expenses"  element={<CashExpenses />} />
              <Route path="cash-history"   element={<CashHistory />} />
              <Route path="sti-cash"       element={<StiCash />} />
              <Route path="cash-importation-expenses" element={<CashImportationExpenses />} />
              <Route path="handovers" element={<CashHandoverPage />} />
              <Route path="daily-cash-reports" element={<DailyCashReport />} />
              <Route path="sales-credit-note-cash" element={<SalesCreditNoteCashPage />} />
              <Route path="customer-receipts" element={<CreditClientPaymentListPage />} />
              <Route path="credit-client-payments">
                <Route index element={<CreditClientPaymentListPage />} />
                <Route path="new" element={<CreditClientPaymentFormPage />} />
                <Route path=":id" element={<CreditClientPaymentViewPage />} />
              </Route>
            </Route>

            {/* ── System ──────────────────────────────────────────────────── */}
            <Route path={AppRoute.AUDIT_TRAIL}      element={<AuditTrail />} />
            <Route path={AppRoute.SETTINGS}          element={<Settings />} />
            <Route path="/settings/fiscal-periods"   element={<Settings />} />

          </Route>

          {/* 404 */}
          <Route path="*" element={<NotFound />} />
        </Routes>

        <Toaster position="top-right" richColors />
      </Suspense>
    </QueryClientProvider>
  );
};

export default App;