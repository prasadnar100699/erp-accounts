import { Input, Button, Space } from 'antd';
import { SearchOutlined, ReloadOutlined, PlusOutlined, DownloadOutlined } from '@ant-design/icons';
import type { PurchaseExpenseFilters } from '../types/purchaseExpense.types';

interface Props {
  total: number;
  onRefresh: () => void;
  onCreate: () => void;
  onExport: () => void;
  search: string;
  onSearchChange: (v: string) => void;
  loading?: boolean;
}

export function PurchaseExpenseToolbar({
  total,
  onRefresh,
  onCreate,
  onExport,
  search,
  onSearchChange,
  loading,
}: Props) {
  return (
    <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3 flex-shrink-0">
      <Input
        placeholder="Invoice, container, account, remarks…"
        prefix={<SearchOutlined className="text-slate-400" />}
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        allowClear
        style={{ maxWidth: 360 }}
      />
      <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
        Refresh
      </Button>
      <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
        New Purchase Expense
      </Button>
      <Button
        icon={<DownloadOutlined />}
        onClick={onExport}
        disabled={total === 0}
        style={{ marginLeft: 'auto', color: '#059669', borderColor: '#a7f3d0', background: '#ecfdf5' }}
      >
        Export CSV
      </Button>
    </div>
  );
}