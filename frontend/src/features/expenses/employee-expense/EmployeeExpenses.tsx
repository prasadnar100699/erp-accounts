// src/features/expenses/employee-expense/EmployeeExpenses.tsx
import { useState } from 'react';
import { Tabs } from 'antd';
import { useCompany } from '@/context/CompanyContext';
import { useAdvanceExpenses, useExpenseClaims } from './hooks/useEmployeeExpenses';
import { EmployeeExpenseTab } from './components/EmployeeExpenseTab';
import { EmployeeExpenseDetailsDrawer } from './components/EmployeeExpenseDetailsDrawer';
import { EmployeeExpenseBookExpenseModal } from './components/EmployeeExpenseBookExpenseModal';
import { EmployeeExpensePaymentModal } from './components/EmployeeExpensePaymentModal.tsx';
import { useEmployeePaymentActions } from './hooks/useEmployeePaymentActions';
import type {
  AdvanceExpense,
  EmployeeExpenseKind,
  ExpenseClaim,
  EmployeePaymentVoucher,
} from './types/employeeExpense.types';

import '@/features/payables/purchase-expense/styles/purchase-expense.css';
import EmployeePaymentVoucherPrint from './components/EmployeePaymentVoucherPrint';

export default function EmployeeExpenses() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;
  const payActions = useEmployeePaymentActions();

  const [voucher, setVoucher] = useState<EmployeePaymentVoucher | null>(null);

  const [mainTab, setMainTab] = useState<EmployeeExpenseKind>('claim');
  const advances = useAdvanceExpenses(companyKey, mainTab === 'advance');
  const claims = useExpenseClaims(companyKey, mainTab === 'claim');

  const [detail, setDetail] = useState<{ kind: EmployeeExpenseKind; id: number } | null>(null);

  const [bookRow, setBookRow] = useState<
    | { kind: 'advance'; record: AdvanceExpense }
    | { kind: 'claim'; record: ExpenseClaim }
    | null
  >(null);

  const [payRow, setPayRow] = useState<
    | { kind: 'advance'; record: AdvanceExpense }
    | { kind: 'claim'; record: ExpenseClaim }
    | null
  >(null);

  const handleBooked = () => {
    if (bookRow?.kind === 'claim') {
      claims.markBooked(bookRow.record.id);
      void claims.refresh();
    } else if (bookRow?.kind === 'advance') {
      advances.markBooked(bookRow.record.id);
      void advances.refresh();
    }
  };

  const handlePaid = () => {
    if (payRow?.kind === 'claim') {
      claims.markPaid(payRow.record.id);
      void claims.refresh();
    } else if (payRow?.kind === 'advance') {
      advances.markPaid(payRow.record.id);
      void advances.refresh();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      <Tabs
        size="small"
        activeKey={mainTab}
        onChange={(k) => setMainTab(k as EmployeeExpenseKind)}
        style={{ padding: '0 12px' }}
        items={[
          {
            key: 'claim',
            label: `Expense Entries (${claims.items.length})`,
            children: (
              <EmployeeExpenseTab
                kind="claim"
                data={claims.filtered}
                totalCount={claims.items.length}
                loading={claims.loading}
                search={claims.search}
                onSearchChange={claims.setSearch}
                onRefresh={claims.refresh}
                onView={(r) => setDetail({ kind: 'claim', id: r.id })}
                onBookExpense={(r) => setBookRow({ kind: 'claim', record: r as ExpenseClaim })}
                onCreatePayment={(r) => setPayRow({ kind: 'claim', record: r as ExpenseClaim })}
                onDownloadVoucher={(r) =>
                  payActions.loadVoucher('claim', r as ExpenseClaim).then((v) => v && setVoucher(v))
                }
              />
            ),
          },
          {
            key: 'advance',
            label: `Advance Expense Entries (${advances.items.length})`,
            children: (
              <EmployeeExpenseTab
                kind="advance"
                data={advances.filtered}
                totalCount={advances.items.length}
                loading={advances.loading}
                search={advances.search}
                onSearchChange={advances.setSearch}
                onRefresh={advances.refresh}
                onView={(r) => setDetail({ kind: 'advance', id: r.id })}
                onBookExpense={(r) => setBookRow({ kind: 'advance', record: r as AdvanceExpense })}
                onCreatePayment={(r) => setPayRow({ kind: 'advance', record: r as AdvanceExpense })}
                onDownloadVoucher={(r) =>
                  payActions.loadVoucher('advance', r as AdvanceExpense).then((v) => v && setVoucher(v))
                }
              />
            ),
          },
        ]}
      />

      <EmployeeExpenseDetailsDrawer
        open={!!detail}
        kind={detail?.kind ?? 'advance'}
        recordId={detail?.id ?? null}
        onClose={() => setDetail(null)}
      />

      <EmployeeExpenseBookExpenseModal
        open={!!bookRow}
        kind={bookRow?.kind ?? 'advance'}
        record={bookRow?.record ?? null}
        onClose={() => setBookRow(null)}
        onSuccess={handleBooked}
      />

      <EmployeeExpensePaymentModal
        open={!!payRow}
        kind={payRow?.kind ?? 'advance'}
        record={payRow?.record ?? null}
        onClose={() => setPayRow(null)}
        onSuccess={handlePaid}
      />

      <EmployeePaymentVoucherPrint
        open={!!voucher}
        voucher={voucher}
        onClose={() => setVoucher(null)}
      />
    </div>
  );
}
