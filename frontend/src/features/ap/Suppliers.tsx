// src/features/ap/Suppliers.tsx
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import { Link, useNavigate } from 'react-router-dom';
import {
  Download,
  RefreshCw,
  Search,
  Settings2,
} from 'lucide-react';
import {
  Button,
  Select,
  Table,
  Tag,
  Typography,
  Skeleton,
  Empty,
  message,
} from 'antd';
import type { TablePaginationConfig, ColumnsType } from 'antd/es/table';
import { Resizable } from 'react-resizable';
import 'react-resizable/css/styles.css';
import { InboxOutlined } from '@ant-design/icons';
import api from '@/lib/api';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

// ─── Types ─────────────────────────────────────────────────────────────────────
interface Supplier {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string | null;
  supplier_category: string;
}

// ─── Resizable Header Cell ─────────────────────────────────────────────────────
interface ResizableHeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  width?: number;
  onResize?: (e: React.SyntheticEvent, data: { size: { width: number; height: number } }) => void;
  minWidth?: number;
}

const ResizableHeaderCell: React.FC<ResizableHeaderCellProps> = ({
  width,
  onResize,
  minWidth = 60,
  children,
  ...restProps
}) => {
  if (!width || !onResize) {
    return <th {...restProps}>{children}</th>;
  }

  return (
    <Resizable
      width={width}
      height={0}
      handle={
        <span
          className="react-resizable-handle"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: '6px',
            cursor: 'col-resize',
            zIndex: 10,
            background: 'transparent',
            borderRight: '2px solid transparent',
            transition: 'border-color 0.15s',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.borderRightColor = '#3b82f6';
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.borderRightColor = 'transparent';
          }}
        />
      }
      onResize={onResize}
      draggableOpts={{ enableUserSelectHack: false }}
      minConstraints={[minWidth, 0]}
      maxConstraints={[800, 0]}
    >
      <th
        {...restProps}
        style={{
          ...restProps.style,
          position: 'relative',
          userSelect: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {children}
      </th>
    </Resizable>
  );
};

// ─── Helpers ───────────────────────────────────────────────────────────────────
const formatDate = (iso: string): string => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return '—';
  }
};

const numericValue = (value?: number | null): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const normalizeSuppliers = (data: unknown): Supplier[] => {
  if (!Array.isArray(data)) {
    throw new Error('Supplier API returned an invalid response');
  }

  return data.map((item: unknown, index: number) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`Supplier API returned an invalid record at index ${index}`);
    }

    const record = item as Record<string, unknown>;
    const getValue = (...keys: string[]) =>
      keys.map((key) => record[key]).find((value) => value !== undefined && value !== null);
    const getText = (fallback: string, ...keys: string[]) => {
      const value = getValue(...keys);
      return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
    };
    const getNumber = (...keys: string[]) => {
      const value = getValue(...keys);
      const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const id = getText('', 'id', 'supplier_id', 'supplier_key', 'supplierId', 'supplierKey');
    if (!id) {
      throw new Error(`Supplier API record at index ${index} is missing its identifier`);
    }
    const lastActivity = getValue('last_activity', 'updated_dt', 'updated_at');

    return {
      id,
      name: getText('—', 'name', 'supplier_name', 'supplierName'),
      contact: getText('', 'contact', 'supplier_address', 'supplierAddress'),
      currency: getText('N/A', 'currency', 'currency_code', 'supplier_currency'),
      outstanding: getNumber(
        'outstanding',
        'outstanding_amount',
        'outstanding_balance',
        'total_outstanding',
        'totalOutstanding'
      ),
      open_bills: getNumber('open_bills', 'openBills', 'open_bill_count', 'bill_count'),
      last_activity: typeof lastActivity === 'string' ? lastActivity : null,
      supplier_category: getText('—', 'supplier_category', 'category', 'supplierCategory'),
    };
  });
};

const formatAmount = (
  amount: number | null | undefined,
  decimals: number,
  showSeparator: boolean,
  currencyCode?: string,
): string => {
  return formatCurrencyFromMaster(numericValue(amount), {
    currencyCode,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: showSeparator,
  });
};

// ─── Default Column Widths ─────────────────────────────────────────────────────
const DEFAULT_COL_WIDTHS: Record<string, number> = {
  name: 220,
  contact: 180,
  supplier_category: 130,
  outstanding: 150,
  currency: 90,
  open_bills: 90,
  last_activity: 140,
};

// Shared class so all toolbar action buttons render at the same font size
const TOOLBAR_BUTTON_CLASS = 'text-xs';

