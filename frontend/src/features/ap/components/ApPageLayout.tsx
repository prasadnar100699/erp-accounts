// frontend/src/features/ap/components/ApPageLayout.tsx
// Shared AP page shell, same structure as the Exoneration page.
import React from 'react';
import { Button, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';

const { Text } = Typography;

interface Props {
  search: React.ReactNode;
  actions?: React.ReactNode;
  count: number;
  loading: boolean;
  onRefresh: () => void;
  filters: React.ReactNode;
  totals?: { label: string; value: React.ReactNode }[];
  legend?: { icon: React.ReactNode; label: string; color: string }[];
  children: React.ReactNode;
}

export function ApPageLayout(p: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: '#fff' }}>
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex flex-wrap items-center gap-3 flex-shrink-0">
        {p.search}
        <Button icon={<ReloadOutlined />} onClick={p.onRefresh} loading={p.loading}>Refresh</Button>
        {p.actions}
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>Showing {p.count}</Text>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 py-2 border-b border-slate-100">{p.filters}</div>
      {p.totals && (
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex flex-wrap items-start gap-x-8 gap-y-1 text-sm">
          {p.totals.map((t) => (
            <div key={t.label} className="flex items-start gap-1.5">
              <Text type="secondary">{t.label}:</Text>
              <Text strong>{t.value}</Text>
            </div>
          ))}
        </div>
      )}
      {p.legend && (
        <div className="flex flex-wrap gap-4 px-5 py-1.5 border-b border-slate-100 text-xs text-slate-500">
          {p.legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1">
              <span style={{ color: l.color }}>{l.icon}</span>{l.label}
            </span>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '0 12px' }}>{p.children}</div>
    </div>
  );
}