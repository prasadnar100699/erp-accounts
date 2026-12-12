import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  Space,
  Statistic,
  Table,
  Typography,
  message,
} from 'antd';
import {
  DownloadOutlined,
  ReloadOutlined,
  PrinterOutlined,
  PaperClipOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { useCompany } from '@/context/CompanyContext';
import { todayYmd } from '@/lib/dateFormat';
import {
  fetchDailyCashFlowReport,
  printDailyCashFlowReport,
  openDailyCashExpenseAttachment,
  type DailyCashDepartmentRow,
  type DailyCashExpenseRow,
  type DailyCashFlowReport,
  type DailyCashOtherReceipt,
  type DailyCashSalesReceiptRow,
} from '@/features/cashier/api/dailyCashReportApi';

const { Text, Title } = Typography;
const money = (value: number | string | null | undefined) =>
  Number(value ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const dateText = (value?: string) =>
  value ? dayjs(value).format('DD/MM/YYYY') : '—';

const DailyCashReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ? Number(company.company_key) : undefined;

  const [fromDate, setFromDate] = useState<Dayjs>(() =>
    dayjs(todayYmd()).startOf('month'),
  );
  const [toDate, setToDate] = useState<Dayjs>(() => dayjs(todayYmd()));
  const [report, setReport] = useState<DailyCashFlowReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!companyKey) {
      setReport(null);
      return;
    }
    if (fromDate.isAfter(toDate, 'day')) {
      message.warning('From Date cannot be later than To Date.');
      return;
    }

    setLoading(true);
    try {
      const result = await fetchDailyCashFlowReport({
        companyKey,
        fromDate: fromDate.format('YYYY-MM-DD'),
        toDate: toDate.format('YYYY-MM-DD'),
      });
      setReport(result);
    } catch (error: any) {
      message.error(error?.response?.data?.message || error?.message || 'Failed to load Daily Cash Report');
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [companyKey, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const allMplus = useMemo(() => {
    if (!report) return 0;
    const departmentMplus =
      Number(report.cashSales?.totals?.mplus ?? 0) +
      Number(report.creditSales?.totals?.mplus ?? 0);
    const otherMplus = (report.otherCashReceived?.rows ?? [])
      .filter((row) => row.mode === 'WALLET')
      .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
    return departmentMplus + otherMplus;
  }, [report]);

  const totalCashReceived = useMemo(() => {
    if (!report) return 0;
    return Number(report.cashSummary?.netTotalSalesCash ?? 0) +
      Number(report.cashSummary?.otherCashReceived ?? 0);
  }, [report]);

  const departmentColumns: ColumnsType<DailyCashDepartmentRow> = [
    {
      title: 'Department',
      dataIndex: 'department',
      render: (value) => <Text>{value}</Text>,
    },
    {
      title: 'Cash In Hand (BIF)',
      dataIndex: 'cashInHand',
      align: 'right',
      width: 190,
      render: (value) => money(value),
    },
    {
      title: 'Credit Note (BIF)',
      dataIndex: 'creditNote',
      align: 'right',
      width: 180,
      render: (value) => money(value),
    },
  ];

  const creditDepartmentColumns: ColumnsType<DailyCashDepartmentRow> = [
    ...departmentColumns,
    { title: 'Credit Client Sale (BIF)', dataIndex: 'creditSaleAmount', align: 'right', width: 190, render: money },
  ];

  const cashSalesReceiptColumns: ColumnsType<DailyCashSalesReceiptRow> = [
    { title: 'Receipt Date', dataIndex: 'date', width: 110, render: dateText },
    { title: 'Sales Invoice No.', dataIndex: 'invoiceNo', width: 175 },
    { title: 'Receipt / Voucher No.', dataIndex: 'receiptNo', width: 175 },
    { title: 'Received From', dataIndex: 'receivedFrom', width: 190 },
    {
      title: 'Payment Mode',
      dataIndex: 'paymentMode',
      width: 130,
      render: (value: string) => <Text strong>{value}</Text>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      align: 'right',
      width: 160,
      render: (value: number, row) => `${money(value)} ${row.currencyCode || 'BIF'}`,
    },
  ];

  const otherReceiptColumns: ColumnsType<DailyCashOtherReceipt> = [
    { title: 'Date', dataIndex: 'date', width: 105, render: dateText },
    { title: 'Type', dataIndex: 'type', width: 160 },
    { title: 'Reference', dataIndex: 'reference', width: 140 },
    { title: 'Received From', dataIndex: 'receivedFrom', width: 170 },
    { title: 'Description', dataIndex: 'description', ellipsis: true },
    { title: 'Mode', dataIndex: 'mode', width: 100 },
    {
      title: 'Amount (BIF)',
      dataIndex: 'amount',
      align: 'right',
      width: 150,
      render: money,
    },
  ];

  const expenseColumns: ColumnsType<DailyCashExpenseRow> = [
    { title: 'Date', dataIndex: 'date', width: 105, render: dateText },
    { title: 'Type', dataIndex: 'type', width: 155 },
    { title: 'Employee', dataIndex: 'party', width: 160 },
    { title: 'Expense Name', dataIndex: 'expenseName', width: 180 },
    { title: 'Description', dataIndex: 'description', ellipsis: true },
    {
      title: 'Amount (BIF)',
      dataIndex: 'amount',
      width: 150,
      align: 'right',
      render: money,
    },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 160 },
    { title: 'Attachment', dataIndex: 'attachments', width: 130, render: (items: DailyCashExpenseRow['attachments']) => items?.length ? <Space size={4} wrap>{items.map((file) => <Button key={file.documentKey} type="link" size="small" icon={<PaperClipOutlined />} onClick={() => void openDailyCashExpenseAttachment(file.documentKey)}>{file.fileName || 'View'}</Button>)}</Space> : <Text type="secondary">—</Text> },
  ];

  const exportExcel = () => {
    if (!report) return;
    setExporting(true);
    try {
      const rows: any[][] = [];
      const addRow = (startColumn: number, ...cells: any[]) => {
        const row = Array(11).fill('');
        cells.forEach((cell, index) => { row[startColumn + index] = cell; });
        rows.push(row);
      };

      addRow(2, 'DAILY CASH FLOW STATEMENT');
      addRow(1, 'Filter by Date', 'From Date', report.range.fromDate, 'To Date', report.range.toDate);
      addRow(2, 'Show department wise Cash for Cash Client and Credit Client');
      addRow(6, 'All Received through IBB Mplus', allMplus);
      addRow(2, 'Cash Sale', 'Cash In Hand', 'Credit Note');
      (report.cashSales?.rows ?? []).forEach((row) =>
        addRow(2, row.department, Number(row.cashInHand), Number(row.creditNote)),
      );
      addRow(2, 'Total', Number(report.cashSales?.totals?.cashInHand ?? 0), Number(report.cashSales?.totals?.creditNote ?? 0));
      addRow(2, 'Total Sale Cash', Number(report.cashSales?.totals?.totalSaleCash ?? 0));
      addRow(2);
      addRow(2, 'CASH SALES RECEIPTS BY PAYMENT MODE');
      addRow(2, 'Cash Receipts', Number(report.cashSalesReceipts?.totals?.cash ?? 0), 'IBB M Plus Receipts', Number(report.cashSalesReceipts?.totals?.ibbMPlus ?? 0), 'Total Receipts', Number(report.cashSalesReceipts?.totals?.total ?? 0));
      addRow(2, 'Receipt Date', 'Sales Invoice No.', 'Receipt / Voucher No.', 'Received From', 'Payment Mode', 'Amount', 'Currency');
      (report.cashSalesReceipts?.rows ?? []).forEach((row) =>
        addRow(2, row.date, row.invoiceNo, row.receiptNo, row.receivedFrom, row.paymentMode, Number(row.amount), row.currencyCode),
      );
      addRow(2);
      addRow(2, 'Credit Sale', 'Cash In Hand', 'Credit Note', 'Credit Client Sale');
      (report.creditSales?.rows ?? []).forEach((row) =>
        addRow(2, row.department, Number(row.cashInHand), Number(row.creditNote), Number(row.creditSaleAmount ?? 0)),
      );
      addRow(2, 'Total', Number(report.creditSales?.totals?.cashInHand ?? 0), Number(report.creditSales?.totals?.creditNote ?? 0), Number(report.creditSales?.totals?.creditSaleAmount ?? 0));
      addRow(2);
      addRow(2, 'Other Cash Received');
      addRow(5, 'Date', 'Type', 'Received From', 'Description', 'Amount', 'Mode / Reference');
      (report.otherCashReceived?.rows ?? []).forEach((row) =>
        addRow(5, row.date, row.type, row.receivedFrom, row.description,
          Number(row.amount), `${row.mode}${row.reference ? ` / ${row.reference}` : ''}`),
      );
      addRow(5, 'Total Other Cash Received', '', '', '', Number(report.otherCashReceived?.total ?? 0));
      addRow(2);
      addRow(6, 'List of all expenses');
      addRow(5, 'Date', 'Type', 'Employee | Expense', 'Description', 'Amount', 'Approved By');
      (report.expenses?.groups ?? []).forEach((group) => {
        addRow(2, group.label);
        group.rows.forEach((row) =>
          addRow(5, row.date, row.type, row.party, row.expenseName || '', row.description, Number(row.amount), row.approvedBy),
        );
        addRow(2, `Total ${group.label}`, '', '', '', Number(group.total));
      });
      addRow(2);
      addRow(2, 'TOTAL EXPENSES Paid', Number(report.expenses?.total ?? 0));
      addRow(2, 'EXPENSES WITH BILLS', Number(report.expenses?.withBills ?? 0));
      addRow(2, 'Expenses without Bills & Request', Number(report.expenses?.withoutBills ?? 0));
      addRow(2);
      addRow(2, 'Total Cash Received', totalCashReceived);
      addRow(2, 'Total Cash Payment', Number(report.expenses?.total ?? 0));
      addRow(2, 'Opening Cash Balance', Number(report.cashSummary?.openingCashBalance ?? 0));
      addRow(2, 'Cash After Expenses', Number(report.cashSummary?.cashAfterExpenses ?? 0));

      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      worksheet['!cols'] = [
        { wch: 3 }, { wch: 18 }, { wch: 32 }, { wch: 18 }, { wch: 18 },
        { wch: 14 }, { wch: 20 }, { wch: 24 }, { wch: 34 }, { wch: 18 }, { wch: 22 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily Cash Flow');
      XLSX.writeFile(
        workbook,
        `daily-cash-flow_${report.range.fromDate}_${report.range.toDate}.xlsx`,
      );
      message.success('Daily Cash Report Excel downloaded.');
    } catch (error) {
      message.error('Unable to export Daily Cash Report.');
    } finally {
      setExporting(false);
    }
  };

  const renderDepartmentSection = (
    title: string,
    section?: DailyCashFlowReport['cashSales'] | DailyCashFlowReport['creditSales'],
    key: string,
  ) => (
    <Card
      key={key}
      size="small"
      title={title}
      style={{ borderRadius: 8 }}
      styles={{ body: { padding: 0 } }}
      extra={<Text type="secondary">BIF</Text>}
    >
      <Table
        size="small"
        rowKey={(row) => `${key}-${row.departmentId}`}
        columns={key === 'credit' ? creditDepartmentColumns : departmentColumns}
        dataSource={section?.rows ?? []}
        pagination={false}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No department records" /> }}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0}><Text strong>Total</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={1} align="right">
              <Text strong>{money(section?.totals?.cashInHand)}</Text>
            </Table.Summary.Cell>
            <Table.Summary.Cell index={2} align="right">
              <Text strong>{money(section?.totals?.creditNote)}</Text>
            </Table.Summary.Cell>
            {key === 'credit' && <Table.Summary.Cell index={3} align="right"><Text strong>{money(section?.totals?.creditSaleAmount)}</Text></Table.Summary.Cell>}
          </Table.Summary.Row>
        )}
      />
      {key === 'cash' && (
        <div style={{ padding: '7px 12px', borderTop: '1px solid #f0f0f0', textAlign: 'right' }}>
          <Text strong>Total Sale Cash: </Text>
          <Text strong>{money(section?.totals?.totalSaleCash)} BIF</Text>
        </div>
      )}
    </Card>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%', padding: 6 }}>
      <Card size="small" style={{ marginBottom: 6, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <Title level={5} style={{ margin: 0 }}>Daily Cash Flow Statement</Title>
            <Text type="secondary">Department-wise cash sales, receipts and expense summary.</Text>
          </div>
          <Space size={6} wrap>
            <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
              Refresh
            </Button>
            <Button size="small" icon={<PrinterOutlined />} disabled={!report || !companyKey} onClick={() => void printDailyCashFlowReport({ companyKey: companyKey!, fromDate: fromDate.format('YYYY-MM-DD'), toDate: toDate.format('YYYY-MM-DD') }).catch((e) => message.error(e?.message || 'Unable to print report'))}>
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
              Download Excel
            </Button>
          </Space>
        </div>
      </Card>

      <Card size="small" style={{ marginBottom: 6, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <Space wrap size={8}>
          <Text strong>Filter by Date</Text>
          <Text type="secondary">From Date</Text>
          <DatePicker
            size="small"
            value={fromDate}
            format="DD/MM/YYYY"
            onChange={(value) => value && setFromDate(value)}
          />
          <Text type="secondary">To Date</Text>
          <DatePicker
            size="small"
            value={toDate}
            format="DD/MM/YYYY"
            onChange={(value) => value && setToDate(value)}
          />
          <Button size="small" type="primary" onClick={() => void load()} loading={loading}>
            Apply Filter
          </Button>
        </Space>
      </Card>

      {report?.warnings?.map((warning, index) => (
        <Alert key={index} type="warning" showIcon message={warning} style={{ marginBottom: 6 }} />
      ))}

      <Card
        size="small"
        title="Show department wise Cash for Cash Client and Credit Client"
        style={{ marginBottom: 6, borderRadius: 8 }}
        styles={{ body: { padding: 8 } }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 6, marginBottom: 8 }}>
          <Card size="small" style={{ borderRadius: 6 }}><Statistic title="All Received through IBB Mplus" value={allMplus} precision={2} /></Card>
          <Card size="small" style={{ borderRadius: 6 }}><Statistic title="Total Cash Received" value={totalCashReceived} precision={2} /></Card>
          <Card size="small" style={{ borderRadius: 6 }}><Statistic title="Total Cash Payment" value={report?.expenses?.total ?? 0} precision={2} /></Card>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 8 }}>
          {renderDepartmentSection('Cash Sale', report?.cashSales, 'cash')}
          {renderDepartmentSection('Credit Sale', report?.creditSales, 'credit')}
        </div>
      </Card>

      <Card
        size="small"
        title="Daily Cash Sales Receipts by Payment Mode"
        style={{ marginBottom: 6, borderRadius: 8 }}
        styles={{ body: { padding: 8 } }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8, marginBottom: 8 }}>
          <Card size="small" style={{ borderRadius: 6 }}>
            <Statistic
              title={`Cash Receipts (${report?.cashSalesReceipts?.totals?.cashCount ?? 0})`}
              value={report?.cashSalesReceipts?.totals?.cash ?? 0}
              precision={2}
              suffix="BIF"
            />
          </Card>
          <Card size="small" style={{ borderRadius: 6 }}>
            <Statistic
              title={`IBB M Plus Receipts (${report?.cashSalesReceipts?.totals?.ibbMPlusCount ?? 0})`}
              value={report?.cashSalesReceipts?.totals?.ibbMPlus ?? 0}
              precision={2}
              suffix="BIF"
            />
          </Card>
          <Card size="small" style={{ borderRadius: 6 }}>
            <Statistic
              title={`Total Cash Sales Receipts (${report?.cashSalesReceipts?.totals?.count ?? 0})`}
              value={report?.cashSalesReceipts?.totals?.total ?? 0}
              precision={2}
              suffix="BIF"
            />
          </Card>
        </div>
        <Table
          size="small"
          rowKey="id"
          columns={cashSalesReceiptColumns}
          dataSource={report?.cashSalesReceipts?.rows ?? []}
          pagination={{ pageSize: 10, size: 'small', showSizeChanger: false }}
          scroll={{ x: 900 }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No Cash Sales receipts for this date range" /> }}
          summary={() => (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0} colSpan={5}>
                <Text strong>Total Cash Sales Receipts</Text>
              </Table.Summary.Cell>
              <Table.Summary.Cell index={5} align="right">
                <Text strong>{money(report?.cashSalesReceipts?.totals?.total ?? 0)} BIF</Text>
              </Table.Summary.Cell>
            </Table.Summary.Row>
          )}
        />
      </Card>

      <Card
        size="small"
        title="Other Cash Received"
        style={{ marginBottom: 6, borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
        extra={<Text strong>{money(report?.otherCashReceived?.total)} BIF</Text>}
      >
        <Table
          size="small"
          rowKey="id"
          columns={otherReceiptColumns}
          dataSource={report?.otherCashReceived?.rows ?? []}
          pagination={{ pageSize: 10, size: 'small', showSizeChanger: false }}
          scroll={{ x: 1050 }}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No other cash received" /> }}
        />
      </Card>

      <Card
        size="small"
        title="List of all expenses"
        style={{ marginBottom: 6, borderRadius: 8 }}
        styles={{ body: { padding: 8 } }}
      >
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          {(report?.expenses?.groups ?? []).map((group) => (
            <Card
              key={group.key}
              size="small"
              title={group.label}
              style={{ borderRadius: 6 }}
              styles={{ body: { padding: 0 } }}
              extra={<Text strong>{money(group.total)} BIF</Text>}
            >
              <Table
                size="small"
                rowKey="id"
                columns={expenseColumns}
                dataSource={group.rows}
                pagination={group.rows.length > 10 ? { pageSize: 10, size: 'small', showSizeChanger: false } : false}
                scroll={{ x: 1250 }}
                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`No ${group.label.toLowerCase()}`} /> }}
              />
            </Card>
          ))}
        </Space>
      </Card>

      <Card size="small" title="Cash Summary" style={{ borderRadius: 8 }} styles={{ body: { padding: 10 } }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 }}>
          <Statistic title="TOTAL EXPENSES Paid" value={report?.expenses?.total ?? 0} precision={2} />
          <Statistic title="EXPENSES WITH BILLS" value={report?.expenses?.withBills ?? 0} precision={2} />
          <Statistic title="Expenses without Bills & Request" value={report?.expenses?.withoutBills ?? 0} precision={2} />
          <Statistic title="Total Cash Received" value={totalCashReceived} precision={2} />
          <Statistic title="Total Cash Payment" value={report?.expenses?.total ?? 0} precision={2} />
          <Statistic title="Opening Cash Balance" value={report?.cashSummary?.openingCashBalance ?? 0} precision={2} />
          <Statistic title="Cash After Expenses" value={report?.cashSummary?.cashAfterExpenses ?? 0} precision={2} />
        </div>
      </Card>
    </div>
  );
};

export default DailyCashReport;
