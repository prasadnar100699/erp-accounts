// src/app/App.tsx
import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

// NEW: React Query imports
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Layout & Public Components
import { Layout } from '../components/layout/Layout';
import { Login } from '../components/Login';
import { Toaster } from 'react-hot-toast';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import SupplierLedger from '../features/ap/SupplierLedger';
const SupplierLedgerPage = lazy(() => import('../features/ap/SupplierLedgerPage'));

// Context
import { useAuth } from '../context/AuthContext';
import { AppRoute } from '../types/types';

// Create ONE global QueryClient instance
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,                    // retry once on failure
      staleTime: 5 * 60 * 1000,   // data fresh for 5 minutes
      gcTime: 10 * 60 * 1000,     // keep in cache 10 minutes
    },
  },
});

// Clean 404 Page (no auto-redirect)
const NotFound = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
    <div className="text-center px-4">
      <h1 className="text-6xl md:text-8xl font-bold text-gray-800 dark:text-gray-100">404</h1>
      <p className="mt-6 text-xl md:text-2xl text-gray-600 dark:text-gray-400">
        Page not found
      </p>
      <p className="mt-3 text-gray-500 dark:text-gray-500 mb-8">
        The page you're looking for doesn't exist or has been moved.
      </p>
      <button
        onClick={() => window.location.href = AppRoute.DASHBOARD}
        className="px-8 py-3 bg-indigo-600 text-white font-medium rounded-lg 
                 hover:bg-indigo-700 transition shadow-md"
      >
        Return to Dashboard
      </button>
    </div>
  </div>
);

// Lazy-loaded pages
const Dashboard = lazy(() => import('../features/dashboard/Dashboard'));
const ChartOfAccounts = lazy(() => import('../features/chart-of-accounts/ChartOfAccounts'));
const GeneralLedger = lazy(() => import('../features/general-ledger/GeneralLedger'));
const JournalEntries = lazy(() => import('../features/general-ledger/JournalEntries'));
const NewJournalVoucher = lazy(() => import('../features/general-ledger/NewJournalVoucher'));
const FXRevaluation = lazy(() => import('../features/fx-revaluation/FXRevaluation'));
const ARAging = lazy(() => import('../features/ar/ARAging'));
const ARDemoModule = lazy(() => import('../features/ar/ARDemoModule'));
const ARReceipts = lazy(() => import('../features/ar/Receipts'));
const Suppliers = lazy(() => import('../features/ap/Suppliers'));
const SupplierDetail = lazy(() => import('../features/ap/SupplierDetail'));
const APAging = lazy(() => import('../features/ap/APAging'));
const ExpenseManagement = lazy(() => import('../features/expenses/ExpenseManagement'));
const TrialBalance = lazy(() => import('../features/reports/TrialBalance'));
const FinancialReports = lazy(() => import('../features/reports/FinancialReports'));
const SyncActions = lazy(() => import('../features/integrations/SyncActions'));
const SyncLogs = lazy(() => import('../features/integrations/SyncLogs'));
const AuditTrail = lazy(() => import('../features/audit/AuditTrail'));
const Settings = lazy(() => import('../features/settings/Settings'));
const AccountingEventConfig = lazy(() => import('../features/accounting/AccountingEventConfig'));
const SupplierPayments = lazy(() => import('../features/ap/SupplierPayments'));
const AddPayment = lazy(() => import('../features/ap/AddPayment'));
const NewExpenseClaim = lazy(() => import('../features/expenses/NewExpenseClaim'));
const SuppliersPaymentRequest = lazy(() => import('../features/approval-request/SuppliersPaymentRequest'));
const ExpensePaymentRequest = lazy(() => import('../features/approval-request/ExpensePaymentRequest'));
const EmployeePaymentRequest = lazy(() => import('../features/approval-request/EmployeePaymentRequest'));

const SupplierInvoiceAgingPage = lazy(() => import('../features/ap/SupplierInvoiceAgingPage'));

