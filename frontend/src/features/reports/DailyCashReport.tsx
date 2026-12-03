// frontend/src/features/reports/DailyCashReport.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  InputNumber,
  Row,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { DownloadOutlined, PrinterOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';

import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import { CashierDateRangeFilter, todayDateRange } from '@/features/cashier/components/CashierDateRangeFilter';

const { Text } = Typography;

const fmt = (n: number) => formatCurrency(Number(n || 0));
const fmtDate = (v?: string) => (v && dayjs(v).isValid() ? dayjs(v).format('DD-MM-YYYY') : '—');
const mono: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12 };

interface DeptRow {
  departmentId: number;
  department: string;
  cashInHand: number;
  mplus: number;
  creditNote: number;
}

interface SalesSection {
  rows: DeptRow[];
  totals: {
    cashInHand: number;
    mplus: number;
    creditNote: number;
    totalSaleCash: number;
  };
}

interface OtherRow {
  id: number;
  date: string;
  type: string;
  reference: string;
  receivedFrom: string;
  description: string;
  mode: string;
  amount: number;
}

interface ExpRow {
  id: number;
  date: string;
  type: string;
  party: string;
  description: string;
  amount: number;
  approvedBy: string;
  receiptNo: string;
  hasBill: boolean;
}

interface ExpGroup {
  key: string;
  label: string;
  rows: ExpRow[];
  total: number;
}

interface Report {
  range: { fromDate: string; toDate: string };
  cashSales: SalesSection;
  creditSales: SalesSection;
  otherCashReceived: { rows: OtherRow[]; total: number };
  expenses: {
    groups: ExpGroup[];
    total: number;
    withBills: number;
    withoutBills: number;
  };
  cashSummary: {
    openingCashBalance: number;
    netTotalSalesCash: number;
    otherCashReceived: number;
    totalCashCollected: number;
    totalExpenses: number;
    cashAfterExpenses: number;
  };
  warnings: string[];
}

const kpi = (label: string, value: React.ReactNode, color: string, subtitle?: string) => (
  <Col xs={12} sm={8} lg={4} style={{ flex: '1 1 180px' }}>
    <Card
      size="small"
      style={{ borderRadius: 8, borderLeft: `3px solid ${color}`, height: '100%' }}
      styles={{ body: { padding: '8px 12px' } }}
    >
      <Text type="secondary" style={{ fontSize: 12, display: 'block' }}>
        {label}
      </Text>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      {subtitle && (
        <Text type="secondary" style={{ fontSize: 11 }}>
          {subtitle}
        </Text>
      )}
    </Card>
  </Col>
);

const amt = (v: number) => <span style={mono}>{fmt(v)}</span>;