// ─── Component ─────────────────────────────────────────────────────────────────
export const Suppliers: React.FC = () => {
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();

  // ── Data state ──
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Display settings ──
  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);

  // ── Column widths (resizable) ──
  const [colWidths, setColWidths] = useState<Record<string, number>>(DEFAULT_COL_WIDTHS);

  // ── Filters ──
  const [searchQuery, setSearchQuery] = useState('');
  const [outstandingFilter, setOutstandingFilter] = useState<'all' | 'positive' | 'zero' | 'high'>('all');
  const [openBillsFilter, setOpenBillsFilter] = useState<'all' | 'none' | 'any' | 'multiple'>('all');
  const [sortOrder, setSortOrder] = useState<'latest' | 'oldest' | 'outstanding_desc' | 'outstanding_asc' | 'bills_desc' | 'name_asc'>('latest');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'domestic' | 'international'>('all');


  // ── Invoice popup state ──
  const [showInvoicePopup, setShowInvoicePopup] = useState(false);
  const [invoicePopupLoading, setInvoicePopupLoading] = useState(false);
  const [invoicePopupError, setInvoicePopupError] = useState<string | null>(null);
  const [invoicePopupData, setInvoicePopupData] = useState<any>(null);
  const [tableKey, setTableKey] = useState(0);

  // ── Pagination ──
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const searchRef = useRef<HTMLInputElement | null>(null);

  // ── Resize handler factory ──
  const handleResize = useCallback(
    (key: string) =>
      (_: React.SyntheticEvent, { size }: { size: { width: number; height: number } }) => {
        setColWidths((prev) => ({ ...prev, [key]: Math.max(60, size.width) }));
      },
    []
  );

  // ── Fetch suppliers ──
  // `notify` is only true when the user explicitly clicked Refresh — initial
  // mount and fiscal-period changes should load data silently, not pop a toast.
  const fetchSuppliers = async (notify = false) => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<unknown>('/ap/suppliers');
      setSuppliers(normalizeSuppliers(response.data));
      if (notify) {
        message.success('Suppliers refreshed');
      }
    } catch (err) {
      console.error('Failed to fetch suppliers:', err);
      setError('Failed to load suppliers. Please try again.');
      setSuppliers([]);
      if (notify) {
        message.error('Failed to refresh suppliers');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSuppliers(false);
  }, [currentFiscalPeriod]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, outstandingFilter, openBillsFilter, sortOrder, categoryFilter]);

  // ── Filtered + sorted suppliers ──
  const processedSuppliers = useMemo(() => {
    let list = [...suppliers];

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          (s.name ?? '').toLowerCase().includes(q) || (s.contact ?? '').toLowerCase().includes(q)
      );
    }

    if (categoryFilter === 'domestic') {
      list = list.filter((s) => (s.supplier_category ?? '').toLowerCase() === 'domestic');
    } else if (categoryFilter === 'international') {
      list = list.filter((s) => (s.supplier_category ?? '').toLowerCase() === 'international');
    }

    if (outstandingFilter === 'positive') list = list.filter((s) => numericValue(s.outstanding) > 0);
    else if (outstandingFilter === 'zero') list = list.filter((s) => numericValue(s.outstanding) === 0);
    else if (outstandingFilter === 'high') list = list.filter((s) => numericValue(s.outstanding) > 10000);

    if (openBillsFilter === 'none') list = list.filter((s) => numericValue(s.open_bills) === 0);
    else if (openBillsFilter === 'any') list = list.filter((s) => numericValue(s.open_bills) > 0);
    else if (openBillsFilter === 'multiple') list = list.filter((s) => numericValue(s.open_bills) > 1);

    list.sort((a, b) => {
      if (sortOrder === 'latest') return new Date(b.last_activity).getTime() - new Date(a.last_activity).getTime();
      if (sortOrder === 'oldest') return new Date(a.last_activity).getTime() - new Date(b.last_activity).getTime();
      if (sortOrder === 'outstanding_desc') return numericValue(b.outstanding) - numericValue(a.outstanding);
      if (sortOrder === 'outstanding_asc') return numericValue(a.outstanding) - numericValue(b.outstanding);
      if (sortOrder === 'bills_desc') return numericValue(b.open_bills) - numericValue(a.open_bills);
      if (sortOrder === 'name_asc') return (a.name ?? '').localeCompare(b.name ?? '');
      return 0;
    });

    return list;
  }, [suppliers, searchQuery, outstandingFilter, openBillsFilter, sortOrder, categoryFilter]);

  const pagedSuppliers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return processedSuppliers.slice(start, start + pageSize);
  }, [processedSuppliers, page, pageSize]);

  // ── Pagination config ──
  const pagination: TablePaginationConfig = {
    current: page,
    pageSize,
    total: processedSuppliers.length,
    showSizeChanger: true,
    pageSizeOptions: ['10', '20', '50', '100'],
    showTotal: (t, range) => `${range[0]}–${range[1]} of ${t} suppliers`,
    onChange: (newPage, newSize) => {
      setPage(newPage);
      if (newSize !== pageSize) {
        setPageSize(newSize);
        setPage(1);
      }
    },
  };

  // ── CSV Export ──
  const handleExportCSV = () => {
    const headers = ['Supplier', 'Contact', 'Category', 'Outstanding', 'Currency', 'Open Bills', 'Last Activity'];
    const rows = pagedSuppliers.map((s) => [
      s.name,
      s.contact,
      s.supplier_category,
      s.outstanding,
      s.currency,
      s.open_bills,
      formatDate(s.last_activity),
    ]);

    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `suppliers-ap.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // ── Reset only the column widths back to defaults. This intentionally does
  // NOT touch search/filter/sort state — those have their own controls.
  const handleResetColumnWidths = () => {
    setColWidths({ ...DEFAULT_COL_WIDTHS }); // new object
    setTableKey((k) => k + 1);               // force Table remount
  };

  // ─── Table Columns ─────────────────────────────────────────────────────────
  const columns: ColumnsType<Supplier> = [
    {
      title: 'SUPPLIER',
      dataIndex: 'name',
      key: 'name',
      width: colWidths.name,
      onHeaderCell: () => ({
        width: colWidths.name,
        onResize: handleResize('name'),
      }),
      render: (name: string, record: Supplier) => (
        <Link
          to={`/payables/suppliers/${record.id}`}
          className="font-semibold text-blue-700 dark:text-blue-400 hover:underline text-xs"
        >
          {name}
        </Link>
      ),
    },
    {
      title: 'CONTACT',
      dataIndex: 'contact',
      key: 'contact',
      width: colWidths.contact,
      onHeaderCell: () => ({
        width: colWidths.contact,
        onResize: handleResize('contact'),
      }),
      render: (v: string) => <span className="text-slate-600 dark:text-slate-400 text-xs">{v || '—'}</span>,
    },
    {
      title: 'CATEGORY',
      dataIndex: 'supplier_category',
      key: 'supplier_category',
      align: 'center' as const,
      width: colWidths.supplier_category,
      onHeaderCell: () => ({
        width: colWidths.supplier_category,
        onResize: handleResize('supplier_category'),
      }),
      render: (category: string) => {
        const isInternational = (category ?? '').toLowerCase() === 'international';
        return (
          <Tag color={isInternational ? 'orange' : 'blue'} className="text-xs font-bold">
            {category}
          </Tag>
        );
      },
    },
    {
      title: 'OUTSTANDING',
      dataIndex: 'outstanding',
      key: 'outstanding',
      align: 'right' as const,
      width: colWidths.outstanding,
      onHeaderCell: () => ({
        width: colWidths.outstanding,
        onResize: handleResize('outstanding'),
      }),
      render: (amt: number, record: Supplier) => (
        <span
          className={`font-mono font-semibold text-xs ${
            numericValue(amt) > 0 ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400'
          }`}
        >
          {formatAmount(amt, decimals, showSeparator, record.currency)}
        </span>
      ),
    },
    {
      title: 'CCY',
      dataIndex: 'currency',
      key: 'currency',
      align: 'center' as const,
      width: colWidths.currency,
      onHeaderCell: () => ({
        width: colWidths.currency,
        onResize: handleResize('currency'),
      }),
      render: (c: string) => <Tag color="default" className="text-xs font-bold">{c}</Tag>,
    },
    {
      title: 'BILLS',
      dataIndex: 'open_bills',
      key: 'open_bills',
      align: 'center' as const,
      width: colWidths.open_bills,
      onHeaderCell: () => ({
        width: colWidths.open_bills,
        onResize: handleResize('open_bills'),
      }),
      render: (n: number) =>
        numericValue(n) > 0 ? (
          <Tag color={numericValue(n) > 3 ? 'orange' : 'blue'} className="text-xs font-bold">
            {numericValue(n)}
          </Tag>
        ) : (
          <span className="text-slate-400 text-xs">—</span>
        ),
    },
    {
      title: 'LAST ACTIVITY',
      dataIndex: 'last_activity',
      key: 'last_activity',
      width: colWidths.last_activity,
      onHeaderCell: () => ({
        width: colWidths.last_activity,
        onResize: handleResize('last_activity'),
      }),
      render: (v: string) => (
        <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          {formatDate(v)}
        </span>
      ),
    },
  ];

  if (loading) {
    return (
      <div className="flex flex-col h-full bg-white dark:bg-slate-900">
        <div className="border-b bg-slate-50 dark:bg-slate-800 px-6 py-4">
          <Skeleton.Input active style={{ width: 520 }} />
        </div>
        <div className="px-6 py-3 border-b">
          <Skeleton.Input active style={{ width: 320 }} />
        </div>
        <div className="px-6 pt-4">
          <Skeleton active paragraph={{ rows: 10 }} />
        </div>
      </div>
    );
  }

  // ─── Main Render ──────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      {/* Error banner */}
      {error && (
        <div className="shrink-0 mx-6 mt-3 px-4 py-2.5 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 text-red-700 dark:text-red-400 rounded-md text-sm">
          {error}
        </div>
      )}

      {/* Filters / Toolbar */}
      <div className="shrink-0 border-b bg-slate-50 dark:bg-slate-800/50 px-4 py-3 flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative w-56">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search supplier…"
            title="Search by supplier name or contact"
            className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-md text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition-all"
          />
        </div>

        {/* Outstanding Filter */}
        <Select
          value={outstandingFilter}
          onChange={(v) => setOutstandingFilter(v as any)}
          style={{ width: 160 }}
          size="small"
          title="Filter suppliers by outstanding balance"
          options={[
            { value: 'all', label: 'All Outstanding' },
            { value: 'positive', label: 'Has Balance' },
            { value: 'zero', label: 'Zero Balance' },
            { value: 'high', label: 'High Balance (>10K)' },
          ]}
        />

        {/* Category Filter */}
        <Select
          value={categoryFilter}
          onChange={(v) => setCategoryFilter(v as any)}
          style={{ width: 160 }}
          size="small"
          title="Filter suppliers by category"
          options={[
            { value: 'all', label: 'All Categories' },
            { value: 'domestic', label: 'Domestic' },
            { value: 'international', label: 'International' },
          ]}
        />

        {/* Open Bills Filter */}
        <Select
          value={openBillsFilter}
          onChange={(v) => setOpenBillsFilter(v as any)}
          style={{ width: 150 }}
          size="small"
          title="Filter suppliers by number of open bills"
          options={[
            { value: 'all', label: 'All Bills' },
            { value: 'any', label: 'Has Open Bills' },
            { value: 'none', label: 'No Open Bills' },
            { value: 'multiple', label: 'Multiple Bills (>1)' },
          ]}
        />

        {/* Sort Order */}
        <Select
          value={sortOrder}
          onChange={(v) => setSortOrder(v as any)}
          style={{ width: 190 }}
          size="small"
          title="Sort suppliers"
          options={[
            { value: 'latest', label: '↓ Latest Activity First' },
            { value: 'oldest', label: '↑ Oldest Activity First' },
            { value: 'outstanding_desc', label: '↓ Highest Outstanding' },
            { value: 'outstanding_asc', label: '↑ Lowest Outstanding' },
            { value: 'bills_desc', label: '↓ Most Open Bills' },
            { value: 'name_asc', label: 'A–Z Supplier Name' },
          ]}
        />

        {/* Right side actions */}
        <div className="ml-auto flex items-center gap-2 border-l border-slate-200 dark:border-slate-700 pl-3">
          <div
            className="flex items-center gap-1.5"
            title="Number of decimal places shown for amount columns"
          >
            <Settings2 className="w-3 h-3 text-slate-400" />
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
              Decimals
            </span>
            <select
              value={decimals}
              onChange={(e) => setDecimals(Number(e.target.value))}
              title="Number of decimal places shown for amount columns"
              className="px-1.5 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              {[0, 2, 3, 4].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 border-l border-slate-200 dark:border-slate-700 pl-2"
            title="Toggle thousands separators in amount columns"
          >
            <span className="text-[9px] font-bold text-slate-400 uppercase">Separator</span>
            <button
              onClick={() => setShowSeparator(!showSeparator)}
              title={showSeparator ? 'Thousands separators are on — click to turn off' : 'Thousands separators are off — click to turn on'}
              className={`px-1.5 py-0.5 border rounded text-[9px] font-bold uppercase transition-colors ${
                showSeparator
                  ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 text-blue-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 text-slate-400'
              }`}
            >
              {showSeparator ? 'On' : 'Off'}
            </button>
          </div>

          {/* Reset column widths (does not affect search/filters/sort) */}
          <Button
            size="small"
            onClick={handleResetColumnWidths}
            title="Reset column widths to default. This does not clear search, filters, or sort order."
            className={TOOLBAR_BUTTON_CLASS}
          >
            Reset Column Widths
          </Button>

          <Button
            size="small"
            icon={<RefreshCw className="w-3 h-3" />}
            onClick={() => fetchSuppliers(true)}
            loading={loading}
            title="Reload suppliers from the server"
            className={TOOLBAR_BUTTON_CLASS}
          >
            Refresh
          </Button>

          <Button
            size="small"
            icon={<Download className="w-3 h-3" />}
            onClick={handleExportCSV}
            title="Download the currently visible page of suppliers as a CSV file"
            className={TOOLBAR_BUTTON_CLASS}
          >
            Export CSV
          </Button>
        </div>
      </div>

      {/* Summary Bar */}
      <div className="shrink-0 px-6 py-2 border-b bg-white dark:bg-slate-900 text-sm flex flex-wrap items-center gap-x-6 gap-y-1">
        <Text>
          Suppliers: <Text strong>{processedSuppliers.length}</Text>
        </Text>
        <Text>
          International:{' '}
          <Text strong>
            {processedSuppliers.filter((s) => (s.supplier_category ?? '').toLowerCase() === 'international').length}
          </Text>
        </Text>
        <Text>
          Total Outstanding:{' '}
          <Text strong>
            {formatAmount(
              processedSuppliers.reduce((sum, supplier) => sum + numericValue(supplier.outstanding), 0),
              decimals,
              showSeparator
            )}
          </Text>
        </Text>
        <Text>
          Open Bills:{' '}
          <Text strong type="warning">
            {processedSuppliers.reduce((sum, supplier) => sum + numericValue(supplier.open_bills), 0)}
          </Text>
        </Text>
        <Text type="secondary" className="ml-auto text-xs">
          {searchQuery && processedSuppliers.length === 0
            ? 'No results found'
            : `Showing ${Math.min((page - 1) * pageSize + 1, processedSuppliers.length)}–${Math.min(
                page * pageSize,
                processedSuppliers.length
              )} of ${processedSuppliers.length}`}
        </Text>
      </div>

      {/* Table - Flex container for proper scrolling */}
      <div className="flex-1 overflow-hidden flex flex-col min-w-0">
        <div className="flex-1 overflow-auto w-full">
          <Table
            key={tableKey}   // ← add this
            components={{
              header: {
                cell: ResizableHeaderCell,
              },
            }}
            columns={columns}
            dataSource={pagedSuppliers}
            rowKey="id"
            size="small"
            pagination={false}
            scroll={{ x: 'max-content' }}
            sticky
            rowClassName="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
            locale={{
              emptyText: (
                <Empty
                  image={<InboxOutlined style={{ fontSize: 40, color: '#cbd5e1' }} />}
                  description={
                    <Text type="secondary">
                      {searchQuery ? `No suppliers found for "${searchQuery}"` : 'No suppliers found'}
                    </Text>
                  }
                />
              ),
            }}
          />
        </div>

        {/* Sticky Pagination at bottom */}
        <div className="shrink-0 border-t bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-between">
          <div className="text-sm text-slate-600 dark:text-slate-400">
            <span>
              {processedSuppliers.length === 0
                ? 'No suppliers'
                : `${Math.min((page - 1) * pageSize + 1, processedSuppliers.length)}–${Math.min(
                    page * pageSize,
                    processedSuppliers.length
                  )} of ${processedSuppliers.length}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              title="Rows per page"
              className="px-2 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-sm"
            >
              {['10', '20', '50', '100'].map((size) => (
                <option key={size} value={size}>
                  {size} per page
                </option>
              ))}
            </select>
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              title="Previous page"
              className="px-3 py-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              ← Prev
            </button>
            <span className="text-sm text-slate-600 dark:text-slate-400 min-w-[80px] text-center">
              Page {page} / {Math.ceil(processedSuppliers.length / pageSize) || 1}
            </span>
            <button
              onClick={() => setPage(Math.min(Math.ceil(processedSuppliers.length / pageSize), page + 1))}
              disabled={page >= Math.ceil(processedSuppliers.length / pageSize)}
              title="Next page"
              className="px-3 py-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {/* Invoice Popup */}
      <InvoiceDetailsPopup
        showPopup={showInvoicePopup}
        setShowPopup={setShowInvoicePopup}
        popupLoading={invoicePopupLoading}
        popupError={invoicePopupError}
        popupData={invoicePopupData}
      />
    </div>
  );
};

export default Suppliers;