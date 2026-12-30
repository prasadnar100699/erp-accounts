#!/usr/bin/env python3
"""Run from the repo root (e:/accounts): python patch_ap_ui.py
All anchors are checked first; nothing is written if any one fails."""
import pathlib

files, eol = {}, {}
B = 'alchem-accounts-api/src/modules/accounting/ap/'
F = 'frontend/src/features/ap/'

def load(p):
    if p not in files:
        raw = pathlib.Path(p).read_bytes().decode('utf-8')
        eol[p] = '\r\n' if '\r\n' in raw else '\n'
        files[p] = raw.replace('\r\n', '\n')
    return files[p]

def rep(p, old, new):
    s = load(p)
    if s.count(old) != 1:
        raise SystemExit(f'Anchor found {s.count(old)} times in {p}:\n{old}\nNothing was changed.')
    files[p] = s.replace(old, new)

def cut(p, start, end, new):
    """Replace from `start` up to (not including) `end`."""
    s = load(p)
    i = s.find(start)
    j = s.find(end, i + 1)
    if i < 0 or j < 0:
        raise SystemExit(f'Block not found in {p}:\n{start}\nNothing was changed.')
    files[p] = s[:i] + new + s[j:]

# ───── Backend: attach the Purchase Invoices row to each supplier payment ─────
p = B + 'services/purchase-invoice.service.ts'
rep(p, "  supplierIds?: string; // csv of supplier_key\n",
       "  supplierIds?: string; // csv of supplier_key\n  waitingIds?: string; // csv of payment_waiting_id\n")
rep(p, "    const supplierIds = toNumList(q.supplierIds);\n", r'''    const waitingIds = toNumList(q.waitingIds);
    if (waitingIds.length) {
      where.push(`pw.payment_waiting_id IN (${waitingIds.map(() => '?').join(',')})`);
      params.push(...waitingIds);
    }

    const supplierIds = toNumList(q.supplierIds);
''')

p = B + 'services/ap.service.ts'
rep(p, "export interface SupplierPaymentResponse {\n  id: number;\n",
       "export interface SupplierPaymentResponse {\n  id: number;\n  source_payment_waiting_id: number | null;\n  purchase?: unknown;\n")
rep(p, "          id: payment.id,\n          ref: invoiceNumber,",
       "          id: payment.id,\n          source_payment_waiting_id: payment.source_payment_waiting_id ?? null,\n          ref: invoiceNumber,")

p = B + 'controllers/ap.controller.ts'
rep(p, r'''    return this.apService.getSupplierPayments(
      parsedFiscalPeriodId,
      query.fromDate,
      query.toDate,
    );
''', r'''    const payments = await this.apService.getSupplierPayments(
      parsedFiscalPeriodId,
      query.fromDate,
      query.toDate,
    );
    const ids = [...new Set(payments.map((x) => Number(x.source_payment_waiting_id)).filter(Boolean))];
    if (!ids.length) return payments;

    // Same query as the Purchase Invoices page, so both screens show the same values.
    const { data } = await this.purchaseInvoiceService.list({
      waitingIds: ids.join(','),
      includeAllStatuses: 'true',
      limit: '5000',
    });
    const byId = new Map(data.map((row) => [row.id, row]));
    return payments.map((x) => ({ ...x, purchase: byId.get(Number(x.source_payment_waiting_id)) }));
''')

# ───── Frontend: shared AP shell in the STI Expenses style ─────
p = F + 'components/ApPageLayout.tsx'
rep(p, "import { Button, Typography } from 'antd';", "import { Button, Card, Popover, Tabs, Typography } from 'antd';")
rep(p, "import { ReloadOutlined }", "import { InfoCircleOutlined, ReloadOutlined }")
rep(p, "interface Props {\n", "interface Props {\n  title?: string;\n")
cut(p, "export function ApPageLayout", "      <div style={{ flex: 1, minHeight: 0", r'''export function ApPageLayout(p: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: '#f5f6f8' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs size="small" tabBarStyle={{ margin: 0 }} style={{ padding: '0 10px' }} activeKey="list"
          items={[{ key: 'list', label: `${p.title ?? 'Entries'} (${p.count})` }]} />
      </Card>
      <div className="border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 flex items-center flex-wrap gap-x-2 gap-y-1.5">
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
          <Button size="small" icon={<ReloadOutlined />} onClick={p.onRefresh} loading={p.loading}>Refresh</Button>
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
''')
rep(p, "overflow: 'hidden', padding: '0 12px' }}", "overflow: 'hidden', background: '#fff' }}")

for name, title in [('PurchaseInvoices.tsx', 'Purchase Invoices'), ('APAging.tsx', 'AP Aging'),
                    ('SupplierLedger.tsx', 'Supplier Ledger')]:
    rep(F + name, "<ApPageLayout\n", f'<ApPageLayout\n        title="{title}"\n')