const SalesTable: React.FC<{ title: string; data?: SalesSection; loading: boolean }> = ({
  title,
  data,
  loading,
}) => {
  const t = data?.totals;
  const netLabel = title.startsWith('Cash')
    ? 'Total Sale Cash (Cash − Credit Note)'
    : 'Total Credit Client Cash (Cash − Credit Note)';

  const columns: ColumnsType<DeptRow> = [
    { title, dataIndex: 'department' },
    { title: 'Cash In Hand', dataIndex: 'cashInHand', align: 'right', width: 150, render: amt },
    { title: 'All Received through IBB Mplus', dataIndex: 'mplus', align: 'right', width: 200, render: amt },
    { title: 'Credit Note', dataIndex: 'creditNote', align: 'right', width: 140, render: amt },
  ];

  return (
    <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
      <Table<DeptRow>
        size="small"
        bordered
        columns={columns}
        dataSource={data?.rows ?? []}
        rowKey="departmentId"
        loading={loading}
        pagination={false}
        locale={{ emptyText: 'No entries' }}
        summary={() =>
          t ? (
            <Table.Summary>
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0}>Total</Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="right">
                  {amt(t.cashInHand)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right">
                  {amt(t.mplus)}
                </Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right">
                  {amt(t.creditNote)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
              <Table.Summary.Row style={{ background: '#f6ffed', fontWeight: 600 }}>
                <Table.Summary.Cell index={0}>{netLabel}</Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="right" colSpan={3}>
                  {amt(t.totalSaleCash)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            </Table.Summary>
          ) : null
        }
      />
    </Card>
  );
};

const DailyCashReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;

  const [range, setRange] = useState<[string, string]>(todayDateRange);
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [handover, setHandover] = useState<number>(0);
  const [retained, setRetained] = useState<number>(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: res } = await api.get('/daily-cash-report', {
        params: {
          fromDate: range[0],
          toDate: range[1],
          ...(companyKey != null ? { companyKey } : {}),
        },
      });
      setData(res.data);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to load daily cash report');
    } finally {
      setLoading(false);
    }
  }, [range, companyKey]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.cashSummary;
  const cashAfterExpenses = s?.cashAfterExpenses ?? 0;
  const actualToHandover = cashAfterExpenses - retained;
  const difference = actualToHandover - handover;
  const floatExceedsCash = retained > Math.max(0, cashAfterExpenses);

  // ── Excel Export ──
  const exportXlsx = () => {
    if (!data) return;

    const aoa: (string | number)[][] = [];
    const push = (...r: (string | number)[]) => aoa.push(r);

    push('DAILY CASH REPORT', '', `From ${fmtDate(data.range.fromDate)}`, `To ${fmtDate(data.range.toDate)}`);
    push();

    const pushSalesSection = (title: string, sec: SalesSection) => {
      const netLabel = title.startsWith('Cash') ? 'Total Sale Cash' : 'Total Credit Client Cash';
      push(title, 'Cash In Hand', 'All Received through IBB Mplus', 'Credit Note');
      sec.rows.forEach((r) => push(r.department, r.cashInHand, r.mplus, r.creditNote));
      push('Total', sec.totals.cashInHand, sec.totals.mplus, sec.totals.creditNote);
      push(netLabel, sec.totals.totalSaleCash);
      push();
    };

    pushSalesSection('Cash Sale', data.cashSales);
    pushSalesSection('Credit Sale', data.creditSales);

    push('Other Cash Received');
    push('Date', 'Type', 'Received From', 'Description', 'Mode', 'Amount');
    data.otherCashReceived.rows.forEach((r) =>
      push(fmtDate(r.date), r.type, r.receivedFrom, r.description, r.mode, r.amount),
    );
    push('Total (cash only)', '', '', '', '', data.otherCashReceived.total);
    push();

    push('List of all expenses');
    push('Date', 'Type', 'Employee | Expense', 'Description', 'Amount', 'Approved By', 'Bill');
    data.expenses.groups.forEach((g) => {
      push(g.label);
      g.rows.forEach((r) =>
        push(
          fmtDate(r.date),
          r.type,
          r.party,
          r.description,
          r.amount,
          r.approvedBy || '—',
          r.hasBill ? 'Yes' : 'No',
        ),
      );
      push(`Total ${g.label}`, '', '', '', g.total);
    });
    push();

    push('TOTAL EXPENSES PAID', '', '', '', data.expenses.total);
    push('EXPENSES WITH BILLS', '', '', '', data.expenses.withBills);
    push('Expenses without Bills & Request', '', '', '', data.expenses.withoutBills);
    push();

    push('CASH BALANCE SUMMARY');
    push('OPENING CASH BALANCE', s?.openingCashBalance ?? 0);
    push('NET TOTAL SALES CASH', s?.netTotalSalesCash ?? 0);
    push('OTHER CASH RECEIVED', s?.otherCashReceived ?? 0);
    push('TOTAL CASH COLLECTED', s?.totalCashCollected ?? 0);
    push('TOTAL EXPENSES', s?.totalExpenses ?? 0);
    push('CASH AFTER EXPENSES', cashAfterExpenses);
    push('CASH AFTER HANDOVER (FLOAT KEPT)', retained);
    push('ACTUAL CASH TO BE HANDOVER', actualToHandover);
    push('CASH HANDOVER', handover);
    push('CASH DIFFERENCE', difference);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 38 },
      { wch: 22 },
      { wch: 30 },
      { wch: 40 },
      { wch: 18 },
      { wch: 22 },
      { wch: 10 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Cash Report');
    XLSX.writeFile(wb, `daily-cash-report_${data.range.fromDate}_${data.range.toDate}.xlsx`);
  };

  const otherCols: ColumnsType<OtherRow> = [
    { title: 'Date', dataIndex: 'date', width: 100, render: fmtDate },
    { title: 'Type', dataIndex: 'type', width: 140 },
    { title: 'Received From', dataIndex: 'receivedFrom', width: 200, ellipsis: true },
    { title: 'Description', dataIndex: 'description', ellipsis: true },
    {
      title: 'Mode',
      dataIndex: 'mode',
      width: 90,
      render: (m: string) => <Tag style={{ margin: 0 }}>{m}</Tag>,
    },
    { title: 'Amount', dataIndex: 'amount', align: 'right', width: 150, render: amt },
  ];

  const expCols: ColumnsType<ExpRow> = [
    { title: 'Date', dataIndex: 'date', width: 100, render: fmtDate },
    { title: 'Type', dataIndex: 'type', width: 140 },
    { title: 'Employee | Expense', dataIndex: 'party', width: 260, ellipsis: true },
    { title: 'Description', dataIndex: 'description', ellipsis: true },
    { title: 'Amount', dataIndex: 'amount', align: 'right', width: 150, render: amt },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 150, render: (v: string) => v || '—' },
    {
      title: 'Bill',
      dataIndex: 'hasBill',
      width: 70,
      align: 'center',
      render: (v: boolean) => (v ? <Tag color="green" style={{ margin: 0 }}>Yes</Tag> : '—'),
    },
  ];

  const hasExpenses = useMemo(
    () => (data?.expenses.groups ?? []).some((g) => g.rows.length > 0),
    [data],
  );

  return (
    <div className="daily-cash-report" style={{ background: '#f5f6f8', minHeight: '100%', padding: 4 }}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-only { display: flex !important; }
          .daily-cash-report { background: #fff !important; padding: 0 !important; }
          .daily-cash-report .ant-card { box-shadow: none !important; border: 1px solid #d9d9d9 !important; break-inside: avoid; }
          .daily-cash-report .ant-input-number { border: none !important; box-shadow: none !important; background: transparent !important; }
          .daily-cash-report .ant-input-number-input { text-align: right !important; font-family: monospace; font-weight: 600; }
          .daily-cash-report .ant-input-number-handler-wrap { display: none !important; }
        }
      `}</style>

      {/* Header & Controls */}
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <Space size={8} wrap>
            <Text strong style={{ fontSize: 15 }}>
              Daily Cash Report
            </Text>
            <Text type="secondary" style={{ fontSize: 12 }}>
              From / To
            </Text>
            <CashierDateRangeFilter value={range} onChange={setRange} />
          </Space>
          <Space size={6} className="no-print">
            <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>
              Refresh
            </Button>
            <Button size="small" icon={<PrinterOutlined />} onClick={() => window.print()} disabled={!data}>
              Print
            </Button>
            <Button
              size="small"
              type="primary"
              icon={<DownloadOutlined />}
              onClick={exportXlsx}
              disabled={!data}
            >
              Download Excel
            </Button>
          </Space>
        </div>
      </Card>

      {/* Backend Warnings */}
      {data?.warnings?.map((w) => (
        <Alert key={w} type="warning" showIcon message={w} style={{ marginBottom: 4 }} />
      ))}

      {/* KPI Strip */}
      <Row gutter={[8, 8]} style={{ marginBottom: 4 }}>
        {kpi('Opening Balance', fmt(s?.openingCashBalance ?? 0), '#8c8c8c')}
        {kpi('Net Sales Cash', fmt(s?.netTotalSalesCash ?? 0), '#1677ff')}
        {kpi('Other Cash Received', fmt(s?.otherCashReceived ?? 0), '#722ed1')}
        {kpi('Total Expenses Paid', fmt(s?.totalExpenses ?? 0), '#f5222d')}
        {kpi('Cash After Expenses', fmt(cashAfterExpenses), '#52c41a')}
      </Row>

      {/* Department Sales Tables */}
      <Row gutter={[8, 8]} style={{ marginBottom: 4 }}>
        <Col xs={24} lg={12}>
          <SalesTable title="Cash Sale (Cash Clients)" data={data?.cashSales} loading={loading} />
        </Col>
        <Col xs={24} lg={12}>
          <SalesTable title="Credit Sale (Credit Clients)" data={data?.creditSales} loading={loading} />
        </Col>
      </Row>

      <ConfigProvider
        theme={{
          components: {
            Table: {
              cellPaddingBlockSM: 3,
              cellPaddingInlineSM: 8,
              cellFontSizeSM: 12,
              headerBg: '#fafafa',
            },
          },
        }}
      >
        {/* Other Cash Received */}
        <Card
          size="small"
          title="Other Cash Received"
          style={{ marginBottom: 4, borderRadius: 8 }}
          styles={{ body: { padding: 0 } }}
        >
          <Table<OtherRow>
            size="small"
            columns={otherCols}
            dataSource={data?.otherCashReceived.rows ?? []}
            rowKey="id"
            loading={loading}
            pagination={false}
            scroll={{ x: 900 }}
            locale={{ emptyText: 'No other cash received' }}
            summary={() => (
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={5}>
                  Total (cash only)
                </Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right">
                  {amt(data?.otherCashReceived.total ?? 0)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            )}
          />
        </Card>

        {/* Grouped Expenses */}
        <Card
          size="small"
          title="List of all expenses"
          style={{ marginBottom: 4, borderRadius: 8 }}
          styles={{ body: { padding: 0 } }}
        >
          {data?.expenses.groups.map((g, index) => (
            <div key={g.key}>
              <div
                style={{
                  background: '#f0f7ff',
                  padding: '4px 10px',
                  fontWeight: 600,
                  borderTop: index === 0 ? 'none' : '1px solid #f0f0f0',
                }}
              >
                {g.label}{' '}
                <Text type="secondary" style={{ fontSize: 12 }}>
                  ({g.rows.length})
                </Text>
              </div>
              <Table<ExpRow>
                size="small"
                columns={expCols}
                dataSource={g.rows}
                rowKey="id"
                showHeader={index === 0}
                pagination={false}
                scroll={{ x: 1000 }}
                locale={{ emptyText: 'No entries' }}
                summary={() => (
                  <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                    <Table.Summary.Cell index={0} colSpan={4}>
                      Total {g.label}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="right">
                      {amt(g.total)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5} colSpan={2} />
                  </Table.Summary.Row>
                )}
              />
            </div>
          ))}
          {!hasExpenses && !loading && (
            <div style={{ padding: 12, color: '#8c8c8c' }}>No cash expenses in this period</div>
          )}
          <div
            style={{
              padding: '8px 12px',
              background: '#fff1f0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 24,
            }}
          >
            <span>
              <Text type="secondary">TOTAL EXPENSES PAID </Text>
              <b>{fmt(data?.expenses.total ?? 0)}</b>
            </span>
            <span>
              <Text type="secondary">EXPENSES WITH BILLS </Text>
              <b>{fmt(data?.expenses.withBills ?? 0)}</b>
            </span>
            <span>
              <Text type="secondary">Expenses without Bills &amp; Request </Text>
              <b>{fmt(data?.expenses.withoutBills ?? 0)}</b>
            </span>
          </div>
        </Card>

        {/* Cash Balance Summary & Handover */}
        <Card size="small" title="Cash Balance Summary" style={{ borderRadius: 8 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(240px, 1fr) 200px',
              maxWidth: 540,
              gap: '6px 16px',
              alignItems: 'center',
            }}
          >
            {(
              [
                ['OPENING CASH BALANCE', s?.openingCashBalance],
                ['NET TOTAL SALES CASH', s?.netTotalSalesCash],
                ['OTHER CASH RECEIVED', s?.otherCashReceived],
                ['TOTAL CASH COLLECTED', s?.totalCashCollected],
                ['TOTAL EXPENSES', s?.totalExpenses],
                ['CASH AFTER EXPENSES', s?.cashAfterExpenses],
              ] as [string, number | undefined][]
            ).map(([label, val]) => (
              <React.Fragment key={label}>
                <Text strong>{label}</Text>
                <div style={{ textAlign: 'right' }}>{amt(val ?? 0)}</div>
              </React.Fragment>
            ))}

            <Text strong>CASH AFTER HANDOVER (float kept)</Text>
            <InputNumber
              min={0}
              max={Math.max(0, cashAfterExpenses)}
              value={retained}
              onChange={(v) => setRetained(Number(v ?? 0))}
              style={{ width: '100%' }}
              status={floatExceedsCash ? 'warning' : undefined}
            />

            <Text strong>ACTUAL CASH TO BE HANDOVER</Text>
            <div style={{ textAlign: 'right', fontWeight: 600 }}>{amt(actualToHandover)}</div>

            <Text strong>CASH HANDOVER</Text>
            <InputNumber
              min={0}
              value={handover}
              onChange={(v) => setHandover(Number(v ?? 0))}
              style={{ width: '100%' }}
            />

            <Text strong>CASH DIFFERENCE</Text>
            <div
              style={{
                textAlign: 'right',
                color: Math.abs(difference) < 0.01 ? '#389e0d' : '#cf1322',
                fontWeight: 600,
              }}
            >
              {amt(difference)}
            </div>
          </div>

          {floatExceedsCash && (
            <Alert
              type="warning"
              showIcon
              message="Float kept exceeds Cash After Expenses."
              style={{ marginTop: 8, maxWidth: 540 }}
            />
          )}

          <Text type="secondary" className="no-print" style={{ fontSize: 11, display: 'block', marginTop: 8 }}>
            Handover and float are entered here only for the printout / Excel; they are not stored.
          </Text>

          {/* Sign-off block visible when printing */}
          <div
            className="print-only"
            style={{
              display: 'none',
              justifyContent: 'space-between',
              marginTop: 36,
              paddingTop: 12,
              maxWidth: 640,
            }}
          >
            <div style={{ borderTop: '1px solid #595959', width: 200, paddingTop: 4, fontSize: 12 }}>
              Prepared / Handed Over By (Cashier)
            </div>
            <div style={{ borderTop: '1px solid #595959', width: 200, paddingTop: 4, fontSize: 12 }}>
              Verified / Received By (Approver)
            </div>
          </div>
        </Card>
      </ConfigProvider>
    </div>
  );
};

export default DailyCashReport;