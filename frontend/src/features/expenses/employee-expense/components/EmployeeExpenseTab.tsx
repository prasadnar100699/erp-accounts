import { DateRangeFilter } from '../../../../components/common/DateRangeFilter';
import { useMemo, useState } from 'react';
import { Button, Card, ConfigProvider, Input, Popover, Select, Space, Typography } from 'antd';
import {
  ClearOutlined,
  InfoCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { EmployeeExpenseActionLegend } from './EmployeeExpenseActionLegend';
import type {
  AdvanceExpense,
  EmployeeExpenseKind,
  ExpenseClaim,
} from '../types/employeeExpense.types';
import { AdvanceExpenseTable } from './AdvanceExpenseTable';
import { ExpenseClaimTable } from './ExpenseClaimTable';
import { RowColorFilter, rowStateOf } from './RowColorFilter';
import {
  applyBaseFilters,
  belongsToTab,
  createDefaultFilters,
  isDefaultFilters,
  sum,
  type ExpenseFilters,
} from '../utils/employeeExpense.utils';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useFillHeight } from '../hooks/useFillHeight';

const { Text } = Typography;

type Row = AdvanceExpense | ExpenseClaim;

const filterOptions = (values: Array<string | null | undefined>) =>
  [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value.replace(/_/g, ' ') }));

interface Props {
  kind: EmployeeExpenseKind;
  data: Row[];
  totalCount: number;
  loading: boolean;
  search: string;
  onSearchChange: (v: string) => void;
  onRefresh: () => void;
  onView: (record: Row) => void;
  onBookExpense: (record: Row) => void;
  onCreatePayment: (record: Row) => void;
  onDownloadVoucher: (record: Row) => void;
}

