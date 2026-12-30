import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Select, Space, Table, Tag, Tooltip, Typography, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

import PostingToolbar from './PostingToolbar';
import { fetchPurchaseInvoices, syncPurchaseInvoice } from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag, roundPostingAmount } from '../utils/postingUtils';
import type { PurchaseInvoice, PostingStatus } from '../types/posting.types';
import { formatCurrency } from '@/lib/currencyFormatting';
import CreateCoaAccountModal from '@/components/coa/CreateCoaAccountModal';
import DailyRatesBulkModal from '@/features/fx-revaluation/components/DailyRatesBulkModal';

const { Text } = Typography;

const fmt = (n: number | null | undefined, _d = 0, currencyCode?: string | null) =>
  formatCurrency(roundPostingAmount(n), {
    currencyCode,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

interface PurchasePostingTableProps {
  onViewDetails: (invoiceId: number, type: 'PURCHASE') => void;
  refreshTrigger?: number;
  onPosted?: () => void;
}

const PurchasePostingTable: React.FC<PurchasePostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
  onPosted,
}) => {
  const [invoices, setInvoices] = useState<PurchaseInvoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [postingId, setPostingId] = useState<number | null>(null);
  const [coaSetup, setCoaSetup] = useState<{ invoiceId: number; supplierKey: number; supplierName: string; companyKey: string; coaCode: string; parentId: number } | null>(null);
  const [fxInvoice, setFxInvoice] = useState<PurchaseInvoice | null>(null);

  const [searchInvoice, setSearchInvoice] = useState('');
  const [searchSupplier, setSearchSupplier] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [ledgerStatus, setLedgerStatus] = useState<'ALL' | 'MISSING' | 'CREATED'>('ALL');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPurchaseInvoices({
        search_invoice: searchInvoice || undefined,
        search_supplier: searchSupplier || undefined,
        status: statusFilter,
        ledger_status: ledgerStatus,
        date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
        date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
      });
      setInvoices(Array.isArray(data) ? data : []);
    } catch {
      message.error('Failed to load purchase invoices');
    } finally {
      setLoading(false);
    }
  }, [searchInvoice, searchSupplier, statusFilter, dateRange, ledgerStatus]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshTrigger]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (searchInvoice.trim()) {
        const q = searchInvoice.trim().toLowerCase();
        if (!(inv.invoiceNumber || '').toLowerCase().includes(q)) return false;
      }
      if (searchSupplier.trim()) {
        const q = searchSupplier.trim().toLowerCase();
        if (!(inv.supplierName || '').toLowerCase().includes(q)) return false;
      }
      if (statusFilter) {
        const derived: PostingStatus = inv.accountingPosted ? 'POSTED' : 'PENDING';
        if (statusFilter === 'POSTED' || statusFilter === 'ALREADY_POSTED') {
          if (derived !== 'POSTED') return false;
        } else if (statusFilter === 'PENDING') {
          if (derived !== 'PENDING') return false;
        } else {
          return false;
        }
      }
      if (dateRange?.[0] && dateRange?.[1]) {
        const d = dayjs(inv.invoiceDate);
        if (!d.isValid()) return false;
        if (d.isBefore(dateRange[0], 'day') || d.isAfter(dateRange[1], 'day')) return false;
      }
      return true;
    });
  }, [invoices, searchInvoice, searchSupplier, statusFilter, dateRange]);

  const handlePost = async (invoiceId: number) => {
    const invoice = invoices.find((item) => item.invoiceId === invoiceId);
    if (invoice?.fxRateMissing) {
      setFxInvoice(invoice);
      return;
    }
    setPostingId(invoiceId);
    try {
      const result = await syncPurchaseInvoice(invoiceId);
      if (result.status === 'MISSING_SUPPLIER_LEDGER' && result.supplierLedgerSetup) {
        setCoaSetup({ invoiceId, ...result.supplierLedgerSetup });
        message.info('Supplier ledger is missing. Create the supplier COA to continue posting.');
        return;
      }
      const rate =
        result?.invoice_fx_rate != null
          ? ` @ FX ${Number(result.invoice_fx_rate).toLocaleString()}`
          : '';
      const local =
        result?.total_amount_local != null
          ? ` → ${fmt(result.total_amount_local, 2, result.local_currency)}`
          : '';
      message.success(`Invoice posted successfully${rate}${local}`);
      fetchData();
      onPosted?.();
    } catch (err: any) {
      const data = err?.response?.data;
      let msg: string | undefined;
      if (typeof data?.message === 'string') msg = data.message;
      else if (Array.isArray(data?.message)) msg = data.message.join('; ');
      else if (typeof data?.detail === 'string') msg = data.detail;
      else if (typeof data?.error === 'string' && data.error !== 'Internal Server Error')
        msg = data.error;
      else if (typeof err?.message === 'string' && !err.message.includes('status code'))
        msg = err.message;
      const setup = data?.supplierLedgerSetup ?? data?.response?.supplierLedgerSetup;
      const code = data?.code ?? data?.response?.code;
      if (code === 'MISSING_SUPPLIER_LEDGER' && setup) {
        setCoaSetup({ invoiceId, ...setup });
        message.info('Supplier ledger is not linked. Create the supplier COA and enter opening balances to continue posting.');
      } else {
        message.error(msg || 'Posting failed');
      }
    } finally {
      setPostingId(null);
    }
  };

  const handleFxRatesSaved = async () => {
    const invoice = fxInvoice;
    if (!invoice) return;

    setPostingId(invoice.invoiceId);
    try {
      const result = await syncPurchaseInvoice(invoice.invoiceId);
      if (result.status === 'MISSING_SUPPLIER_LEDGER' && result.supplierLedgerSetup) {
        setCoaSetup({ invoiceId: invoice.invoiceId, ...result.supplierLedgerSetup });
        message.info('Supplier ledger is missing. Create the supplier COA to continue posting.');
      } else if (result.status === 'SUCCESS' || result.status === 'ALREADY_POSTED') {
        const rate = result.invoice_fx_rate != null
          ? ` @ FX ${Number(result.invoice_fx_rate).toLocaleString()}`
          : '';
        message.success(`Purchase invoice posted successfully${rate}`);
        onPosted?.();
      } else {
        message.error(result.error ?? result.message ?? 'Rates saved, but invoice posting did not complete.');
      }
      await fetchData();
    } catch (error: any) {
      const data = error?.response?.data;
      const msg = Array.isArray(data?.message) ? data.message.join('; ') : data?.message;
      message.error(msg || error?.message || 'Rates saved, but purchase invoice posting failed.');
    } finally {
      setPostingId(null);
    }
  };

  const handleExport = () => {
    if (filteredInvoices.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('purchase-postings', filteredInvoices, [
      { header: 'Commercial Invoice No', accessor: (r) => r.invoiceNumber },
      { header: 'SPI No', accessor: (r) => r.proformaInvoiceNumber ?? '' },
      { header: 'Proforma Invoice Total', accessor: (r) => Number(r.proformaInvoiceTotalAmount ?? 0) },
      { header: 'Proforma Invoice Payable', accessor: (r) => r.proformaInvoicePayableAmount == null ? '' : Number(r.proformaInvoicePayableAmount) },
      { header: 'Invoice Date', accessor: (r) => dayjs(r.invoiceDate).format('DD/MM/YYYY') },
      { header: 'Invoice Creation Date', accessor: (r) => r.invoiceCreationDate ? dayjs(r.invoiceCreationDate).format('DD/MM/YYYY') : '' },
      { header: 'Supplier', accessor: (r) => r.supplierName },
      { header: 'Currency', accessor: (r) => r.currencyCode ?? '' },
      { header: 'Local Currency', accessor: (r) => r.localCurrency ?? '' },
      { header: 'FX Conversion Rate', accessor: (r) => r.invoiceFxRate ?? '' },
      { header: 'FX Converted Amount (Local)', accessor: (r) => { const rate = r.invoiceFxRate; const gross = Number(r.grossAmount || r.totalAmount || 0); return rate == null || r.fxRateMissing ? '' : gross * Number(rate); } },
      { header: 'Gross (Invoice)', accessor: (r) => Number(r.grossAmount || 0) },
      {
        header: 'Gross (Local)',
        accessor: (r) => {
          const g = Number(r.grossAmount || 0);
          const rate = r.invoiceFxRate;
          if (rate == null || r.fxRateMissing) return '';
          return g * Number(rate);
        },
      },
      { header: 'Status', accessor: (r) => (r.accountingPosted ? 'POSTED' : 'PENDING') },
    ]);
  };

  const columns: ColumnsType<PurchaseInvoice> = useMemo(
    () => [
      // {
      //   title: 'Invoice No',
      //   dataIndex: 'invoiceNumber',
      //   key: 'invoiceNumber',
      //   width: 140,
      //   render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
      // },
      {
        title: 'SPI No',
        dataIndex: 'proformaInvoiceNumber',
        key: 'proformaInvoiceNumber',
        width: 150,
        render: (v: string | null | undefined, row: PurchaseInvoice) =>
          v ? <Text code>{v}</Text> : <Tooltip title={row.proformaInvoiceId ? `PFI ID: ${row.proformaInvoiceId}` : 'No proforma invoice reference'}><Text type="secondary">—</Text></Tooltip>,
      },
      {
        title: 'Proforma Invoice Total',
        dataIndex: 'proformaInvoiceTotalAmount',
        key: 'proformaInvoiceTotalAmount',
        align: 'right',
        width: 150,
        render: (v: number | string | null | undefined, row: PurchaseInvoice) =>
          v == null ? <Text type="secondary">—</Text> : (
            <Tooltip title={`Full proforma invoice amount${row.proformaInvoicePayableAmount != null ? `; payable: ${fmt(Number(row.proformaInvoicePayableAmount), 2, row.currencyCode)}` : ''}`}>
              <Text strong style={{ fontFamily: 'monospace', color: '#722ed1' }}>
                {fmt(Number(v), 2, row.currencyCode)}
              </Text>
            </Tooltip>
          ),
      },
      // {
      //   title: 'Invoice Date',
      //   dataIndex: 'invoiceDate',
      //   key: 'invoiceDate',
      //   width: 115,
      //   render: (v: string) => dayjs(v).format('DD/MM/YYYY'),
      // },
      {
        title: 'Invoice Creation Date',
        dataIndex: 'invoiceCreationDate',
        key: 'invoiceCreationDate',
        width: 165,
        render: (v: string | null | undefined) => v ? dayjs(v).format('DD/MM/YYYY') : <Text type="secondary">—</Text>,
      },
      {
        title: 'Supplier',
        dataIndex: 'supplierName',
        key: 'supplierName',
        ellipsis: true,
      },
      {
        title: 'Currency',
        dataIndex: 'currencyCode',
        key: 'currencyCode',
        width: 80,
        render: (v: string | null | undefined) =>
          v ? <Text code>{v}</Text> : <Text type="secondary">—</Text>,
      },
      {
        title: 'FX Conversion Rate',
        dataIndex: 'invoiceFxRate',
        key: 'invoiceFxRate',
        align: 'right',
        width: 140,
        render: (v: number | null | undefined, row: PurchaseInvoice) => {
          if (row.fxRateMissing) {
            return (
              <Tooltip title="Add daily FX rate for this invoice date before posting">
                <Tag color="error">Missing</Tag>
              </Tooltip>
            );
          }
          if (v == null) return <Text type="secondary">—</Text>;
          return (
            <Tooltip
              title={
                row.currencyCode && row.localCurrency
                  ? `1 ${row.currencyCode} = ${Number(v).toLocaleString()} ${row.localCurrency}`
                  : undefined
              }
            >
              <span style={{ fontFamily: 'monospace' }}>
                {Number(v).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 6,
                })}
              </span>
            </Tooltip>
          );
        },
      },
      {
        title: 'Total (Invoice)',
        dataIndex: 'grossAmount',
        key: 'grossAmount',
        align: 'right',
        width: 130,
        render: (v: any, row: PurchaseInvoice) => (
          <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
            {fmt(Number(v || 0), 2, row.currencyCode)}
          </span>
        ),
      },
      {
        title: 'FX Converted Amount (Local)',
        key: 'fxConvertedAmount',
        align: 'right',
        width: 150,
        render: (_: unknown, row: PurchaseInvoice) => {
          const gross = Number(row.grossAmount ?? row.totalAmount ?? 0);
          const rate = row.invoiceFxRate;
          if (rate == null || row.fxRateMissing) {
            return <Text type="secondary">—</Text>;
          }
          const local = gross * Number(rate);
          return (
            <Tooltip title={`${fmt(gross, 2, row.currencyCode)} × ${Number(rate).toLocaleString()}`}>
              <Text strong style={{ fontFamily: 'monospace', color: '#1677ff' }}>
                {fmt(local, 2, row.localCurrency)}
              </Text>
            </Tooltip>
          );
        },
      },
      {
        title: 'Tax',
        dataIndex: 'taxAmount',
        key: 'taxAmount',
        align: 'right',
        width: 100,
        render: (v: number | null) => (
          <span style={{ fontFamily: 'monospace', color: '#fa8c16' }}>
            {fmt(Number(v || 0))}
          </span>
        ),
      },
      {
        title: 'Status',
        dataIndex: 'accountingPosted',
        key: 'status',
        width: 110,
        render: (posted: number | null) =>
          postingStatusTag(posted ? 'POSTED' : ('PENDING' as PostingStatus)),
      },
      {
        title: 'Action',
        key: 'action',
        fixed: 'right',
        width: 140,
        render: (_: unknown, row: PurchaseInvoice) => (
          <Space size={4}>
            <Tooltip title="View Details">
              <Button
                size="small"
                icon={<EyeOutlined />}
                onClick={() => onViewDetails(row.invoiceId, 'PURCHASE')}
              />
            </Tooltip>
            <Button
              size="small"
              type="primary"
              icon={<SyncOutlined />}
              loading={postingId === row.invoiceId}
              disabled={!!row.accountingPosted}
              onClick={() => handlePost(row.invoiceId)}
            >
              Post
            </Button>
          </Space>
        ),
      },
    ],
    [onViewDetails, postingId],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Space wrap align="center">
        <Text strong>Supplier Ledger:</Text>
        <Select
          value={ledgerStatus}
          style={{ minWidth: 210 }}
          onChange={(value: 'ALL' | 'MISSING' | 'CREATED') => setLedgerStatus(value)}
          options={[
            { label: 'All Suppliers', value: 'ALL' },
            { label: 'New Suppliers – Ledger Not Created', value: 'MISSING' },
            { label: 'Ledger Created', value: 'CREATED' },
          ]}
        />
      </Space>
      <PostingToolbar
        searchInvoicePlaceholder="Search Invoice No"
        searchPartyPlaceholder="Search Supplier"
        searchInvoice={searchInvoice}
        onSearchInvoiceChange={setSearchInvoice}
        searchParty={searchSupplier}
        onSearchPartyChange={setSearchSupplier}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        onRefresh={fetchData}
        onExport={handleExport}
      />

      <Card size="small" styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={filteredInvoices}
          rowKey="invoiceId"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={false}
        />
      </Card>

      <DailyRatesBulkModal
        open={!!fxInvoice}
        companyKey={fxInvoice?.companyKey ?? 0}
        initialRateDate={
          fxInvoice?.invoiceCreationDate
            ? dayjs(fxInvoice.invoiceCreationDate).format('YYYY-MM-DD')
            : undefined
        }
        requiredCurrency={fxInvoice?.currencyCode ?? undefined}
        onClose={() => setFxInvoice(null)}
        onSuccess={handleFxRatesSaved}
      />

      <CreateCoaAccountModal
        open={!!coaSetup}
        title="Create Supplier COA Ledger"
        defaultParentId={coaSetup?.parentId ?? null}
        defaultAccountType="LIABILITY"
        forceLedger
        initialValues={coaSetup ? {
          code: coaSetup.coaCode,
          name: coaSetup.supplierName,
          parent_id: coaSetup.parentId,
          account_type: 'LIABILITY',
          party_type: 'SUPPLIER',
          party_id: coaSetup.supplierKey,
          opening_balance_enabled: true,
          opening_debit: 0,
          opening_credit: 0,
        } : undefined}
        onClose={() => setCoaSetup(null)}
        onSuccess={async () => {
          const invoiceId = coaSetup?.invoiceId;
          setCoaSetup(null);
          if (!invoiceId) return;
          setPostingId(invoiceId);
          try {
            const result = await syncPurchaseInvoice(invoiceId);
            if (result.status === 'SUCCESS' || result.status === 'ALREADY_POSTED') {
              const rate = result.invoice_fx_rate != null ? ` @ FX ${Number(result.invoice_fx_rate).toLocaleString()}` : '';
              message.success(`Purchase invoice posted successfully${rate}`);
              onPosted?.();
            } else {
              message.error(result.error ?? result.message ?? 'Supplier COA created, but invoice posting did not complete. Please retry.');
            }
            await fetchData();
          } catch (error: any) {
            message.error(error?.response?.data?.message ?? error?.message ?? 'Supplier COA created, but invoice posting failed. Please retry.');
          } finally {
            setPostingId(null);
          }
        }}
      />
    </div>
  );
};

export default PurchasePostingTable;