# ───── Frontend: Supplier Payments ─────
p = F + 'SupplierPayments.tsx'
rep(p, "  Skeleton,\n", "")
rep(p, "  Divider,\n", "")
rep(p, "  ReloadOutlined,\n", "")
rep(p, "const { Text } = Typography;", r'''const { Text } = Typography;

const isSpi = (r: any) => String(r.purchase?.againstType ?? '').toUpperCase() === 'SPI';
const spiNo = (r: any): string =>
  r.purchase?.proformaInvoiceNumber || (isSpi(r) ? r.purchase.invoiceNumber : '') || '';
const ciNo = (r: any): string => (isSpi(r) ? '' : r.purchase?.invoiceNumber || r.ref || '');''')
rep(p, "interface PaymentRecord {\n  id: number;\n", "interface PaymentRecord {\n  id: number;\n  purchase?: any;\n")
rep(p, "          id: p.id,\n", "          id: p.id,\n          purchase: p.purchase,\n")
rep(p, "        p.ref.toLowerCase().includes(q) ||\n",
       "        p.ref.toLowerCase().includes(q) ||\n        spiNo(p).toLowerCase().includes(q) ||\n")
rep(p, "  const [page, setPage] = useState(1);\n  const [pageSize, setPageSize] = useState(15);\n", "")
rep(p, "  useEffect(() => {\n    setPage(1);\n  }, [search, statusFilter, dateRange]);\n", "")
cut(p, "  const foreignCurrencies = useMemo(", "  // ─── CSV Export", r'''  // Amounts are never added across currencies.
  const totalsBy = (ccy: (r: PaymentRecord) => string, amount: (r: PaymentRecord) => number) =>
    Array.from(new Set(filteredPayments.map(ccy))).map((c) => (
      <div key={c}>
        {formatCurrency(filteredPayments.filter((r) => ccy(r) === c).reduce((s, r) => s + amount(r), 0), { currencyCode: c })}
      </div>
    ));

''')

# CSV
rep(p, "      'Invoice',\n      'Date',\n",
       "      'SPI No.',\n      'CI No.',\n      'Invoice Date',\n      'Total CI/SPI Amount',\n      'Invoice FX Rate',\n      'FX Converted (Local)',\n      'Paid',\n      'Posting',\n      'Voucher Date',\n")
rep(p, "      p.ref,\n      p.requested_at", r'''      spiNo(p),
      ciNo(p),
      p.purchase?.invoiceDate ? fmtDate(p.purchase.invoiceDate) : '',
      p.purchase?.commercialInvoiceAmount ?? '',
      p.purchase?.invoiceFxRate ?? '',
      p.purchase?.fxConvertedAmount ?? '',
      p.purchase?.paidAmount ?? '',
      p.purchase?.postingStatus ?? '',
      p.requested_at''')

# Columns
cut(p, "    {\n      title: 'INVOICE',", "    {\n      title: 'DATE',", r'''    {
      title: 'SPI NO.',
      key: 'spi',
      fixed: 'left',
      width: 145,
      sorter: (a, b) => spiNo(a).localeCompare(spiNo(b)),
      render: (_: unknown, r) => spiNo(r)
        ? <a className="font-mono font-semibold" style={{ fontSize: 12 }} onClick={() => handleViewDetails(r)}>{spiNo(r)}</a>
        : '—',
    },
    {
      title: 'CI NO.',
      key: 'ci',
      fixed: 'left',
      width: 140,
      sorter: (a, b) => ciNo(a).localeCompare(ciNo(b)),
      render: (_: unknown, r) => (
        <div>
          {ciNo(r)
            ? <a className="font-mono font-semibold" style={{ fontSize: 12 }} onClick={() => handleViewDetails(r)}>{ciNo(r)}</a>
            : '—'}
          {r.ovp_reference_no && <div style={{ fontSize: 11, color: '#64748b' }}>OVP: {r.ovp_reference_no}</div>}
        </div>
      ),
    },
    {
      title: 'INVOICE DATE',
      key: 'invoice_date',
      width: 115,
      render: (_: unknown, r) => (r.purchase?.invoiceDate ? fmtDate(r.purchase.invoiceDate) : '—'),
    },
''')
rep(p, "      title: 'DATE',\n", "      title: 'VOUCHER DATE',\n")
rep(p, "    {\n      title: (\n        <Tooltip title=\"Payment FX rate", r'''    {
      title: 'TOTAL CI/SPI',
      key: 'ci_total',
      width: 145,
      align: 'right',
      render: (_: unknown, r) => r.purchase
        ? formatCurrency(r.purchase.commercialInvoiceAmount, { currencyCode: r.purchase.currency })
        : '—',
    },
    {
      title: 'INVOICE FX RATE',
      key: 'invoice_fx',
      width: 135,
      align: 'right',
      render: (_: unknown, r) => r.purchase?.fxRateMissing
        ? <Tag color="red" style={{ margin: 0 }}>Missing</Tag>
        : r.purchase?.invoiceFxRate != null ? Number(r.purchase.invoiceFxRate).toFixed(6) : '—',
    },
    {
      title: 'FX CONVERTED (INVOICE)',
      key: 'invoice_local',
      width: 185,
      align: 'right',
      render: (_: unknown, r) => r.purchase?.fxConvertedAmount != null
        ? formatCurrency(r.purchase.fxConvertedAmount, { currencyCode: r.purchase.localCurrency })
        : '—',
    },
    {
      title: 'PAID',
      key: 'paid',
      width: 130,
      align: 'right',
      render: (_: unknown, r) => r.purchase
        ? formatCurrency(r.purchase.paidAmount, { currencyCode: r.purchase.currency })
        : '—',
    },
    {
      title: 'POSTING',
      key: 'posting',
      width: 110,
      align: 'center',
      render: (_: unknown, r) => r.purchase ? (
        <Tag color={r.purchase.postingStatus === 'POSTED' ? 'green' : 'orange'} style={{ margin: 0 }}>
          {r.purchase.postingStatus === 'POSTED' ? 'Posted' : 'Not Posted'}
        </Tag>
      ) : '—',
    },
    {
      title: (
        <Tooltip title="Payment FX rate''')
