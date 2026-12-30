// frontend/src/features/ap/components/ApPageLayout.tsx
// Shared AP page shell, same structure as the Exoneration page.
import React, { useLayoutEffect, useRef } from 'react';
import { Button, Card, Popover, Tabs, Typography } from 'antd';
import { InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';

const { Text } = Typography;

interface Props {
  title?: string;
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

export const ROW_COLORS = { unpaid: '#fef9c3', progress: '#dbeafe', paid: '#dcfce7', rejected: '#fee2e2' };

export const swatch = (color: string, label: string) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    <span style={{ width: 12, height: 12, borderRadius: 3, border: '1px solid #94a3b8', background: color }} />
    {label}
  </span>
);

const CSS = `
  .ap-body > .ant-table-wrapper .ant-table-body { height: var(--ap-y); max-height: var(--ap-y) !important; }
  .ap-body > .ant-table-wrapper .ant-table-pagination { margin: 6px 12px !important; }
` + Object.entries(ROW_COLORS)
  .map(([k, c]) => `.ap-body .ap-row-${k} > td { background: ${c} !important; }`)
  .join('\n');

export function ApPageLayout(p: Props) {
  // Table rows get the window height left below the filters, less header and pagination.
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const fit = () => {
      const y = window.innerHeight - body.getBoundingClientRect().top - 95;
      body.style.setProperty('--ap-y', `${Math.max(200, y)}px`);
    };
    const observer = new ResizeObserver(fit); // filter bar wrapping, totals loading
    Array.from(body.parentElement!.children).forEach((el) => observer.observe(el));
    window.addEventListener('resize', fit);
    fit();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: '#f5f6f8' }}>
      <style>{CSS}</style>
      <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 flex items-center flex-nowrap overflow-x-auto gap-2 [&>*]:shrink-0">
        {p.search}
        {p.filters}
        <div className="ml-auto flex items-center gap-2">
          {p.legend && (
            <Popover placement="bottomRight" title="Legend" content={
              <div className="flex flex-col gap-1.5 text-xs">
                {p.legend.map((l) => (
                  <span key={l.label} className="inline-flex items-center gap-2">
                    <span style={{ color: l.color }}>{l.icon}</span>{l.label}
                  </span>
                ))}
              </div>
            }>
              <Button size="small" type="text" aria-label="Legend" icon={<InfoCircleOutlined />} />
            </Popover>
          )}
          {p.actions}
          <Button size="small" title="Refresh" aria-label="Refresh" icon={<ReloadOutlined />} onClick={p.onRefresh} loading={p.loading} />
        </div>
      </div>
      {p.totals && (
        <div className="bg-white border-b border-slate-200 px-3 py-1 flex flex-wrap items-start gap-x-6 gap-y-1">
          {p.totals.map((t) => (
            <div key={t.label} className="flex items-start gap-1.5" style={{ fontSize: 12 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>{t.label}:</Text>
              <Text strong style={{ fontSize: 12 }}>{t.value}</Text>
            </div>
          ))}
        </div>
      )}
      <div ref={bodyRef} className="ap-body" style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#fff' }}>{p.children}</div>
    </div>
  );
}