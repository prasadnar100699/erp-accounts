import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Modal, Table, Tag, Typography, message } from 'antd';
import {
  DownloadOutlined,
  ReloadOutlined,
  PrinterOutlined,
  SettingOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';
import { useCompany } from '@/context/CompanyContext';
import { todayYmd } from '@/lib/dateFormat';
import {
  fetchDailyCashFlowReport,
  printDailyCashFlowReport,
  type DailyCashFlowReport,
  type DailyCashTransactionRow as Txn,
} from '@/features/cashier/api/dailyCashReportApi';

const { Text } = Typography;

const n = (v: unknown) => Number(v ?? 0);
const fmt = (v: unknown) =>
  n(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (v?: string) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');

const text = (title: string, dataIndex: string, width?: number) => ({ title, dataIndex, width });
const amount = (title: string, dataIndex: string) => ({
  title, dataIndex, align: 'right' as const,
  render: (v: unknown) => <span className="tabular-nums whitespace-nowrap">{fmt(v)}</span>,
});
const stack = (main: React.ReactNode, ...subs: React.ReactNode[]) => (
  <div style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>
    <div>{main}</div>
    {subs.filter(Boolean).map((s, i) => <div key={i} style={{ color: '#8c8c8c', fontSize: 11 }}>{s}</div>)}
  </div>
);

const txnColumns = [
  { title: 'Date / Time', width: 95, render: (_: unknown, t: Txn) => stack(day(t.transactionDate), dayjs(t.transactionDate).format('HH:mm')) },
  { title: 'Voucher / Module', width: 150, render: (_: unknown, t: Txn) => stack(<b>{t.reference}</b>, t.module) },
  { title: 'Client / Payee and Narration', render: (_: unknown, t: Txn) => stack(t.payeeOrParty, t.narration, [t.expenseNames, t.expenseDescription].filter(Boolean).join(' — ')) },
  { title: 'Approval / Accounting', width: 190, render: (_: unknown, t: Txn) => stack(
    `Approved by: ${t.approvedBy || 'Not recorded'}`,
    `Journal: ${t.journalEntryId || 'None'} | Bill: ${t.hasBill == null ? 'Not recorded' : t.hasBill ? 'Yes' : 'No'}`,
    [t.ledgerCode, t.ledgerName].filter(Boolean).join(' - '),
    ...(t.accountingLines ?? []).map((l) => `${l.accountCode} ${l.accountName}: Dr ${fmt(l.debit)} / Cr ${fmt(l.credit)}`),
  ) },
  { title: 'Mode', width: 75, render: (_: unknown, t: Txn) => stack(t.paymentMode, t.currencyCode) },
  { title: 'Received', align: 'right' as const, width: 110, render: (_: unknown, t: Txn) => (t.direction === 'IN' ? <b style={{ color: '#237804' }}>{fmt(t.amount)}</b> : '—') },
  { title: 'Paid', align: 'right' as const, width: 110, render: (_: unknown, t: Txn) => (t.direction === 'OUT' ? <b style={{ color: '#d46b08' }}>{fmt(t.amount)}</b> : '—') },
];

/** A collapsible section card with a table. `totals` maps a column's dataIndex (or title) to its total. */
const Section: React.FC<{
  title: string; rows: any[]; columns: any[]; rowKey: string;
  loading: boolean; totals?: Record<string, unknown>; defaultCollapsed?: boolean;
}> = ({ title, rows, columns, rowKey, loading, totals, defaultCollapsed = false }) => {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <div className="bg-white border rounded min-w-0">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((c) => !c)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCollapsed((c) => !c);
          }
        }}
        className={`flex justify-between items-center gap-2 cursor-pointer select-none ${collapsed ? '' : 'border-b'}`}
        style={{ padding: '6px 10px', background: '#fafafa' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {collapsed ? (
            <RightOutlined style={{ fontSize: 10, color: '#595959' }} />
          ) : (
            <DownOutlined style={{ fontSize: 10, color: '#595959' }} />
          )}
          <Text strong style={{ fontSize: 12, textTransform: 'uppercase' }}>{title}</Text>
        </div>
        <Text type="secondary" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{rows.length} records</Text>
      </div>
      {!collapsed && (
        <div className="p-2">
          <Table size="small" bordered pagination={false} loading={loading} rowKey={rowKey}
            columns={columns} dataSource={rows} scroll={{ x: 'max-content' }} tableLayout="auto"
            locale={{ emptyText: 'No records for the selected dates' }}
            summary={totals && rows.length ? () => (
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                {columns.map((c, i) => {
                  const v = totals[c.dataIndex ?? c.title];
                  return (
                    <Table.Summary.Cell key={i} index={i} align={c.align}>
                      {i === 0 ? 'Total' : v == null ? '' : fmt(v)}
                    </Table.Summary.Cell>
                  );
                })}
              </Table.Summary.Row>
            ) : undefined} />
        </div>
      )}
    </div>
  );
};

