// src/features/payables/purchase-expense/components/DmcTab.tsx

import { Input, Button, Typography } from 'antd';
import { SearchOutlined, ReloadOutlined } from '@ant-design/icons';
import type { Dmc } from '../types/dmc.types';
import { DmcTable } from './DmcTable';
import { DmcActionLegend } from './DmcActionLegend';
import { formatAmount } from '../utils/formatters';

const { Text } = Typography;

interface Props {
  data: Dmc[];
  totalCount: number;
  loading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  onRefresh: () => void;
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
  totals,
  onView,
  onBookExpense,
  onAddEntries,
  onCreateReimbursementJV,
  onDownloadVoucher,
}: Props) {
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
          placeholder="DMC no, voucher, purpose, cheque…"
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
          Showing {data.length} of {totalCount}
        </Text>
      </div>

      {/* Action Legend */}
      <DmcActionLegend />

      {/* Totals */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm">
        <span>
          <Text type="secondary">Total: </Text>
          <Text strong>{formatAmount(totals.total)}</Text>
        </span>

        <span>
          <Text type="secondary">Reimbursable: </Text>
          <Text strong>{formatAmount(totals.reimbursable)}</Text>
        </span>
      </div>

      {/* DMC Table */}
      <DmcTable
        data={data}
        loading={loading}
        onView={onView}
        onBookExpense={onBookExpense}
        onAddEntries={onAddEntries}
        onCreateReimbursementJV={onCreateReimbursementJV}
        onDownloadVoucher={onDownloadVoucher}
      />
    </div>
  );
}