export function EmployeeExpenseTab({
  kind,
  data,
  totalCount,
  loading,
  search,
  onSearchChange,
  onRefresh,
  onView,
  onBookExpense,
  onCreatePayment,
  onDownloadVoucher,
}: Props) {
  const [filters, setFilters] = useState<ExpenseFilters>(() => createDefaultFilters());
  const set = (patch: Partial<ExpenseFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const baseRows = useMemo(() => applyBaseFilters(kind, data, filters) as Row[], [kind, data, filters]);
  const approvalStatusOptions = useMemo(
    () =>
      filterOptions(
        data.map((r) =>
          kind === 'advance'
            ? (r as AdvanceExpense).approvalStatus
            : (r as ExpenseClaim).status,
        ),
      ),
    [data, kind],
  );
  const paymentModeOptions = useMemo(
    () => filterOptions(data.map((r) => r.paymentMode)),
    [data],
  );
  const expenseOptions = useMemo(
    () =>
      filterOptions(
        kind === 'advance'
          ? data.flatMap((r) => {
              const advance = r as AdvanceExpense;
              return [advance.expenseName, advance.expenseCategory];
            })
          : data.map((r) => (r as ExpenseClaim).expenseName),
      ),
    [data, kind],
  );
  const fixedCount = useMemo(
    () => baseRows.filter((d) => belongsToTab(d.expenseNature, 'FIXED', d as any)).length,
    [baseRows],
  );
  const variableCount = baseRows.length - fixedCount;

  const natureRows = useMemo(
    () =>
      filters.nature === 'ALL'
        ? baseRows
        : baseRows.filter((d) => belongsToTab(d.expenseNature, filters.nature as any, d as any)),
    [baseRows, filters.nature],
  );
  const rows = useMemo(
    () =>
      filters.rowState === 'ALL'
        ? natureRows
        : natureRows.filter((r) => rowStateOf(r) === filters.rowState),
    [natureRows, filters.rowState],
  );

  const employeeOptions = useMemo(() => {
    const m = new Map<number, string>();
    data.forEach((r) => {
      if (r.employeeId != null) m.set(Number(r.employeeId), r.employeeName || `#${r.employeeId}`);
    });
    return [...m.entries()]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [data]);

  const totals = useMemo(() => {
    if (kind === 'advance') {
      const r = rows as AdvanceExpense[];
      return [
        ['Approved', sum(r, (x) => x.approvedAmount)],
        ['Utilised', sum(r, (x) => x.amountUtilised)],
        ['Outstanding', sum(r, (x) => x.outstandingBalance)],
        ['Paid', sum(r.filter((x) => x.paymentPosted || x.cashPaid), (x) => x.approvedAmount)],
      ] as const;
    }
    const r = rows as ExpenseClaim[];
    return [
      ['Claimed', sum(r, (x) => x.totalClaimAmount)],
      ['Approved', sum(r, (x) => x.totalApprovedAmount)],
      ['Paid', sum(r.filter((x) => x.paymentPosted || x.cashPaid), (x) => x.totalApprovedAmount)],
    ] as const;
  }, [rows, kind]);

  const dirty = !isDefaultFilters(filters) || !!search;
  const { ref: tableWrapRef, y: tableY } = useFillHeight();

  const table =
    kind === 'advance' ? (
      <AdvanceExpenseTable
        data={rows as AdvanceExpense[]}
        loading={loading}
        scrollY={tableY}
        onView={onView}
        onBookExpense={onBookExpense}
        onCreatePayment={onCreatePayment}
        onDownloadVoucher={onDownloadVoucher}
      />
    ) : (
      <ExpenseClaimTable
        data={rows as ExpenseClaim[]}
        loading={loading}
        scrollY={tableY}
        onView={onView}
        onBookExpense={onBookExpense}
        onCreatePayment={onCreatePayment}
        onDownloadVoucher={onDownloadVoucher}
      />
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Filters */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 flex items-center flex-wrap gap-x-2 gap-y-1.5">
        <Input
          size="small"
          placeholder={kind === 'advance' ? 'Expense Advance ID, employee, expense…' : 'Expense Claim no, employee, expense…'}
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          allowClear
          style={{ width: 230 }}
        />
        <Select
          size="small"
          style={{ width: 135 }}
          value={filters.nature}
          onChange={(v) => set({ nature: v as ExpenseFilters['nature'] })}
          options={[
            { value: 'ALL', label: `Nature: All (${baseRows.length})` },
            { value: 'FIXED', label: `Fixed (${fixedCount})` },
            { value: 'VARIABLE', label: `Variable (${variableCount})` },
          ]}
        />
        <Select
          size="small"
          showSearch
          allowClear
          placeholder="Employee"
          optionFilterProp="label"
          style={{ width: 170 }}
          value={filters.employeeId ?? undefined}
          options={employeeOptions}
          onChange={(v) => set({ employeeId: v ?? null })}
        />
        <Select
          size="small"
          showSearch
          allowClear
          optionFilterProp="label"
          placeholder={kind === 'advance' ? 'Approval status' : 'Expense Claim status'}
          style={{ width: 145 }}
          value={filters.approvalStatus ?? undefined}
          options={approvalStatusOptions}
          onChange={(v) => set({ approvalStatus: v ?? null })}
        />
        <Select
          size="small"
          allowClear
          placeholder="Payment mode"
          style={{ width: 130 }}
          value={filters.paymentMode ?? undefined}
          options={paymentModeOptions}
          onChange={(v) => set({ paymentMode: v ?? null })}
        />
        <Select
          size="small"
          showSearch
          allowClear
          optionFilterProp="label"
          placeholder="Expense / category"
          style={{ width: 160 }}
          value={filters.expense ?? undefined}
          options={expenseOptions}
          onChange={(v) => set({ expense: v ?? null })}
        />
        <Select
          size="small"
          style={{ width: 125 }}
          value={filters.accounting}
          onChange={(v) => set({ accounting: v })}
          options={[
            { value: 'ALL', label: 'Accounting: All' },
            { value: 'NOT_BOOKED', label: 'Not booked' },
            { value: 'BOOKED', label: 'Booked' },
          ]}
        />
        <Select
          size="small"
          style={{ width: 120 }}
          value={filters.payment}
          onChange={(v) => set({ payment: v })}
          options={[
            { value: 'ALL', label: 'Payment: All' },
            { value: 'UNPAID', label: 'Not paid' },
            { value: 'PAID', label: 'Paid' },
          ]}
        />
        {kind === 'advance' && (
          <Select
            size="small"
            style={{ width: 115 }}
            value={filters.status}
            onChange={(v) => set({ status: v })}
            options={[
              { value: 'ALL', label: 'Status: All' },
              { value: 'OPEN', label: 'Open' },
              { value: 'OVERDUE', label: 'Overdue' },
              { value: 'CLOSED', label: 'Closed' },
            ]}
          />
        )}
        <DateRangeFilter
          size="small"
          style={{ width: 230 }}
          placeholder={[kind === 'advance' ? 'Created from' : 'Expense Claim from', 'to']}
          value={filters.from && filters.to ? [dayjs(filters.from), dayjs(filters.to)] : null}
          onChange={(d) =>
            set({
              from: d?.[0]?.format('YYYY-MM-DD') ?? null,
              to: d?.[1]?.format('YYYY-MM-DD') ?? null,
            })
          }
        />
        <RowColorFilter
          rows={natureRows}
          value={filters.rowState}
          onChange={(v) => set({ rowState: v })}
        />
        {dirty && (
          <Button
            size="small"
            type="link"
            icon={<ClearOutlined />}
            onClick={() => {
              setFilters(createDefaultFilters());
              onSearchChange('');
            }}
          >
            Clear
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Text type="secondary" style={{ fontSize: 12 }}>
            {rows.length} of {totalCount}
          </Text>
          <Popover
            placement="bottomRight"
            title="Actions"
            content={<EmployeeExpenseActionLegend />}
          >
            <Button size="small" type="text" icon={<InfoCircleOutlined />} />
          </Popover>
          <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
            Refresh
          </Button>
        </div>
      </div>

      {/* Totals */}
      <div className="bg-white border-b border-slate-200 px-3 py-1 flex items-center gap-6" style={{ fontSize: 12 }}>
        {totals.map(([label, value]) => (
          <span key={label}>
            <Text type="secondary" style={{ fontSize: 12 }}>{label}: </Text>
            <Text strong style={{ fontSize: 12 }}>{formatCurrency(value)}</Text>
          </span>
        ))}
      </div>

      <div ref={tableWrapRef}>{table}</div>
    </div>
  );
}