const SECTION_OPTIONS = [
  ['salesKpis', 'Department KPI cards'], ['cashSales', 'Cash Sales — Department Wise'],
  ['creditSales', 'Credit Sales — Department Wise'], ['salesDepartment', 'Sales KPI Details — Department Wise'],
  ['otherReceived', 'Section 2 — Other Cash Received'], ['cashPaidExpenses', 'Cash Paid Expenses'],
  ['hrms', 'HRMS Expenses'], ['sti', 'STI Expenses'], ['otherPaid', 'Section 4 — Other Cash Paid'],
] as const;
const TXN_COLUMN_OPTIONS = [
  ['date', 'Date / Time'], ['voucher', 'Voucher / Module'], ['party', 'Client / Payee / Narration'],
  ['approval', 'Approval / Accounting Lines'], ['mode', 'Payment Mode'], ['received', 'Received'], ['paid', 'Paid'],
  ['stiRef', 'STI and Sales Invoice References'], ['stiAmounts', 'STI Original / Posted / Remaining Amounts'], ['stiRemarks', 'STI R1 / R2 / Remarks'],
] as const;
const defaultSections = SECTION_OPTIONS.map(([key]) => key);
const defaultColumns = TXN_COLUMN_OPTIONS.map(([key]) => key);

const DailyCashReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ? Number(company.company_key) : undefined;
  const [report, setReport] = useState<DailyCashFlowReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [fromDate, setFromDate] = useState(todayYmd());
  const [toDate, setToDate] = useState(todayYmd());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visibleSections, setVisibleSections] = useState<string[]>(defaultSections);
  const [visibleTxnColumns, setVisibleTxnColumns] = useState<string[]>(defaultColumns);

  const load = useCallback(async () => {
    if (!companyKey) return setReport(null);
    setLoading(true);
    try {
      setReport(await fetchDailyCashFlowReport({ companyKey, fromDate, toDate }));
    } catch (e: any) {
      setReport(null);
      message.error(e?.response?.data?.message || e?.message || 'Failed to load Daily Cash Report');
    } finally {
      setLoading(false);
    }
  }, [companyKey, fromDate, toDate]);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener('daily-cash-report:refresh', refresh);
    return () => window.removeEventListener('daily-cash-report:refresh', refresh);
  }, [load]);

  const cs = report?.cashSummary;
  const txns = report?.detailedTransactions ?? [];
  const invoices = report?.salesInvoiceRegister?.rows ?? [];
  const summary: [string, unknown, string?][] = [
    ['Opening Cash Balance', cs?.openingCashBalance],
    ['Net Sales Cash', cs?.netTotalSalesCash, '#1677ff'],
    ['Credit Client Cash', report?.creditSales.totals.cashInHand, '#13c2c2'],
    ['Other Cash Received', cs?.otherCashReceived, '#13c2c2'],
    ['Opening + Cash Received', cs?.totalCashCollected, '#237804'],
    ['IBB M Plus', cs?.totalIbbMPlusReceived, '#531dab'],
    ['Cash Paid / Expenses', report?.expenses.cashTotal, '#d46b08'],
    ['Cash After Expenses', cs?.cashAfterExpenses, '#1677ff'],
  ];

  const exportExcel = () => {
    if (!report) return;
    const book = XLSX.utils.book_new();
    const add = (name: string, data: object[]) => {
      const sheet = XLSX.utils.json_to_sheet(data);
      sheet['!cols'] = Object.keys(data[0] ?? {}).map(() => ({ wch: 24 }));
      XLSX.utils.book_append_sheet(book, sheet, name);
    };
    add('Executive KPIs', [
      ...summary.map(([Particulars, v]) => ({ Particulars, 'Amount (BIF)': n(v) })),
      { Particulars: 'Net Sales Created', 'Amount (BIF)': n(report.salesInvoiceRegister?.totals?.netAmount) },
      { Particulars: 'Sales Outstanding', 'Amount (BIF)': n(report.salesInvoiceRegister?.totals?.outstandingAmount) },
    ]);
    const fullTransactions = txns.map((t) => ({
      ...t,
      accountingLines: (t.accountingLines ?? []).map((line) => `${line.accountCode} ${line.accountName} | Dr ${fmt(line.debit)} | Cr ${fmt(line.credit)} | ${line.description || ''}`).join(' ; '),
    }));
    add('Other Cash Received Detail', fullTransactions.filter((t) => t.direction === 'IN' && !['CASH_SALES_INVOICE', 'AR_RECEIPT'].includes(t.sourceType)));
    add('HRMS Expenses', fullTransactions.filter((t) => ['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE'].includes(t.sourceType)));
    add('STI Expenses', fullTransactions.filter((t) => t.sourceType === 'STI_EXPENSE'));
    add('Other Cash Paid', fullTransactions.filter((t) => t.direction === 'OUT' && !['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE', 'STI_EXPENSE'].includes(t.sourceType)));
    add('Sales Invoice Register', invoices);
    add('Sales by Department', report.salesDepartmentSummary ?? []);
    add('Cash Client', report.cashSales.rows);
    add('Credit Client', report.creditSales.rows);
    add('Other Received Summary', report.otherCashReceived.groups);
    add('Cash Paid Summary', report.expenses.groups);
    XLSX.writeFile(book, `daily-cash-report_${report.range.fromDate}_${report.range.toDate}.xlsx`);
  };

  const receipts = (title: string, s?: DailyCashFlowReport['cashSales']) => (
    <Section title={title} rows={s?.rows ?? []} rowKey="departmentId" loading={loading} totals={s?.totals}
      columns={[text('Department', 'department'), amount('Invoice Credit Sales', 'creditSaleAmount'), amount('Cash Received', 'cashInHand'), amount('IBB M Plus', 'mplus'), amount('Credit Note', 'creditNote')]} />
  );
  const grouped = (title: string, g?: DailyCashFlowReport['expenses']) => (
    <Section title={title} rows={g?.groups ?? []} rowKey="key" loading={loading}
      totals={g && { cash: g.cashTotal, ibbMPlus: g.ibbMPlusTotal, total: g.total }}
      columns={[text('Type / Module', 'type'), amount('Cash (BIF)', 'cash'), amount('IBB M Plus', 'ibbMPlus'), amount('Total (BIF)', 'total'), text('Txns', 'count')]} />
  );
  const transactions = (title: string, types?: string[]) => {
    const rows = types?.includes('__OTHER_RECEIVED__') ? txns.filter((t) => t.direction === 'IN' && !['CASH_SALES_INVOICE', 'AR_RECEIPT'].includes(t.sourceType)) : types?.includes('__OTHER_PAID__') ? txns.filter((t) => t.direction === 'OUT' && !['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE', 'STI_EXPENSE'].includes(t.sourceType)) : types ? txns.filter((t) => types.includes(t.sourceType)) : txns;
    const total = (d: string) => rows.filter((t) => t.direction === d).reduce((s, t) => s + n(t.amount), 0);
    const keyed = txnColumns.map((column, index) => ({
      key: ['date','voucher','party','approval','mode','received','paid'][index], ...column,
    })).filter((column) => visibleTxnColumns.includes(column.key));
    return <Section title={title} rows={rows} columns={keyed} rowKey="id" loading={loading}
      totals={{ Received: total('IN'), Paid: total('OUT') }} />;
  };
  const pair = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(520px, 100%), 1fr))', gap: 10 };
  const show = (key: string) => visibleSections.includes(key);
  const hrmsRows = txns.filter((t) => ['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE'].includes(t.sourceType));
  const stiRows = txns.filter((t) => t.sourceType === 'STI_EXPENSE');
  const cashPaidExpenseRows = txns.filter((t) => t.direction === 'OUT' && ['SI_EXPENSE', 'PURCHASE_EXPENSE'].includes(t.sourceType));
  const otherPaidRows = txns.filter((t) => t.direction === 'OUT' && !['EMPLOYEE_CLAIM', 'EMPLOYEE_ADVANCE', 'STI_EXPENSE'].includes(t.sourceType));
  const stiColumns = [
    ...txnColumns.slice(0, 3).map((column, index) => ({ key: ['date','voucher','party'][index], ...column })),
    { key: 'stiRef', title: 'STI / Sales Invoice', width: 170, render: (_: unknown, t: Txn) => stack(t.expenseNo || t.reference, `Sales Invoice: ${t.salesInvoiceNo || '—'}`) },
    { key: 'stiAmounts', title: 'Original / Posted / Remaining', width: 155, render: (_: unknown, t: Txn) => stack(`Original: ${fmt(t.originalAmount ?? t.sourceOriginalAmount ?? t.amount)}`, `Posted: ${fmt(t.postedAmount ?? 0)}`, `Remaining: ${fmt(t.remainingAmount ?? 0)}`, `Paid: ${fmt(t.amount)}`) },
    {
      key: 'stiRemarks',
      title: 'R1 / R2 / Remarks',
      width: 180,
      render: (_: unknown, t: Txn) =>
        stack(
          <>
            <div>{`R1: ${t.r1 || '—'}`}</div>
            <div>{`R2: ${t.r2 || '—'}`}</div>
          </>,
          t.remarks || t.accountingNarration || '',
        ),
    },
    { key: 'approval', ...txnColumns[3] }, { key: 'mode', ...txnColumns[4] }, { key: 'paid', ...txnColumns[6] },
  ].filter((column) => visibleTxnColumns.includes(column.key));

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      <div className="flex-shrink-0 border-b flex flex-wrap items-center gap-2" style={{ padding: '6px 10px' }}>
        <Text strong style={{ fontSize: 14 }}>Daily Cash Report</Text>
        <Tag>{day(report?.range.fromDate ?? fromDate)} – {day(report?.range.toDate ?? toDate)}</Tag>
        <DatePicker size="small" format="DD/MM/YYYY" allowClear={false} value={dayjs(fromDate)} onChange={(v) => v && setFromDate(v.format('YYYY-MM-DD'))} />
        <DatePicker size="small" format="DD/MM/YYYY" allowClear={false} value={dayjs(toDate)} onChange={(v) => v && setToDate(v.format('YYYY-MM-DD'))} />
        <div style={{ flex: 1 }} />
        <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>Refresh</Button>
        <Button size="small" icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>Report Settings</Button>
        <Button size="small" icon={<PrinterOutlined />} disabled={!report}
          onClick={() => void printDailyCashFlowReport({ companyKey: companyKey!, ...report!.range })
            .catch((e) => message.error(e?.message || 'Unable to print report'))}>Print</Button>
        <Button size="small" type="primary" icon={<DownloadOutlined />} disabled={!report} onClick={exportExcel}>Export XLSX</Button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5" style={{ padding: 10, background: '#f5f5f5' }}>
        {show('salesKpis') && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 6 }}>
          {summary.map(([label, value, color]) => (
            <div key={label} className="bg-white border rounded" style={{ padding: '8px 10px', borderLeft: `3px solid ${color || '#8c8c8c'}` }}>
              <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase' }}>{label}</Text>
              <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 600, color }}>{fmt(value)} <Text type="secondary" style={{ fontSize: 10 }}>BIF</Text></div>
            </div>
          ))}
          <div className="bg-white border rounded" style={{ padding: '8px 10px' }}><Text type="secondary">Cash Client Invoices</Text><div className="text-lg font-semibold">{report?.salesInvoiceCreationSummary?.cashClientInvoices ?? 0}</div></div>
          <div className="bg-white border rounded" style={{ padding: '8px 10px' }}><Text type="secondary">Credit Client Invoices</Text><div className="text-lg font-semibold">{report?.salesInvoiceCreationSummary?.creditClientInvoices ?? 0}</div></div>
          <div className="bg-white border rounded" style={{ padding: '8px 10px' }}><Text type="secondary">Net Sales Created</Text><div className="text-lg font-semibold">{fmt(report?.salesInvoiceRegister?.totals?.netAmount)} BIF</div></div>
          <div className="bg-white border rounded" style={{ padding: '8px 10px' }}><Text type="secondary">Sales Outstanding</Text><div className="text-lg font-semibold">{fmt(report?.salesInvoiceRegister?.totals?.outstandingAmount)} BIF</div></div>
        </div>}
        {show('salesKpis') && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 6 }}>
          {(report?.salesDepartmentSummary ?? []).map((d) => <div key={d.department} className="bg-white border rounded min-w-0" style={{ padding: '8px 10px' }}>
            <Text strong>{d.department}</Text>
            <div className="text-xs text-gray-500">Cash {fmt(d.cashSales)} · Credit {fmt(d.creditSales)}</div>
            <div className="font-semibold tabular-nums">Net Sales {fmt(d.totalSales)} BIF</div>
            <div className="text-xs text-gray-500">Received {fmt(d.received)} · Outstanding {fmt(d.outstanding)}</div>
          </div>)}
        </div>}
        <Text type="secondary" style={{ fontSize: 11 }}>
          Sales invoice creation source: Sales DB `sales_head`. Created today: <b>{report?.salesInvoiceCreationSummary?.totalCreatedToday ?? 0}</b>. Selected period: <b>{report?.salesInvoiceCreationSummary?.totalCreatedInSelectedPeriod ?? invoices.length}</b>.
        </Text>
        {report?.warnings?.map((w) => <Alert key={w} type="warning" showIcon message={w} />)}

        <div style={pair}>
          {show('cashSales') && receipts('Section 1 — Cash Sales (Cash Clients), Department Wise', report?.cashSales)}
          {show('creditSales') && receipts('Section 1 — Credit Sales (Credit Clients), Department Wise', report?.creditSales)}
        </div>

        {show('salesDepartment') && <Section title="Sales KPI Details — Department Wise" rows={report?.salesDepartmentSummary ?? []} rowKey="department" loading={loading}
          columns={[text('Department', 'department'), amount('Cash Sales', 'cashSales'), amount('Credit Sales', 'creditSales'), amount('Credit Note', 'creditNoteAmount'), amount('Total Net Sales', 'totalSales'), amount('Received', 'received'), amount('Outstanding', 'outstanding'), text('Invoices', 'invoiceCount')]} />}

        {show('otherReceived') && transactions('Section 2 — Other Cash Received (Every Receipt Except Sales Collections)', ['__OTHER_RECEIVED__'])}

        {show('cashPaidExpenses') && <Section title="Section 3a — Cash Paid Expenses" rows={cashPaidExpenseRows} columns={txnColumns.filter((_, i) => visibleTxnColumns.includes(['date','voucher','party','approval','mode','received','paid'][i]))} rowKey="id" loading={loading} />}
        {show('hrms') && <Section title="Section 3b — HRMS Expense" rows={hrmsRows} columns={txnColumns.filter((_, i) => visibleTxnColumns.includes(['date','voucher','party','approval','mode','received','paid'][i]))} rowKey="id" loading={loading} />}
        {show('sti') && <Section title="Section 3c — STI Expenses" rows={stiRows} columns={stiColumns} rowKey="id" loading={loading} />}
        {show('otherPaid') && <Section title="Section 4 — Other Cash Paid" rows={otherPaidRows.filter((t) => !['SI_EXPENSE', 'PURCHASE_EXPENSE'].includes(t.sourceType))} columns={txnColumns.filter((_, i) => visibleTxnColumns.includes(['date','voucher','party','approval','mode','received','paid'][i]))} rowKey="id" loading={loading} />}

        <div className="bg-white border rounded flex flex-wrap justify-between gap-4" style={{ padding: '24px 10px 8px', fontSize: 11 }}>
          <span>Prepared by: ______________________</span>
          <span>Checked by: ______________________</span>
          <span>Approved by (CEO): ______________________</span>
        </div>
      </div>
      <Modal title="Daily Cash Report Settings" open={settingsOpen} onCancel={() => setSettingsOpen(false)} onOk={() => setSettingsOpen(false)} okText="Apply Settings" width={620}>
        <div className="space-y-4">
          <div><Text strong>Sections to display</Text><div className="grid grid-cols-2 gap-2 mt-2">
            {SECTION_OPTIONS.map(([key, label]) => <Checkbox key={key} checked={show(key)} onChange={(e) => setVisibleSections((old) => e.target.checked ? [...old, key] : old.filter((v) => v !== key))}>{label}</Checkbox>)}
          </div></div>
          <div><Text strong>Transaction columns to display</Text><div className="grid grid-cols-2 gap-2 mt-2">
            {TXN_COLUMN_OPTIONS.map(([key, label]) => <Checkbox key={key} checked={visibleTxnColumns.includes(key)} onChange={(e) => setVisibleTxnColumns((old) => e.target.checked ? [...old, key] : old.filter((v) => v !== key))}>{label}</Checkbox>)}
          </div></div>
          <div className="flex gap-2"><Button size="small" onClick={() => { setVisibleSections(defaultSections); setVisibleTxnColumns(defaultColumns); }}>Reset Defaults</Button><Text type="secondary" className="text-xs">Settings affect the on-screen sections and transaction columns. Excel and PDF exports retain all transaction details.</Text></div>
        </div>
      </Modal>
    </div>
  );
};

export default DailyCashReport;
