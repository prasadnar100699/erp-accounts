import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Table, Tag, Typography, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import * as XLSX from 'xlsx';
import { useCompany } from '@/context/CompanyContext';
import { todayYmd } from '@/lib/dateFormat';
import {
  fetchDailyCashFlowReport,
  printDailyCashFlowReport,
  type DailyCashDepartmentRow,
  type DailyCashFlowReport,
  type DailyCashTypeSummary,
} from '@/features/cashier/api/dailyCashReportApi';

const { Text } = Typography;

const fmt = (value: number | string | null | undefined) =>
  Number(value ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const money = (value: number | string | null | undefined) => {
  const n = Number(value ?? 0);
  return Math.abs(n) < 0.005 ? (
    <span style={{ color: '#d9d9d9' }}>—</span>
  ) : (
    <span className="tabular-nums">{fmt(n)}</span>
  );
};

const formatDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MM YYYY') : v || '—';

const Kpi: React.FC<{
  label: string;
  value: string;
  sub?: string;
  color?: string;
  accent?: string;
}> = ({ label, value, sub, color, accent }) => (
  <div
    className="bg-white border rounded"
    style={{
      padding: '4px 10px',
      minWidth: 130,
      flex: '1 1 130px',
      borderLeft: `3px solid ${accent || '#d9d9d9'}`,
    }}
  >
    <Text
      type="secondary"
      style={{ fontSize: 10, textTransform: 'uppercase', lineHeight: 1.2, display: 'block' }}
    >
      {label}
    </Text>
    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color, lineHeight: 1.3 }}>
      {value}
    </div>
    {sub && (
      <Text type="secondary" style={{ fontSize: 10, lineHeight: 1.1 }}>
        {sub}
      </Text>
    )}
  </div>
);

const SectionCard: React.FC<{
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, badge, children }) => (
  <div className="bg-white border rounded overflow-hidden flex flex-col min-w-0">
    <div
      className="flex items-center justify-between gap-2 border-b"
      style={{ padding: '6px 10px', background: '#fafafa' }}
    >
      <Text strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.02em' }}>
        {title}
      </Text>
      {badge}
    </div>
    <div className="p-2">{children}</div>
  </div>
);

const DailyCashReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ? Number(company.company_key) : undefined;
  const [report, setReport] = useState<DailyCashFlowReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!companyKey) {
      setReport(null);
      return;
    }
    setLoading(true);
    try {
      const today = todayYmd();
      setReport(await fetchDailyCashFlowReport({ companyKey, fromDate: today, toDate: today }));
    } catch (error: any) {
      message.error(
        error?.response?.data?.message || error?.message || 'Failed to load Daily Cash Report',
      );
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [companyKey]);

  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    window.addEventListener('daily-cash-report:refresh', refresh);
    return () => window.removeEventListener('daily-cash-report:refresh', refresh);
  }, [load]);

  const openingCash = Number(report?.cashSummary?.openingCashBalance ?? 0);
  const netSalesCash = Number(
    report?.cashSummary?.netTotalSalesCash ?? report?.cashSales?.totals?.totalSaleCash ?? 0,
  );
  const otherCash = Number(
    report?.cashSummary?.otherCashReceived ?? report?.otherCashReceived?.total ?? 0,
  );
  const totalCashReceived = Number(report?.cashSummary?.totalCashCollected ?? 0);
  const allMplus = Number(report?.cashSummary?.totalIbbMPlusReceived ?? 0);
  const totalCashPaid = Number(report?.expenses?.total ?? 0);
  const cashAfterExpenses = Number(report?.cashSummary?.cashAfterExpenses ?? 0);

  const departmentColumns: ColumnsType<DailyCashDepartmentRow> = [
    { title: 'Department', dataIndex: 'department', ellipsis: true },
    { title: 'Cash (BIF)', dataIndex: 'cashInHand', align: 'right', width: 130, render: money },
    { title: 'IBB M Plus (BIF)', dataIndex: 'mplus', align: 'right', width: 135, render: money },
    {
      title: 'Total (BIF)',
      key: 'total',
      align: 'right',
      width: 135,
      render: (_v, row) => (
        <Text strong className="tabular-nums">
          {money(Number(row.cashInHand ?? 0) + Number(row.mplus ?? 0))}
        </Text>
      ),
    },
  ];

  const groupedColumns: ColumnsType<DailyCashTypeSummary> = [
    { title: 'Type / Module', dataIndex: 'type', ellipsis: true },
    { title: 'Cash (BIF)', dataIndex: 'cash', align: 'right', width: 120, render: money },
    { title: 'IBB M Plus (BIF)', dataIndex: 'ibbMPlus', align: 'right', width: 125, render: money },
    {
      title: 'Total (BIF)',
      dataIndex: 'total',
      align: 'right',
      width: 125,
      render: (v) => (
        <Text strong className="tabular-nums">
          {money(v)}
        </Text>
      ),
    },
    {
      title: 'Txns',
      dataIndex: 'count',
      align: 'right',
      width: 65,
      render: (v) => <span className="tabular-nums">{v ?? 0}</span>,
    },
  ];

  const exportExcel = () => {
    if (!report) return;
    setExporting(true);
    try {
      const rows: any[][] = [
        ['DAILY CASH FLOW STATEMENT'],
        ['Report Date', report.range.fromDate],
        [],
        ['DEPARTMENT-WISE CASH CLIENT'],
        ['Department', 'Cash', 'IBB M Plus', 'Total'],
        ...(report.cashSales?.rows ?? []).map((r) => [
          r.department,
          r.cashInHand,
          r.mplus,
          Number(r.cashInHand ?? 0) + Number(r.mplus ?? 0),
        ]),
        [
          'TOTAL',
          report.cashSales?.totals?.cashInHand ?? 0,
          report.cashSales?.totals?.mplus ?? 0,
          report.cashSales?.totals?.totalReceived ?? 0,
        ],
        [],
        ['DEPARTMENT-WISE CREDIT CLIENT RECEIPTS'],
        ['Department', 'Cash Received', 'IBB M Plus'],
        ...(report.creditSales?.rows ?? []).map((r) => [r.department, r.cashInHand, r.mplus]),
        [
          'TOTAL',
          report.creditSales?.totals?.cashInHand ?? 0,
          report.creditSales?.totals?.mplus ?? 0,
        ],
        [],
        ['CASH SALES RECEIPTS'],
        ['Payment Mode', 'Amount'],
        ['Cash', report.cashSalesReceipts?.totals?.cash ?? 0],
        ['IBB M Plus', report.cashSalesReceipts?.totals?.ibbMPlus ?? 0],
        ['Total', report.cashSalesReceipts?.totals?.total ?? 0],
        [],
        ['OTHER CASH RECEIVED BY TYPE'],
        ['Type / Module', 'Cash', 'IBB M Plus', 'Total', 'Transactions'],
        ...(report.otherCashReceived?.groups ?? []).map((r) => [
          r.type,
          r.cash,
          r.ibbMPlus,
          r.total,
          r.count,
        ]),
        [
          'TOTAL OTHER CASH RECEIVED',
          report.otherCashReceived?.cashTotal ?? 0,
          report.otherCashReceived?.ibbMPlusTotal ?? 0,
          report.otherCashReceived?.total ?? 0,
          report.otherCashReceived?.count ?? 0,
        ],
        [],
        ['CASH PAID BY TYPE'],
        ['Type / Module', 'Cash', 'IBB M Plus', 'Total', 'Transactions'],
        ...(report.expenses?.groups ?? []).map((r) => [
          r.type,
          r.cash,
          r.ibbMPlus,
          r.total,
          r.count,
        ]),
        [
          'TOTAL CASH PAID',
          report.expenses?.cashTotal ?? 0,
          report.expenses?.ibbMPlusTotal ?? 0,
          report.expenses?.total ?? 0,
          report.expenses?.count ?? 0,
        ],
        [],
        ['CASH SUMMARY'],
        ['Opening Cash Balance', report.cashSummary?.openingCashBalance ?? 0],
        ['Total Cash Received', totalCashReceived],
        ['Total IBB M Plus Received', allMplus],
        ['Total Cash Paid', report.expenses?.total ?? 0],
        ['Cash After Expenses', report.cashSummary?.cashAfterExpenses ?? 0],
      ];
      const sheet = XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols'] = [{ wch: 36 }, { wch: 20 }, { wch: 20 }, { wch: 20 }, { wch: 16 }];
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Daily Cash Report');
      XLSX.writeFile(book, `daily-cash-report_${report.range.fromDate}.xlsx`);
      message.success('Daily Cash Report Excel downloaded.');
    } catch {
      message.error('Unable to export Daily Cash Report.');
    } finally {
      setExporting(false);
    }
  };

  const reportDate = formatDate(report?.range?.fromDate ?? todayYmd());

  const renderDepartmentTable = (
    title: string,
    rows: DailyCashDepartmentRow[],
    totalCash: number,
    totalMplus: number,
  ) => (
    <SectionCard
      title={title}
      badge={
        <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
          Total: <b>{fmt(totalCash + totalMplus)} BIF</b>
        </Text>
      }
    >
      <Table<DailyCashDepartmentRow>
        size="small"
        bordered
        loading={loading}
        pagination={false}
        rowKey="departmentId"
        columns={departmentColumns}
        dataSource={rows}
        scroll={{ x: 480 }}
        locale={{ emptyText: 'No transactions for this section' }}
        summary={() => (
          <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
            <Table.Summary.Cell index={0}>Total</Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <span className="tabular-nums">{fmt(totalCash)}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <span className="tabular-nums">{fmt(totalMplus)}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">
              <span className="tabular-nums">{fmt(totalCash + totalMplus)}</span>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </SectionCard>
  );

  const renderGroupedTable = (
    title: string,
    groups: DailyCashTypeSummary[],
    total: number,
    cashTotal: number,
    mplusTotal: number,
    countTotal: number,
  ) => (
    <SectionCard
      title={title}
      badge={
        <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
          {countTotal} txns · <b>{fmt(total)} BIF</b>
        </Text>
      }
    >
      <Table<DailyCashTypeSummary>
        size="small"
        bordered
        loading={loading}
        pagination={false}
        rowKey="key"
        columns={groupedColumns}
        dataSource={groups}
        scroll={{ x: 520 }}
        locale={{ emptyText: 'No Cash or IBB M Plus transactions' }}
        summary={() => (
          <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
            <Table.Summary.Cell index={0}>Total</Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <span className="tabular-nums">{fmt(cashTotal)}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <span className="tabular-nums">{fmt(mplusTotal)}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">
              <span className="tabular-nums">{fmt(total)}</span>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">
              <span className="tabular-nums">{countTotal}</span>
            </Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </SectionCard>
  );

  const summaryData = [
    { key: 'opening', label: 'Opening Cash Balance', amount: openingCash },
    { key: 'sales', label: 'Net Total Sales Cash', amount: netSalesCash },
    { key: 'other', label: 'Other Cash Received', amount: otherCash },
    { key: 'collected', label: 'Total Cash Collected', amount: totalCashReceived, color: '#237804' },
    { key: 'mplus', label: 'Bill Paid via IBB M Plus', amount: allMplus, color: '#531dab' },
    { key: 'paid', label: 'Total Cash Paid / Expenses', amount: totalCashPaid, color: '#d46b08' },
    {
      key: 'closing',
      label: 'Cash After Expenses',
      amount: cashAfterExpenses,
      highlight: true,
      color: cashAfterExpenses < 0 ? '#cf1322' : '#1677ff',
    },
  ];

  const summaryColumns: ColumnsType<(typeof summaryData)[number]> = [
    {
      title: 'Particulars',
      dataIndex: 'label',
      render: (v, r) => (r.highlight ? <Text strong>{v}</Text> : v),
    },
    {
      title: 'Amount (BIF)',
      dataIndex: 'amount',
      align: 'right',
      width: 220,
      render: (v, r) => (
        <span
          className="tabular-nums"
          style={{
            fontWeight: r.highlight ? 700 : 600,
            fontSize: r.highlight ? 14 : undefined,
            color: r.color,
          }}
        >
          {fmt(v)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Compact Header Bar */}
      <div className="flex-shrink-0 border-b" style={{ padding: '6px 10px' }}>
        <div className="flex flex-wrap items-center gap-2">
          <Text strong style={{ fontSize: 14 }}>
            Daily Cash Report
          </Text>
          <Tag style={{ margin: 0 }}>{reportDate}</Tag>
          <Tag color="green" style={{ margin: 0 }}>
            Cash &amp; IBB M Plus Only
          </Tag>
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
            Refresh
          </Button>
          <Button
            size="small"
            icon={<PrinterOutlined />}
            disabled={!report || !companyKey}
            onClick={() =>
              void printDailyCashFlowReport({
                companyKey: companyKey!,
                fromDate: report!.range.fromDate,
                toDate: report!.range.toDate,
              }).catch((e) => message.error(e?.message || 'Unable to print report'))
            }
          >
            Print
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<DownloadOutlined />}
            onClick={exportExcel}
            loading={exporting}
            disabled={!report}
          >
            Export XLSX
          </Button>
        </div>
      </div>

      {/* Compact Single-Strip KPI Bar */}
      <div
        className="flex-shrink-0 border-b flex flex-wrap gap-1.5"
        style={{ padding: '6px 10px', background: '#fafafa' }}
      >
        <Kpi label="Opening Cash" value={fmt(openingCash)} sub="BIF" accent="#8c8c8c" />
        <Kpi label="Net Sales Cash" value={fmt(netSalesCash)} sub="BIF" accent="#1677ff" />
        <Kpi label="Other Cash Recd." value={fmt(otherCash)} sub="BIF" accent="#13c2c2" />
        <Kpi
          label="Total Cash Collected"
          value={fmt(totalCashReceived)}
          sub="BIF"
          color="#237804"
          accent="#52c41a"
        />
        <Kpi
          label="IBB M Plus"
          value={fmt(allMplus)}
          sub="BIF"
          color="#531dab"
          accent="#722ed1"
        />
        <Kpi
          label="Cash Paid / Expenses"
          value={fmt(totalCashPaid)}
          sub={`${report?.expenses?.count ?? 0} txns`}
          color="#d46b08"
          accent="#fa8c16"
        />
        <Kpi
          label="Cash After Expenses"
          value={fmt(cashAfterExpenses)}
          sub="Closing balance (BIF)"
          color={cashAfterExpenses < 0 ? '#cf1322' : '#1677ff'}
          accent={cashAfterExpenses < 0 ? '#f5222d' : '#1677ff'}
        />
      </div>

      {/* Scrollable Report Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5"
        style={{ padding: 10, background: '#f5f5f5' }}
      >
        {report?.warnings?.map((warning, i) => (
          <Alert key={i} type="warning" showIcon message={warning} />
        ))}

        {/* Department-Wise Receipts */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
            gap: 10,
          }}
        >
          {renderDepartmentTable(
            'Cash Client — Department Wise',
            report?.cashSales?.rows ?? [],
            Number(report?.cashSales?.totals?.cashInHand ?? 0),
            Number(report?.cashSales?.totals?.mplus ?? 0),
          )}
          {renderDepartmentTable(
            'Credit Client — Department Wise',
            report?.creditSales?.rows ?? [],
            Number(report?.creditSales?.totals?.cashInHand ?? 0),
            Number(report?.creditSales?.totals?.mplus ?? 0),
          )}
        </div>

        {/* Other Cash Received & Expenses */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
            gap: 10,
          }}
        >
          {renderGroupedTable(
            'Other Cash Received',
            report?.otherCashReceived?.groups ?? [],
            Number(report?.otherCashReceived?.total ?? 0),
            Number(report?.otherCashReceived?.cashTotal ?? 0),
            Number(report?.otherCashReceived?.ibbMPlusTotal ?? 0),
            Number(report?.otherCashReceived?.count ?? 0),
          )}
          {renderGroupedTable(
            'Cash Paid / Expenses',
            report?.expenses?.groups ?? [],
            Number(report?.expenses?.total ?? 0),
            Number(report?.expenses?.cashTotal ?? 0),
            Number(report?.expenses?.ibbMPlusTotal ?? 0),
            Number(report?.expenses?.count ?? 0),
          )}
        </div>

        {/* Cash Balance Summary */}
        <SectionCard
          title="Cash Balance Summary"
          badge={
            <Text strong className="tabular-nums" style={{ fontSize: 12, color: cashAfterExpenses < 0 ? '#cf1322' : '#1677ff' }}>
              Closing: {fmt(cashAfterExpenses)} BIF
            </Text>
          }
        >
          <Table
            size="small"
            bordered
            loading={loading}
            pagination={false}
            rowKey="key"
            columns={summaryColumns}
            dataSource={summaryData}
            onRow={(record) => ({
              style: record.highlight ? { background: '#f0f5ff' } : undefined,
            })}
          />
          <div
            className="flex flex-wrap justify-between gap-4 border-t mt-2.5 pt-2.5"
            style={{ color: '#8c8c8c', fontSize: 11 }}
          >
            <span>
              Prepared by:{' '}
              <span
                style={{
                  display: 'inline-block',
                  width: 150,
                  borderBottom: '1px solid #d9d9d9',
                  marginLeft: 6,
                }}
              />
            </span>
            <span>
              Checked by:{' '}
              <span
                style={{
                  display: 'inline-block',
                  width: 150,
                  borderBottom: '1px solid #d9d9d9',
                  marginLeft: 6,
                }}
              />
            </span>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};

export default DailyCashReport;