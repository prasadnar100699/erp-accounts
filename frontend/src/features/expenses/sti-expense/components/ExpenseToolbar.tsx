import { DateRangeFilter } from '../../../../components/common/DateRangeFilter';
// src/features/expenses/sti-expense/components/ExpenseToolbar.tsx
import React from 'react';
import { Card, Space, Input, Select, DatePicker, Button, Tooltip } from 'antd';
import { SearchOutlined, ReloadOutlined, DownloadOutlined, FileTextOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { PaymentStatus } from '../types/expense.types';

const { RangePicker } = DatePicker;

interface ExpenseToolbarProps {
  search: string;
  onSearchChange: (v: string) => void;
  status: PaymentStatus | 'All';
  onStatusChange: (v: PaymentStatus | 'All') => void;
  client: string | null;
  onClientChange: (v: string | null) => void;
  clientOptions: { value: string; label: string }[];
  dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null;
  onDateRangeChange: (v: [dayjs.Dayjs, dayjs.Dayjs] | null) => void;
  onBookExpense: () => void;
  bookExpenseDisabled?: boolean;
  onRefresh: () => void;
  refreshing?: boolean;
  exportDisabled?: boolean;
}

const ExpenseToolbar: React.FC<ExpenseToolbarProps> = ({
  search,
  onSearchChange,
  status,
  onStatusChange,
  client,
  onClientChange,
  clientOptions,
  dateRange,
  onDateRangeChange,
  onBookExpense,
  bookExpenseDisabled,
  onRefresh,
  refreshing,
  exportDisabled,
}) => (
  <Card
    size="small"
    style={{ marginBottom: 4, borderRadius: 8 }}
    styles={{ body: { padding: '8px 10px' } }}
  >
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <Space wrap={false} size={6} style={{ width: 'max-content', minWidth: '100%' }}>
        <Input
          size="small"
          placeholder="Search expense no, invoice, client…"
          prefix={<SearchOutlined />}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          allowClear
          style={{ width: 220 }}
        />
        <Select
          size="small"
          value={status}
          onChange={onStatusChange}
          style={{ width: 120 }}
          options={[
            { value: 'All', label: 'All Status' },
            { value: 'PAID', label: 'Paid' },
            { value: 'PENDING', label: 'Pending' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ]}
        />
        <DateRangeFilter
          size="small"
          value={dateRange}
          onChange={(vals) => onDateRangeChange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)}
          format="DD/MM/YYYY"
          style={{ width: 220 }}
        />
        <Select
          size="small"
          placeholder="Client (all)"
          allowClear
          showSearch
          optionFilterProp="label"
          value={client}
          onChange={onClientChange}
          style={{ width: 190 }}
          options={clientOptions}
        />
        <Tooltip title={bookExpenseDisabled ? 'Select an expense row first' : 'Book Expense'}>
          <Button
            size="small"
            type="primary"
            icon={<FileTextOutlined />}
            onClick={onBookExpense}
            disabled={bookExpenseDisabled}
          >
            Book Expense
          </Button>
        </Tooltip>
        <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh} loading={refreshing}>
          Refresh
        </Button>
        <Button size="small" icon={<DownloadOutlined />} disabled={exportDisabled}>
          Export
        </Button>
      </Space>
    </div>
  </Card>
);

export default ExpenseToolbar;