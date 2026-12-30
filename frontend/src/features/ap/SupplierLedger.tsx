// frontend/src/features/ap/SupplierLedger.tsx
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Checkbox, Drawer, Input, Modal, Popover, Segmented, Select, Space, Switch, Table, Tag } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DownloadOutlined, PrinterOutlined, SettingOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useCompany } from '@/context/CompanyContext';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { ApPageLayout } from './components/ApPageLayout';
import { usePurchaseInvoiceFilters } from './api/purchaseInvoicesApi';
import { COLUMNS, Column, Entry, balanceText, buildSections, cellText, dmy, exportCsv, loadLedger, money,
  printHtml, printLedger } from './supplierLedgerUtils';

const STORE = 'ap.supplierLedger.columns.v2';
const SUPPLIER_COPY = COLUMNS.filter((c) => !c.internal && !c.extra).map((c) => c.key);
const savedColumns = (): (keyof Entry)[] => {
  try { return JSON.parse(localStorage.getItem(STORE) || 'null') || SUPPLIER_COPY; } catch { return SUPPLIER_COPY; }
};

export default function SupplierLedger() {
  const company: any = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const [supplierId, setSupplierId] = useState<number>();
  const [range, setRange] = useState<[string, string] | null>(null);
  const [type, setType] = useState<'All' | 'Invoice' | 'Payment' | 'FX'>('All');
  const [search, setSearch] = useState('');
  const [showPending, setShowPending] = useState(false);
  const [keys, setKeys] = useState(savedColumns);
  const [detail, setDetail] = useState<Entry | null>(null);
  const [preview, setPreview] = useState(false);
  const [landscape, setLandscape] = useState(true);
  const [note, setNote] = useState('Please confirm this balance, or report any difference, within 15 days.');

  const suppliers = usePurchaseInvoiceFilters(companyKey).data?.suppliers ?? [];
  const supplier = suppliers.find((s) => s.id === supplierId)?.name ?? '';
  const q = useQuery({
    queryKey: ['ap', 'supplier-ledger', supplierId, companyKey],
    queryFn: () => loadLedger(supplierId!, supplier, companyKey),
    enabled: !!supplierId && !!supplier,
  });

  const sections = buildSections(q.data ?? [], range?.[0] ?? '', range?.[1] ?? '', showPending);
  // Type and search narrow the rows only; balances stay those of the full ledger.
  const needle = search.trim().toLowerCase();
  const visible = sections.map((s) => ({ ...s, rows: s.rows.filter((r) =>
    (type === 'All' || r.type === type) && (!needle || Object.values(r).join(' ').toLowerCase().includes(needle))) }));
  const filtered = type !== 'All' || !!needle;

  const cols = keys.map((k) => COLUMNS.find((c) => c.key === k)).filter(Boolean) as Column[];
  const shared = cols.filter((c) => !c.internal); // print never carries internal columns
  const count = visible.reduce((n, s) => n + s.rows.length, 0);

  const saveKeys = (next: (keyof Entry)[]) => {
    setKeys(next);
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* not persisted */ }
  };
  const move = (i: number, by: number) => {
    const next = [...keys];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    saveKeys(next);
  };

  // Always print the full period ledger, never a searched subset.
  const html = () => printHtml(sections, shared, {
    supplier, note, landscape,
    company: company?.company_name ?? 'Alchem',
    period: range ? `Period ${dmy(range[0])} to ${dmy(range[1])}` : 'All transactions to date',
  });

  const columnPicker = (
    <div style={{ width: 270, maxHeight: 380, overflowY: 'auto' }}>
      <Space size={4} wrap className="mb-2">
        <Button size="small" onClick={() => saveKeys(SUPPLIER_COPY)}>Supplier copy</Button>
        <Button size="small" onClick={() => saveKeys(COLUMNS.map((c) => c.key))}>All details</Button>
      </Space>
      {[...cols, ...COLUMNS.filter((c) => !keys.includes(c.key))].map((c) => {
        const i = keys.indexOf(c.key);
        return (
          <div key={c.key} className="flex items-center justify-between py-0.5">
            <Checkbox checked={i >= 0} disabled={i >= 0 && keys.length === 1}
              onChange={(e) => saveKeys(e.target.checked ? [...keys, c.key] : keys.filter((k) => k !== c.key))}>
              {c.title} {c.internal && <Tag className="!text-[10px]">internal</Tag>}
            </Checkbox>
            {i >= 0 && (
              <span>
                <Button type="text" size="small" aria-label={`Move ${c.title} left`} icon={<ArrowUpOutlined />} disabled={i === 0} onClick={() => move(i, -1)} />
                <Button type="text" size="small" aria-label={`Move ${c.title} right`} icon={<ArrowDownOutlined />} disabled={i === keys.length - 1} onClick={() => move(i, 1)} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <ApPageLayout
        title="Supplier Ledger"
        count={count}
        loading={q.isFetching}
        onRefresh={() => q.refetch()}
        search={<Select size="small" showSearch optionFilterProp="label" placeholder="Select a supplier" style={{ width: 210 }}
          popupMatchSelectWidth={320}
          value={supplierId} onChange={setSupplierId} options={suppliers.map((s) => ({ value: s.id, label: s.name }))} />}
        actions={<>
          <Popover trigger="click" content={columnPicker} title="Columns and order">
            <Button size="small" title="Columns" aria-label="Columns" icon={<SettingOutlined />} />
          </Popover>
          <Button size="small" title="Export CSV" aria-label="Export CSV" icon={<DownloadOutlined />}
            disabled={!count || q.isError} onClick={() => exportCsv(visible, cols, supplier)} />
          <Button size="small" type="primary" title="Print for supplier" icon={<PrinterOutlined />}
            disabled={!sections.length || q.isError || q.isFetching} onClick={() => setPreview(true)}>Print</Button>
        </>}
        filters={<>
          <DateRangeFilter size="small" style={{ width: 200 }} format="DD/MM/YYYY" allowClear
            value={range ? [dayjs(range[0]), dayjs(range[1])] : null}
            onChange={(d) => setRange(d?.[0] && d?.[1] ? [d[0].format('YYYY-MM-DD'), d[1].format('YYYY-MM-DD')] : null)} />
          <Segmented size="small" value={type} onChange={(v) => setType(v as typeof type)} options={['All', 'Invoice', 'Payment', 'FX']} />
          <Input size="small" allowClear placeholder="Search" style={{ width: 130 }} value={search} onChange={(e) => setSearch(e.target.value)} />
          <span className="text-xs text-slate-500 whitespace-nowrap" title="Show unsettled payments">
            <Switch size="small" checked={showPending} onChange={setShowPending} /> Unsettled
          </span>
        </>}
      >
        <div style={{ height: '100%', overflow: 'auto', paddingBottom: 12 }}>
          {!supplierId && <div className="py-16 text-center text-slate-500">Select a supplier to see the ledger.</div>}
          {q.isError && <Alert type="error" showIcon className="mt-3" message="The ledger could not be loaded completely. Try Refresh." />}
          {supplierId && q.isSuccess && !sections.length && <div className="py-16 text-center text-slate-500">No transactions in this period.</div>}
          {!q.isError && visible.map((s) => (
            <section key={s.currency} className="mt-3">
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-3 py-2 text-xs bg-slate-800 text-white rounded-t">
                <b className="text-sm">{s.currency}</b>
                <span>Opening {balanceText(s.opening, s.currency)}</span>
                <span>Billed {money(s.credit, s.currency)}</span>
                <span>Paid {money(s.debit, s.currency)}</span>
                {s.pending > 0 && <span className="text-amber-300">Unsettled {money(s.pending, s.currency)}</span>}
                <b className="ml-auto text-sm">Closing {balanceText(s.closing, s.currency)}</b>
              </div>
              <Table<Entry>
                size="small" rowKey="key" bordered loading={q.isFetching} dataSource={s.rows}
                pagination={{ defaultPageSize: 50, size: 'small', hideOnSinglePage: true }}
                scroll={{ x: cols.reduce((w, c) => w + c.width, 0) }}
                onRow={(r) => ({ onClick: () => setDetail(r), onKeyDown: (e) => e.key === 'Enter' && setDetail(r), tabIndex: 0,
                  className: `cursor-pointer ${r.counted ? '' : 'italic opacity-60'}` })}
                columns={cols.map((c) => ({ key: c.key, title: c.title, width: c.width, align: c.num ? 'right' as const : 'left' as const,
                  render: (_: unknown, r: Entry) => <span className="text-xs tabular-nums">{cellText(r, c) || '—'}</span> }))}
              />
            </section>
          ))}
          {filtered && <div className="text-xs text-slate-500 mt-2">Rows are filtered. Balances and print still cover every transaction in the period.</div>}
        </div>
      </ApPageLayout>

      <Drawer open={!!detail} onClose={() => setDetail(null)} width={420} title={detail && `${detail.type} ${detail.docNo}`}>
        {detail && COLUMNS.map((c) => (
          <div key={c.key} className="flex justify-between gap-4 py-1 border-b border-slate-100 text-xs">
            <span className="text-slate-500">{c.title}</span>
            <span className="text-right break-all">{cellText(detail, c) || '—'}</span>
          </div>
        ))}
      </Drawer>

      <Modal open={preview} onCancel={() => setPreview(false)} width={landscape ? 1140 : 850} centered title="Print preview"
        okText="Print or save as PDF" onOk={() => printLedger(html())}>
        <Space wrap className="mb-2">
          <Segmented value={landscape ? 'Landscape' : 'Portrait'} options={['Landscape', 'Portrait']} onChange={(v) => setLandscape(v === 'Landscape')} />
          <Input value={note} onChange={(e) => setNote(e.target.value)} style={{ width: 460 }} aria-label="Note to supplier" />
        </Space>
        {shared.length < cols.length && <Alert type="info" showIcon className="mb-2" message="Internal columns are left out of the supplier print." />}
        {preview && <iframe title="Ledger preview" srcDoc={html()} style={{ width: '100%', height: '60vh', border: '1px solid #cbd5e1', padding: 12 }} />}
      </Modal>
    </>
  );
}