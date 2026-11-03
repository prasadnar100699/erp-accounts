// One main tab (Advance entries or Expense entries) with Fixed / Variable sub-tabs.
import { useMemo, useState } from 'react';
import { Input, Button, Typography, Tabs } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import { EmployeeExpenseActionLegend } from './EmployeeExpenseActionLegend';
import type {
  AdvanceExpense,
  EmployeeExpenseKind,
  ExpenseClaim,
} from '../types/employeeExpense.types';
import { AdvanceExpenseTable } from './AdvanceExpenseTable';
import { ExpenseClaimTable } from './ExpenseClaimTable';
import { belongsToTab, sum, type NatureTab } from '../utils/employeeExpense.utils';
import { formatAmount } from '@/features/payables/purchase-expense/utils/formatters';

const { Text } = Typography;

type Row = AdvanceExpense | ExpenseClaim;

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
  const [subTab, setSubTab] = useState<NatureTab>('FIXED');

  const fixedRows = useMemo(
    () => data.filter((d) => belongsToTab(d.expenseNature, 'FIXED', d as any)),
    [data]
  );
  const variableRows = useMemo(
    () => data.filter((d) => belongsToTab(d.expenseNature, 'VARIABLE', d as any)),
    [data]
  );
  const activeRows = subTab === 'FIXED' ? fixedRows : variableRows;

  const totals = useMemo(() => {
    if (kind === 'advance') {
      const rows = activeRows as AdvanceExpense[];
      return [
        ['Total Approved', sum(rows, (r) => r.approvedAmount)],
        ['Utilised', sum(rows, (r) => r.amountUtilised)],
        ['Outstanding', sum(rows, (r) => r.outstandingBalance)],
        ['Paid', sum(rows.filter((r) => r.paymentPosted), (r) => r.approvedAmount)],
      ] as const;
    }
    const rows = activeRows as ExpenseClaim[];
    return [
      ['Claimed', sum(rows, (r) => r.totalClaimAmount)],
      ['Approved', sum(rows, (r) => r.totalApprovedAmount)],
      ['Paid', sum(rows.filter((r) => r.paymentPosted), (r) => r.totalApprovedAmount)],
    ] as const;
  }, [activeRows, kind]);

  const renderTable = (rows: Row[]) =>
    kind === 'advance' ? (
      <AdvanceExpenseTable
        data={rows as AdvanceExpense[]}
        loading={loading}
        onView={onView}
        onBookExpense={onBookExpense}
        onCreatePayment={onCreatePayment}
        onDownloadVoucher={onDownloadVoucher}
      />
    ) : (
      <ExpenseClaimTable
        data={rows as ExpenseClaim[]}
        loading={loading}
        onView={onView}
        onBookExpense={onBookExpense}
        onCreatePayment={onCreatePayment}
        onDownloadVoucher={onDownloadVoucher}
      />
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3">
        <Input
          placeholder={
            kind === 'advance'
              ? 'Advance ID, purpose, employee, status…'
              : 'Claim no, purpose, employee, status…'
          }
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          allowClear
          style={{ maxWidth: 360 }}
        />
        <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
          Refresh
        </Button>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {activeRows.length} of {totalCount}
        </Text>
      </div>

      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm">
        {totals.map(([label, value]) => (
          <span key={label}>
            <Text type="secondary">{label}: </Text>
            <Text strong>{formatAmount(value)}</Text>
          </span>
        ))}
      </div>

      <EmployeeExpenseActionLegend />

      <Tabs
        activeKey={subTab}
        onChange={(k) => setSubTab(k as NatureTab)}
        style={{ padding: '0 12px' }}
        items={[
          { key: 'FIXED', label: `Fixed (${fixedRows.length})`, children: renderTable(fixedRows) },
          { key: 'VARIABLE', label: `Variable (${variableRows.length})`, children: renderTable(variableRows) },
        ]}
      />
    </div>
  );
}
