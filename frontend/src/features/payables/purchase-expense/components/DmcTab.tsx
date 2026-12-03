// src/features/payables/purchase-expense/components/DmcTab.tsx

import { useMemo, useState } from 'react';
import { Input, Button, Typography, Tabs } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import type { Dmc } from '../types/dmc.types';
import { DmcTable } from './DmcTable';
import { DmcActionLegend } from './DmcActionLegend';
import { DmcFilters } from './DmcFilters';
import type {
  DmcFilterOptions,
  DmcFilters as DmcFilterValues,
} from '../types/filters.types';
import { formatAmount } from '../utils/formatters';
import { isDmcCash } from '../utils/dmc.utils';

const { Text } = Typography;

interface Props {
  data: Dmc[];
  totalCount: number;
  loading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  onRefresh: () => void;
  filters: DmcFilterValues;
  filterOptions: DmcFilterOptions;
  onFiltersChange: (filters: DmcFilterValues) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  totals: {
    total: number;
    reimbursable: number;
  };

  onView: (record: Dmc) => void;
  onBookExpense: (record: Dmc) => void;
  onAddEntries: (record: Dmc) => void;
  onCreateReimbursementJV: (record: Dmc) => void;
  onDownloadVoucher: (record: Dmc) => void;
}

export function DmcTab({
  data,
  totalCount,
  loading,
  search,
  onSearchChange,
  onRefresh,
  filters,
  filterOptions,
  onFiltersChange,
  onResetFilters,
  hasActiveFilters,
  totals,
  onView,
  onBookExpense,
  onAddEntries,
  onCreateReimbursementJV,
  onDownloadVoucher,
}: Props) {
  const [subTab, setSubTab] = useState<'bank' | 'cash'>('bank');

  const bankRows = useMemo(
    () => data.filter((d) => !isDmcCash(d)),
    [data],
  );

  const cashRows = useMemo(
    () => data.filter((d) => isDmcCash(d)),
    [data],
  );

  const activeRows = subTab === 'cash' ? cashRows : bankRows;

  const activeTotals = useMemo(
    () => ({
      total: activeRows.reduce((s, d) => s + Number(d.totalAmount ?? 0), 0),
      reimbursable: activeRows.reduce(
        (s, d) => s + Number(d.reimbursableAmount ?? 0),
        0,
      ),
      cashPaid: activeRows.filter((d) => !!d.cashPaid).length,
      notPaid: activeRows.filter((d) => !d.cashPaid).length,
    }),
    [activeRows],
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Toolbar */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3">
        <Input
          placeholder={
            subTab === 'cash'
              ? 'DMC no, purpose, voucher…'
              : 'DMC no, voucher, purpose, cheque…'
          }
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          allowClear
          style={{ maxWidth: 360 }}
        />

        <Button
          icon={<ReloadOutlined />}
          onClick={onRefresh}
          loading={loading}
        >
          Refresh
        </Button>

        <Text
          type="secondary"
          style={{
            marginLeft: 'auto',
            fontSize: 12,
          }}
        >
          Showing {activeRows.length} of {totalCount}
        </Text>
      </div>

      <DmcFilters
        tab={subTab}
        filters={filters}
        options={filterOptions}
        setFilters={onFiltersChange}
        onReset={onResetFilters}
        hasActiveFilters={hasActiveFilters}
      />

      {/* Action Legend */}
      <DmcActionLegend mode={subTab} />

      {/* Totals for active sub-tab */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm">
        <span>
          <Text type="secondary">Total: </Text>
          <Text strong>{formatAmount(activeTotals.total)}</Text>
        </span>

        <span>
          <Text type="secondary">Reimbursable: </Text>
          <Text strong>{formatAmount(activeTotals.reimbursable)}</Text>
        </span>

        {subTab === 'cash' && (
          <>
            <span>
              <Text type="secondary">Cash Paid: </Text>
              <Text strong style={{ color: '#52c41a' }}>
                {activeTotals.cashPaid}
              </Text>
            </span>
            <span>
              <Text type="secondary">Not Paid: </Text>
              <Text strong style={{ color: '#fa8c16' }}>
                {activeTotals.notPaid}
              </Text>
            </span>
          </>
        )}
      </div>

      {/* Bank / Cheque · Cash sub-tabs (same pattern as Importation Expenses) */}
      <Tabs
        activeKey={subTab}
        onChange={(k) => setSubTab(k as 'bank' | 'cash')}
        style={{ padding: '0 12px' }}
        items={[
          {
            key: 'bank',
            label: `Bank / Cheque (${bankRows.length})`,
            children: (
              <DmcTable
                data={bankRows}
                loading={loading}
                mode="bank"
                onView={onView}
                onBookExpense={onBookExpense}
                onAddEntries={onAddEntries}
                onCreateReimbursementJV={onCreateReimbursementJV}
                onDownloadVoucher={onDownloadVoucher}
              />
            ),
          },
          {
            key: 'cash',
            label: `Cash (${cashRows.length})`,
            children: (
              <DmcTable
                data={cashRows}
                loading={loading}
                mode="cash"
                onView={onView}
                onBookExpense={onBookExpense}
                onAddEntries={onAddEntries}
                onCreateReimbursementJV={onCreateReimbursementJV}
                onDownloadVoucher={onDownloadVoucher}
              />
            ),
          },
        ]}
      />
    </div>
  );
}