const App: React.FC = () => {
  const { isAuthenticated, isAuthReady } = useAuth();

  const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    if (!isAuthReady) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
          <LoadingSpinner size="large" />
        </div>
      );
    }

    return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
  };

  const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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
    // WRAP EVERYTHING in QueryClientProvider
    <QueryClientProvider client={queryClient}>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
            <LoadingSpinner size="large" />
          </div>
        }
      >
        <Routes>
          {/* Public: Login */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />

          {/* Protected routes with Layout */}
          <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            {/* Root → Dashboard */}
            <Route path="/" element={<Navigate to={AppRoute.DASHBOARD} replace />} />

            <Route path={AppRoute.DASHBOARD} element={<Dashboard />} />
            <Route path={AppRoute.CHART_OF_ACCOUNTS} element={<ChartOfAccounts />} />
            <Route path={AppRoute.GENERAL_LEDGER} element={<GeneralLedger />} />
            <Route path={AppRoute.JOURNAL_ENTRIES} element={<JournalEntries />} />
            <Route path={`${AppRoute.JOURNAL_ENTRIES}/new`} element={<NewJournalVoucher />} />
            <Route path={AppRoute.FX_REVALUATION} element={<FXRevaluation />} />
            <Route path={AppRoute.AR_AGING} element={<ARAging />} />
            <Route path={AppRoute.RECEIPTS} element={<ARReceipts />} />
            {/* AR Demo Module Routes */}
            <Route path={AppRoute.AR_DEMO_CUSTOMERS} element={<ARDemoModule />} />
            <Route path="/ar-demo/customers/:id" element={<ARDemoModule />} />
            <Route path={AppRoute.AR_DEMO_LEDGER} element={<ARDemoModule />} />
            <Route path="/ar-demo/ledger/:id" element={<ARDemoModule />} />
            <Route path={AppRoute.AR_DEMO_AGING} element={<ARDemoModule />} />
            <Route path={AppRoute.AR_DEMO} element={<Navigate to={AppRoute.AR_DEMO_CUSTOMERS} replace />} />
            <Route path={AppRoute.SUPPLIERS} element={<Suppliers />} />
            <Route path={AppRoute.SUPPLIER_DETAIL} element={<SupplierDetail />} />
            <Route path={AppRoute.SUPPLIER_PAYMENTS} element={<SupplierPayments />} />
            <Route path={AppRoute.SUPPLIER_LEDGER} element={<SupplierLedger />} />
            <Route path={AppRoute.SUPPLIER_LEDGER_PAGE} element={<SupplierLedgerPage />} />
            <Route path={AppRoute.SUPPLIER_PAYMENT_ADD} element={<AddPayment />} />
            <Route path={AppRoute.AP_AGING} element={<APAging />} />
            <Route path={AppRoute.EXPENSE_CLAIMS} element={<ExpenseManagement type="claim" />} />
            <Route path={AppRoute.EXPENSE_CLAIMS_NEW} element={<NewExpenseClaim />} />
            <Route path={AppRoute.MANUAL_EXPENSES} element={<ExpenseManagement type="manual" />} />
            <Route path={AppRoute.TRIAL_BALANCE} element={<TrialBalance />} />
            <Route path={AppRoute.PROFIT_LOSS} element={<FinancialReports type="PL" />} />
            <Route path={AppRoute.BALANCE_SHEET} element={<FinancialReports type="BS" />} />
            <Route path={AppRoute.CASH_FLOW} element={<FinancialReports type="CF" />} />
            <Route path={AppRoute.SYNC_SALES} element={<SyncActions module="Sales Invoices" />} />
            <Route path={AppRoute.SYNC_PURCHASE} element={<SyncActions module="Purchase Bills" />} />
            <Route path={AppRoute.SYNC_LOGS} element={<SyncLogs />} />
            <Route path={AppRoute.SUPPLIERS_PAYMENT_REQUEST} element={<SuppliersPaymentRequest />} />
            <Route path={AppRoute.EXPENSE_PAYMENT_REQUEST} element={<ExpensePaymentRequest />} />
            <Route path={AppRoute.EMPLOYEE_PAYMENT_REQUEST} element={<EmployeePaymentRequest />} />
            <Route path={AppRoute.AUDIT_TRAIL} element={<AuditTrail />} />
            <Route path={AppRoute.SETTINGS} element={<Settings />} />
            <Route path="/accounting/event-mappings" element={<AccountingEventConfig />} />
            <Route path="/accounting/events" element={<AccountingEventConfig />} />
          </Route>

          {/* 404 - LAST route */}
          <Route path="*" element={<NotFound />} />
        </Routes>

        {/* Global toast notifications */}
        <Toaster position="top-right" richColors />
      </Suspense>
    </QueryClientProvider>
  );
};

export default App;