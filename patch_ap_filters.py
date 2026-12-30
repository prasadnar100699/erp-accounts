#!/usr/bin/env python3
"""Run from E:\\accounts after patch_ap_ui.py. Writes nothing if any anchor fails."""
import pathlib

F = 'frontend/src/features/ap/'
files, eol = {}, {}

def rep(name, old, new):
    p = F + name
    if p not in files:
        raw = pathlib.Path(p).read_bytes().decode('utf-8')
        eol[p] = '\r\n' if '\r\n' in raw else '\n'
        files[p] = raw.replace('\r\n', '\n')
    if files[p].count(old) != 1:
        raise SystemExit(f'Anchor found {files[p].count(old)} times in {p}:\n{old}\nNothing was changed.')
    files[p] = files[p].replace(old, new)

# ───── Shared shell: fill the screen, row colours ─────
L = 'components/ApPageLayout.tsx'
rep(L, "import React from 'react';", "import React, { useLayoutEffect, useRef, useState } from 'react';")
rep(L, "export function ApPageLayout(p: Props) {\n  return (\n", r'''export const ROW_COLORS = { unpaid: '#fef9c3', progress: '#dbeafe', paid: '#dcfce7', rejected: '#fee2e2' };

export const swatch = (color: string, label: string) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    <span style={{ width: 12, height: 12, borderRadius: 3, border: '1px solid #94a3b8', background: color }} />
    {label}
  </span>
);

const CSS = `
  .ap-body { display: flex; flex-direction: column; }
  .ap-body > .ant-table-wrapper { flex: 1; min-height: 0; }
  .ap-body > .ant-table-wrapper .ant-spin-nested-loading { height: 100%; }
  .ap-body > .ant-table-wrapper .ant-spin-container { height: 100%; display: flex; flex-direction: column; }
  .ap-body > .ant-table-wrapper .ant-table { flex: 1; min-height: 0; }
  .ap-body > .ant-table-wrapper .ant-table-container { height: 100%; display: flex; flex-direction: column; }
  .ap-body > .ant-table-wrapper .ant-table-header { flex: none; }
  .ap-body > .ant-table-wrapper .ant-table-body { flex: 1; min-height: 0; max-height: none !important; }
  .ap-body > .ant-table-wrapper .ant-table-pagination { flex: none; margin: 6px 12px !important; }
` + Object.entries(ROW_COLORS)
  .map(([k, c]) => `.ap-body .ap-row-${k} > td { background: ${c} !important; }`)
  .join('\n');

export function ApPageLayout(p: Props) {
  // Fill from wherever the page starts down to the bottom of the window.
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const fit = () => ref.current && setHeight(window.innerHeight - ref.current.getBoundingClientRect().top);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  return (
''')
rep(L, "<div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0,",
       "<div ref={ref} style={{ display: 'flex', flexDirection: 'column', height: height ?? '100%', minWidth: 0,")
rep(L, "      <Card size=\"small\"", "      <style>{CSS}</style>\n      <Card size=\"small\"")
rep(L, "<div style={{ flex: 1, minHeight: 0,", "<div className=\"ap-body\" style={{ flex: 1, minHeight: 0,")

# ───── Purchase Invoices ─────
P = 'PurchaseInvoices.tsx'
rep(P, "  Select,\n", "  Segmented,\n  Select,\n")
rep(P, "import { ApPageLayout }", "import { ApPageLayout, ROW_COLORS, swatch }")
rep(P, "const FilterField:", r'''const STATUS_GROUPS = [
  { value: 'unpaid', label: 'Unpaid', statuses: ['READY_FOR_PAYMENT'] },
  { value: 'progress', label: 'In progress',
    statuses: ['PAYMENT_CREATED', 'BANK_SLIP_CREATED', 'OVP_SENT', 'IN_PROCESS', 'PARTIALLY_PAID'] },
  { value: 'paid', label: 'Paid', statuses: ['PAID'] },
  { value: 'rejected', label: 'Rejected', statuses: ['REJECTED_FROM_BANK', 'REJECTED'] },
] as const;

const groupOf = (status?: string) =>
  STATUS_GROUPS.find((g) => (g.statuses as readonly string[]).includes(status || 'READY_FOR_PAYMENT'))?.value;

const FilterField:''')
rep(P, "  const chips = [\n", r'''  const activeGroup = STATUS_GROUPS.find((g) => g.statuses.join() === paymentStatuses.join());

  const chips = [
''')
rep(P, "    ...paymentStatuses.map((v) => ({\n", "    ...(activeGroup ? [] : paymentStatuses).map((v) => ({\n")
rep(P, "const hasActiveFilters = chips.length > 0 || !!search;",
       "const hasActiveFilters = chips.length > 0 || paymentStatuses.length > 0 || !!search;")
