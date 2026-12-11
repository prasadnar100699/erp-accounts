import { useState } from 'react';
import { Button, Input, Space, Typography } from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useCompany } from '@/context/CompanyContext';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { DateRangeFilter } from '@/features/payables/purchase-expense/components/DateRangeFilter';
import { FilterSelect } from '@/features/payables/purchase-expense/components/FilterSelect';
import { PurchaseExpenseActionLegend } from '@/features/payables/purchase-expense/components/PurchaseExpenseActionLegend';
import PurchaseExpenseBookExpenseModal from '@/features/payables/purchase-expense/components/PurchaseExpenseBookExpenseModal';
import PurchaseExpenseBookPaymentModal from '@/features/payables/purchase-expense/components/PurchaseExpenseBookPaymentModal';
import { formatAmount } from '@/features/payables/purchase-expense/utils/formatters';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';

import { useExonerations } from './hooks/useExonerations';
import { useExonerationActions } from './hooks/useExonerationActions';
import { ExonerationTable } from './components/ExonerationTable';
import { ExonerationDetailsDrawer } from './components/ExonerationDetailsDrawer';

const { Text } = Typography;

export default function Exoneration() {
  const company = useCompany();
  const companyKey = company?.company_key ?? null;

  const { items, loading, filters, setFilters, resetFilters, totals, refresh } =
    useExonerations(companyKey);
  const { downloadVoucher } = useExonerationActions();

  const [detailsRow, setDetailsRow] = useState<PurchaseExpense | null>(null);
  const [bookExpenseRow, setBookExpenseRow] = useState<PurchaseExpense | null>(null);
  const [bookPaymentRow, setBookPaymentRow] = useState<PurchaseExpense | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      {/* Toolbar */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3 flex-shrink-0">
        <Input
          placeholder="Reference, cheque, container, remarks…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          allowClear
          style={{ maxWidth: 360 }}
        />
        <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
          Refresh
        </Button>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {items.length}
        </Text>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 px-5 py-2 border-b border-slate-100 bg-white">
        <DateRangeFilter
          from={filters.dateFrom}
          to={filters.dateTo}
          onChange={(dateFrom, dateTo) =>
            setFilters({ ...filters, dateFrom, dateTo })
          }
        />
        <FilterSelect
          value={filters.status}
          allLabel="All Status"
          onChange={(status) => setFilters({ ...filters, status })}
          options={[
            { value: 'NOT_BOOKED', label: 'Not Booked' },
            { value: 'EXPENSE_BOOKED', label: 'Expense Booked' },
            { value: 'POSTED', label: 'Posted' },
            { value: 'PAID', label: 'Paid' },
          ]}
        />
        <Button size="small" onClick={resetFilters}>
          Reset
        </Button>
      </div>

      {/* Totals */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm">
        <Space size="large">
          <span>
            <Text type="secondary">Total Exoneration: </Text>
            <Text strong>{formatAmount(totals.totalAmount)}</Text>
          </span>
          <span>
            <Text type="secondary">Total Penalty: </Text>
            <Text strong>{formatAmount(totals.penaltyAmount)}</Text>
          </span>
        </Space>
      </div>

      <PurchaseExpenseActionLegend />

      <div style={{ flex: 1, overflow: 'hidden', padding: '0 12px' }}>
        <ExonerationTable
          data={items}
          loading={loading}
          onView={setDetailsRow}
          onBookExpense={setBookExpenseRow}
          onCreatePayment={setBookPaymentRow}
          onDownloadVoucher={downloadVoucher}
        />
      </div>

      <ExonerationDetailsDrawer
        open={!!detailsRow}
        exoneration={detailsRow}
        onClose={() => setDetailsRow(null)}
      />

      <PurchaseExpenseBookExpenseModal
        open={!!bookExpenseRow}
        expense={bookExpenseRow}
        onClose={() => setBookExpenseRow(null)}
        onSuccess={() => {
          setBookExpenseRow(null);
          refresh();
        }}
      />

      <PurchaseExpenseBookPaymentModal
        open={!!bookPaymentRow}
        expense={bookPaymentRow}
        onClose={() => setBookPaymentRow(null)}
        onSuccess={refresh}
      />
    </div>
  );
}
