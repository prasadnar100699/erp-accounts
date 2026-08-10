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
  <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }}>
    <Space wrap size={8}>
      <Input
        placeholder="Search expense no, invoice, client..."
        prefix={<SearchOutlined />}
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        allowClear
        style={{ width: 260 }}
      />
      <Select
        value={status}
        onChange={onStatusChange}
        style={{ width: 140 }}
        options={[
          { value: 'All', label: 'All Status' },
          { value: 'PAID', label: 'Paid' },
          { value: 'PENDING', label: 'Pending' },
          { value: 'CANCELLED', label: 'Cancelled' },
        ]}
      />
      <RangePicker
        value={dateRange}
        onChange={(vals) => onDateRangeChange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)}
        format="DD-MMM-YYYY"
        style={{ width: 240 }}
      />
      <Select
        placeholder="Client"
        allowClear
        value={client}
        onChange={onClientChange}
        style={{ width: 200 }}
        options={clientOptions}
      />
      <Tooltip title={bookExpenseDisabled ? 'Select an expense row first' : 'Book Expense'}>
        <Button icon={<FileTextOutlined />} onClick={onBookExpense} disabled={bookExpenseDisabled}>
          Book Expense
        </Button>
      </Tooltip>
      <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={refreshing}>
        Refresh
      </Button>
      <Button icon={<DownloadOutlined />} disabled={exportDisabled}>
        Export
      </Button>
    </Space>
  </Card>
);

export default ExpenseToolbar;