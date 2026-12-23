import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Col, DatePicker, Input, Row, Select, Space, Statistic, Table, Tag, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import api from '@/lib/api';

const money = (value: unknown, currency?: string) => {
  const n = Number(value ?? 0);
  return `${currency ? `${currency} ` : ''}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const ForeignCurrencyPaymentsReport: React.FC = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [dates, setDates] = useState<[Dayjs | null, Dayjs | null]>([dayjs().startOf('month'), dayjs()]);
  const [transactionType, setTransactionType] = useState<string>();
  const [currency, setCurrency] = useState<string>();
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [partyId, setPartyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/fx/settlements', {
        params: {
          from_date: dates[0]?.format('YYYY-MM-DD'),
          to_date: dates[1]?.format('YYYY-MM-DD'),
          transaction_type: transactionType,
          currency,
          invoice_number: invoiceNumber.trim() || undefined,
          party_id: partyId.trim() || undefined,
        },
      });
      setRows(Array.isArray(data?.data) ? data.data : []);
      setSummary(data?.summary || {});
    } catch (error: any) {
      message.error(error?.response?.data?.message || 'Failed to load foreign-currency settlements');
    } finally {
      setLoading(false);
    }
  }, [dates, transactionType, currency, invoiceNumber, partyId]);

  useEffect(() => { void load(); }, [load]);

  const columns = useMemo(() => [
    { title: 'Payment Date', dataIndex: 'payment_date', width: 115, render: (v: string) => v ? dayjs(v).format('DD/MM/YYYY') : '—' },
    { title: 'Type', dataIndex: 'transaction_type', width: 105, render: (v: string) => <Tag color={v === 'SUPPLIER' ? 'blue' : 'purple'}>{v}</Tag> },
    { title: 'Party', dataIndex: 'party_name', width: 190, render: (v: string, r: any) => v || `Party ${r.party_id}` },
    { title: 'Invoice', dataIndex: 'invoice_number', width: 130 },
    { title: 'Invoice Date', dataIndex: 'invoice_date', width: 110, render: (v: string) => v ? dayjs(v).format('DD/MM/YYYY') : '—' },
    { title: 'Currency', dataIndex: 'invoice_currency', width: 85 },
    { title: 'Invoice FCY', dataIndex: 'invoice_foreign_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.invoice_currency) },
    { title: 'Invoice Rate', dataIndex: 'invoice_exchange_rate', align: 'right' as const, render: (v: unknown) => Number(v || 0).toFixed(6) },
    { title: 'Invoice Local', dataIndex: 'invoice_local_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.local_currency) },
    { title: 'Paid FCY', dataIndex: 'payment_foreign_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.invoice_currency) },
    { title: 'Payment Rate', dataIndex: 'payment_exchange_rate', align: 'right' as const, render: (v: unknown) => Number(v || 0).toFixed(6) },
    { title: 'Paid Local', dataIndex: 'payment_local_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.local_currency) },
    { title: 'Carrying Value', dataIndex: 'carrying_local_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.local_currency) },
    { title: 'FX Gain', dataIndex: 'realized_fx_gain_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.local_currency) },
    { title: 'FX Loss', dataIndex: 'realized_fx_loss_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.local_currency) },
    { title: 'Outstanding FCY', dataIndex: 'outstanding_foreign_amount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.invoice_currency) },
    { title: 'Bank Reference', dataIndex: 'bank_reference', width: 140 },
    { title: 'Payment Reference', dataIndex: 'payment_reference', width: 140 },
    { title: 'Journal ID', dataIndex: 'journal_entry_id', width: 95 },
    { title: 'Status', dataIndex: 'status', width: 95, render: (v: string) => <Tag color={v === 'POSTED' ? 'success' : 'warning'}>{v}</Tag> },
  ], []);

  const exportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(rows.map((r) => ({
      PaymentDate: r.payment_date, TransactionType: r.transaction_type, Party: r.party_name, PartyId: r.party_id,
      InvoiceNumber: r.invoice_number, InvoiceDate: r.invoice_date, InvoiceCurrency: r.invoice_currency, LocalCurrency: r.local_currency,
      InvoiceForeignAmount: r.invoice_foreign_amount, InvoiceRate: r.invoice_exchange_rate,
      InvoiceLocalAmount: r.invoice_local_amount, PaymentForeignAmount: r.payment_foreign_amount,
      PaymentRate: r.payment_exchange_rate, PaymentLocalAmount: r.payment_local_amount,
      CarryingLocalAmount: r.carrying_local_amount, RealizedFxDifference: r.realized_fx_difference,
      RealizedFxType: r.realized_fx_type, FxGain: r.realized_fx_gain_amount, FxLoss: r.realized_fx_loss_amount,
      OutstandingForeignAmount: r.outstanding_foreign_amount, OutstandingLocalBookValue: r.outstanding_local_book_value,
      BankReference: r.bank_reference, PaymentReference: r.payment_reference, TransactionNumber: r.transaction_number,
      BankName: r.bank_name, ProofPath: r.proof_path, SwiftReference: r.swift_reference, RateSource: r.rate_source, PaymentMode: r.payment_mode, FiscalPeriodId: r.fiscal_period_id,
      JournalEntryId: r.journal_entry_id, Status: r.status,
    })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'FX Settlements');
    XLSX.writeFile(workbook, `foreign-currency-settlements-${dayjs().format('YYYYMMDD-HHmm')}.xlsx`);
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Foreign Currency Payments</h1>
          <p className="text-sm text-slate-500">Supplier and agent settlement history, exchange rates and realized FX impact.</p>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>Refresh</Button>
          <Button type="primary" icon={<DownloadOutlined />} onClick={exportExcel} disabled={!rows.length}>Export Excel</Button>
        </Space>
      </div>

      <Card size="small">
        <Row gutter={[12, 12]} align="bottom">
          <Col xs={24} md={7}><div className="text-xs text-slate-500 mb-1">Payment date range</div><DatePicker.RangePicker className="w-full" value={dates} onChange={(v) => setDates(v || [null, null])} /></Col>
          <Col xs={12} md={4}><div className="text-xs text-slate-500 mb-1">Transaction type</div><Select allowClear className="w-full" placeholder="All types" value={transactionType} onChange={setTransactionType} options={[{ value: 'SUPPLIER', label: 'Supplier' }, { value: 'AGENT', label: 'Agent' }]} /></Col>
          <Col xs={12} md={3}><div className="text-xs text-slate-500 mb-1">Currency</div><Input placeholder="USD" value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></Col>
          <Col xs={12} md={4}><div className="text-xs text-slate-500 mb-1">Party ID</div><Input placeholder="Party ID" value={partyId} onChange={(e) => setPartyId(e.target.value)} /></Col>
          <Col xs={12} md={4}><div className="text-xs text-slate-500 mb-1">Invoice number</div><Input placeholder="Search invoice" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} /></Col>
          <Col xs={24} md={2}><Button block icon={<SearchOutlined />} onClick={() => void load()}>Apply</Button></Col>
        </Row>
      </Card>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}><Card><Statistic title="Settlements" value={summary.paymentCount || 0} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Currencies" value={summary.currencyCount || 0} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Realized FX gain" value={summary.gain || 0} precision={2} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="Realized FX loss" value={summary.loss || 0} precision={2} /></Card></Col>
      </Row>
      {!!summary.byCurrency?.length && (
        <Card title="Currency Summary" size="small">
          <Table
            rowKey={(r: any) => `${r.invoiceCurrency}-${r.localCurrency}`}
            size="small"
            pagination={false}
            dataSource={summary.byCurrency}
            columns={[
              { title: 'Invoice Currency', dataIndex: 'invoiceCurrency' },
              { title: 'Local Currency', dataIndex: 'localCurrency' },
              { title: 'Payments', dataIndex: 'paymentCount', align: 'right' as const },
              { title: 'Foreign Paid', dataIndex: 'foreignAmount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.invoiceCurrency) },
              { title: 'Local Paid', dataIndex: 'localAmount', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.localCurrency) },
              { title: 'FX Gain', dataIndex: 'gain', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.localCurrency) },
              { title: 'FX Loss', dataIndex: 'loss', align: 'right' as const, render: (v: unknown, r: any) => money(v, r.localCurrency) },
            ] as any}
          />
        </Card>
      )}
      <Card bodyStyle={{ padding: 0 }}>
        <Table rowKey="id" size="small" loading={loading} columns={columns as any} dataSource={rows} scroll={{ x: 2300 }} pagination={{ pageSize: 25, showSizeChanger: true }} />
      </Card>
    </div>
  );
};

export default ForeignCurrencyPaymentsReport;