rep(p, "<span>FX RATE</span>", "<span>PAYMENT FX RATE</span>")
rep(p, "      title: 'FOREIGN AMT',", "      title: 'PAYMENT AMT',")
rep(p, "      title: 'CONVERTED AMT',", "      title: 'PAYMENT (LOCAL)',")

# Layout: remove old pager and skeleton, use the shared shell
main_return = '''  return (
    <>
      <style>{`
        .sp-paid > td { background: #dcfce7 !important; }
        .sp-rejected > td { background: #fee2e2 !important; }
        .sp-bank > td { background: #dbeafe !important; }
        .sp-created > td { background: #fef9c3 !important; }
      `}</style>
      <ApPageLayout
        title="Supplier Payments"
        count={filteredPayments.length}
        loading={loading}
        onRefresh={fetchPayments}
        search={
          <Input size="small" prefix={<SearchOutlined />} placeholder="SPI, CI, supplier or bank"
            value={search} onChange={(e) => setSearch(e.target.value)} allowClear style={{ width: 230 }} />
        }
        filters={
          <>
            <DateRangeFilter size="small" style={{ width: 230 }} allowClear={false}
              value={[dayjs(dateRange[0]), dayjs(dateRange[1])]}
              onChange={(d) => d?.[0] && d?.[1] &&
                setDateRange([d[0].format(DATE_FILTER_API_FORMAT), d[1].format(DATE_FILTER_API_FORMAT)])} />
            <Select size="small" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)}
              style={{ width: 150 }}
              options={[
                { value: 'All', label: 'All Statuses' },
                { value: 'payment_created', label: 'Created' },
                { value: 'bank_slip_created', label: 'Slip Ready' },
                { value: 'paid', label: 'Paid' },
                { value: 'rejected', label: 'Rejected' },
              ]} />
            <Button size="small" type="link"
              onClick={() => { setSearch(''); setStatusFilter('All'); setDateRange(todayDateRange()); }}>
              Clear
            </Button>
          </>
        }
        actions={<Button size="small" icon={<DownloadOutlined />} onClick={exportCSV}>Export CSV</Button>}
        legend={[
          { icon: <EyeOutlined />, label: 'View details', color: '#64748B' },
          { icon: <FilePdfOutlined />, label: 'Slip print preview', color: '#2563eb' },
          { icon: <SendOutlined />, label: 'Send to bank (OVP)', color: '#7c3aed' },
          { icon: <CheckSquareOutlined />, label: 'Mark as completed', color: '#059669' },
          { icon: <CloseCircleOutlined />, label: 'Reject from bank', color: '#dc2626' },
        ]}
        totals={[
          { label: 'Payment amount', value: totalsBy((r) => r.currency, (r) => r.foreign_amount) },
          { label: 'Local', value: totalsBy((r) => r.local_currency, (r) => r.local_amount ?? 0) },
        ]}
      >
        {(error || slipError) && <div className="px-3 py-1 text-xs text-red-700 bg-red-50">{error || slipError}</div>}
        <Table<PaymentRecord>
          className="purchase-expense-table"
          columns={columns}
          dataSource={filteredPayments}
          rowKey="id"
          size="small"
          tableLayout="fixed"
          loading={loading}
          scroll={{ x: 2600, y: 'calc(100vh - 290px)' }}
          pagination={{ defaultPageSize: 50, showSizeChanger: true, size: 'small' }}
          rowClassName={(r) =>
            r.status === 'PAID' ? 'sp-paid'
              : r.status.startsWith('REJECTED') ? 'sp-rejected'
                : r.status === 'PAYMENT_CREATED' ? 'sp-created' : 'sp-bank'}
          locale={{ emptyText: 'No payments match the current filters' }}
        />
      </ApPageLayout>

'''
cut(p, "  const handlePageChange", "      {/* ─── Modals", main_return)
rep(p, "    </div>\n  );\n};\n\nexport default SupplierPayments;", "    </>\n  );\n};\n\nexport default SupplierPayments;")
rep(p, "import InvoiceDetailsPopup from './InvoiceDetailsPopup';",
       "import InvoiceDetailsPopup from './InvoiceDetailsPopup';\nimport { ApPageLayout } from './components/ApPageLayout';")

for path, text in files.items():
    pathlib.Path(path).write_bytes(text.replace('\n', eol[path]).encode('utf-8'))
    print('updated', path)