rep(P, "<Button size=\"small\" onClick={resetFilters}", r'''<Segmented
            size="small"
            value={paymentStatuses.length ? activeGroup?.value ?? '' : 'all'}
            onChange={(v) =>
              applyFilter(setPaymentStatuses)([...(STATUS_GROUPS.find((g) => g.value === v)?.statuses ?? [])])
            }
            options={[
              { value: 'all', label: 'All' },
              ...STATUS_GROUPS.map((g) => ({ value: g.value, label: swatch(ROW_COLORS[g.value], g.label) })),
            ]}
          />
          <Button size="small" onClick={resetFilters}''')
rep(P, "            rowKey=\"id\"\n",
       "            rowKey=\"id\"\n            rowClassName={(r) => `ap-row-${groupOf(r.paymentStatus)}`}\n")

# ───── Supplier Payments ─────
S = 'SupplierPayments.tsx'
rep(S, "  Select,\n", "  Segmented,\n")
rep(S, "import { ApPageLayout }", "import { ApPageLayout, ROW_COLORS, swatch }")
rep(S, "if (statusFilter === 'bank_slip_created' && s !== 'BANK_SLIP_CREATED') return false;",
       "if (statusFilter === 'bank_slip_created' &&\n          ['PAID', 'PAYMENT_CREATED', 'REJECTED', 'REJECTED_FROM_BANK'].includes(s)) return false;")
a = "            <Select size=\"small\" value={statusFilter}"
b = "            <Button size=\"small\" type=\"link\""
rep(S, a, a)  # loads the file and checks the anchor
s = files[F + S]
i, j = s.index(a), s.index(b)
files[F + S] = s[:i] + r'''            <Segmented size="small" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)}
              options={([
                ['All', 'All', ''],
                ['payment_created', 'Created', ROW_COLORS.unpaid],
                ['bank_slip_created', 'Slip / At bank', ROW_COLORS.progress],
                ['paid', 'Paid', ROW_COLORS.paid],
                ['rejected', 'Rejected', ROW_COLORS.rejected],
              ] as const).map(([value, label, color]) => {
                const count = payments.filter((x) =>
                  value === 'All' ? true
                    : value === 'payment_created' ? x.status === 'PAYMENT_CREATED'
                    : value === 'paid' ? x.status === 'PAID'
                    : value === 'rejected' ? x.status.startsWith('REJECTED')
                    : !['PAID', 'PAYMENT_CREATED'].includes(x.status) && !x.status.startsWith('REJECTED')).length;
                const text = `${label} (${count})`;
                return { value, label: color ? swatch(color, text) : text };
              })} />
''' + s[j:]
rep(S, "r.status === 'PAID' ? 'sp-paid'", "r.status === 'PAID' ? 'ap-row-paid'")
rep(S, "r.status.startsWith('REJECTED') ? 'sp-rejected'", "r.status.startsWith('REJECTED') ? 'ap-row-rejected'")
rep(S, "r.status === 'PAYMENT_CREATED' ? 'sp-created' : 'sp-bank'",
       "r.status === 'PAYMENT_CREATED' ? 'ap-row-unpaid' : 'ap-row-progress'")

for path, text in files.items():
    pathlib.Path(path).write_bytes(text.replace('\n', eol[path]).encode('utf-8'))
    print('updated', path)