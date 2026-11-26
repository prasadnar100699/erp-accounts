// frontend/src/features/ap/SupplierDetail.tsx
import { useEffect, useState, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../lib/api";
import { Download, Search, Settings2, Eye, PlusCircle } from "lucide-react";
import InvoiceDetailsPopup from "./InvoiceDetailsPopup";
import AddPaymentModal from "./AddPaymentModal";
import { PaymentProgressBadge } from "../../components/ap/PaymentStatusBadges";
import { useFiscalPeriod } from "../../context/FiscalPeriodContext";
import {
  Button,
  Select,
  Table,
  Tag,
  Typography,
  Skeleton,
  Empty,
  Breadcrumb,
} from "antd";
import { InboxOutlined, HomeOutlined } from "@ant-design/icons";
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

// ─── Types ──────────────────────────────────────────────────────────────────────

interface CommercialInvoice {
  id: string;
  // Ids read by AddPaymentModal (backend returns `id` = payment_waiting_id)
  waiting_id?: string | number;
  payment_waiting_id?: string | number;
  invoice_number: string;
  invoice_date: string;
  supplier_key: string;
  status: string;
  total_amount: number;
  bank_name?: string;
  bank_key?: string;
  other_charges?: number;
  round_off?: number;
  pending_by: string;
  linked_document: boolean;
  shipment_status: string;
  outstanding_amount?: number;
  approval_status?: string;
  payment_approval_status?: string;
  rejection_timestamp?: string;
  rejection_reason?: string;
  payment_status?: string;
  amount_need_to_pay?: number;
  ledger_account_id?: number;
  ledger_name?: string;
  ledger_code?: string;

  bank_mapping_exists?: boolean;
  slip_template_exists?: boolean;
}

interface SupplierDetail {
  id: string;
  name: string;
  contact: string;
  currency: string;
  supplier_code: string;
  supplier_category: "INTERNATIONAL" | "DOMESTIC";
  address: string;
  tax_number: string;
  credit_days: number;
  credit_limit: number;
}

interface SupplierWithInvoices {
  supplier: SupplierDetail;
  invoices: CommercialInvoice[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────────
const formatDate = (iso: string): string => {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  } catch {
    return "—";
  }
};

const formatAmount = (
  amount: number,
  decimals: number,
  showSeparator: boolean,
  currencyCode?: string,
): string =>
  formatCurrencyFromMaster(amount, {
    currencyCode,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: showSeparator,
  });

const formatRate = (rate: number): string =>
  rate.toLocaleString(undefined, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 6,
  });

/** Display the approval `status` column (APPROVED / PENDING / REJECTED). */
const getStatusTag = (status: string | undefined) => {
  const s = (status || "").toUpperCase();
  if (s === "APPROVED") return <Tag color="success">APPROVED</Tag>;
  if (s === "PENDING" || s === "APPROVAL PENDING")
    return <Tag color="warning">{s || "PENDING"}</Tag>;
  if (s === "REJECTED") return <Tag color="error">REJECTED</Tag>;
  return <Tag color="default">{s || "—"}</Tag>;
};

/** payment_status values that accounts itself writes once a voucher exists. */
const NON_PAYABLE_STATUSES = [
  "PAYMENT_CREATED",
  "BANK_SLIP_CREATED",
  "BANK_SLIP_GENERATED",
  "IN_PROCESS",
  "PAID",
];

/** A voucher can be created only for approved invoices with no voucher yet. */
const canCreateVoucher = (inv: { status?: string; payment_status?: string }) =>
  (inv.status || "").toUpperCase() === "APPROVED" &&
  !NON_PAYABLE_STATUSES.includes((inv.payment_status || "").toUpperCase());

// ─── Component ──────────────────────────────────────────────────────────────────

export default function SupplierDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { currentFiscalPeriod } = useFiscalPeriod();

  const [data, setData] = useState<SupplierWithInvoices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"latest" | "oldest" | "amount_desc" | "amount_asc">("latest");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [showPopup, setShowPopup] = useState(false);
  const [popupLoading, setPopupLoading] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);
  const [popupData, setPopupData] = useState<any>(null);

  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [addPaymentInvoice, setAddPaymentInvoice] = useState<CommercialInvoice | null>(null);

  // ── Latest saved FX rate (for the supplier's invoice currency) ──
  const [todayFxRate, setTodayFxRate] = useState<number | null>(null);
  const [fxRateLoading, setFxRateLoading] = useState(false);
  const [fxRateSource, setFxRateSource] = useState<string | null>(null);
  const [fxRateDate, setFxRateDate] = useState<string | null>(null);

  const todayStr = useMemo(() => {
    const today = new Date();
    return [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
  }, []);

  const fetchTodayFxRate = async (currency: string) => {
    if (!currency || currency === "N/A") {
      setTodayFxRate(null);
      setFxRateSource(null);
      setFxRateDate(null);
      return;
    }

    setFxRateLoading(true);
    try {
      const res = await api.get("/fx/suggested-rate", {
        params: { currency, rate_date: todayStr },
      });
      // AP uses the BYR (supplier) rate first — same rule as the backend
      // ApFxRateService used by the invoice popup and voucher creation.
      const rate = Number(
        res.data?.suggested_rate_byr ??
          res.data?.suggested_rate ??
          res.data?.rate,
      );
      setTodayFxRate(rate > 0 ? rate : null);
      setFxRateSource(res.data?.source ?? null);
      setFxRateDate(res.data?.rate_date ?? null);
    } catch {
      setTodayFxRate(null);
      setFxRateSource(null);
      setFxRateDate(null);
    } finally {
      setFxRateLoading(false);
    }
  };

  const fetchData = async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await api.get(`/ap/suppliers/${id}`);
      setData(res.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Failed to load supplier details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [id, currentFiscalPeriod]);
  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, sortOrder]);

  // Fetch today's FX rate whenever the supplier's currency becomes known/changes
  useEffect(() => {
    if (data?.supplier?.currency) {
      const currency = data.supplier.currency.split(",")[0].trim();
      fetchTodayFxRate(currency);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.supplier?.currency]);

  const processedInvoices = useMemo(() => {
    if (!data) return [];
    // Copy before filtering/sorting so we never mutate `data.invoices`
    let list = [...data.invoices];

    const q = searchQuery.trim().toLowerCase();
    if (q) list = list.filter((inv) => inv.invoice_number.toLowerCase().includes(q));

    // Filter by approval `status` (not payment_status)
    if (statusFilter !== "all")
      list = list.filter(
        (inv) => (inv.status || "").toUpperCase() === statusFilter.toUpperCase(),
      );

    list.sort((a, b) => {
      if (sortOrder === "latest")
        return new Date(b.invoice_date).getTime() - new Date(a.invoice_date).getTime();
      if (sortOrder === "oldest")
        return new Date(a.invoice_date).getTime() - new Date(b.invoice_date).getTime();
      if (sortOrder === "amount_desc") return b.total_amount - a.total_amount;
      if (sortOrder === "amount_asc") return a.total_amount - b.total_amount;
      return 0;
    });
    return list;
  }, [data, searchQuery, statusFilter, sortOrder]);

  const handleViewInvoice = async (invoiceId: string) => {
    setShowPopup(true);
    setPopupLoading(true);
    setPopupError(null);
    try {
      const res = await api.get(`/invoice/${invoiceId}/details`);
      const d = res.data;
      const amounts = d.amounts || {};
      setPopupData({
        ...d,
        invoice: {
          ...d.invoice,
          invoice_number: d.invoice.invoice_number || invoiceId,
          bank_key: d.invoice.bank_key || d.bank_key || "",
          shipment_status: d.invoice.shipment_status || "",
          linked_document: d.invoice.linked_document ?? false,
          payment_type: d.invoice.payment_type,
          against_type: d.invoice.against_type,
          license_number: d.invoice.license_number,
          order_for: d.invoice.order_for,
          payment_terms: d.invoice.payment_terms,
          remark: d.invoice.remark,
        },
        supplier: d.supplier || null,
        amounts: {
          // Keep every field the API returns (currency, foreign_amount,
          // local_currency, exchange_rate, local_amount, invoice_fx_rate,
          // fx_rate_date, fx_rate_source, ...). Previously only 4 fields were
          // copied, which wiped the FX data and left the popup blank.
          ...amounts,
          gross_amount: amounts.gross_amount ?? 0,
          tax_amount: amounts.credit_amount ?? 0,
          other_charges: amounts.partial_paid_amount ?? 0,
          total_amount: amounts.total_amount ?? 0,
        },
        products: d.products || [],
      });
    } catch (err: any) {
      setPopupError(err.response?.data?.detail || "Failed to load invoice details");
    } finally {
      setPopupLoading(false);
    }
  };

  const handleAddPaymentClick = (inv: CommercialInvoice) => {
    if (!canCreateVoucher(inv)) {
      alert("A payment voucher cannot be created for this invoice.");
      return;
    }
    setAddPaymentInvoice(inv);
    setAddPaymentOpen(true);
  };

  const handleExportCSV = () => {
    if (!data) return;
    const headers = ["Invoice #", "Date", "Bank", "Total Payable", "Status"];
    const rows = processedInvoices.map((inv) => [
      inv.invoice_number,
      formatDate(inv.invoice_date),
      inv.bank_name || "—",
      inv.total_amount,
      inv.status || "—",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `invoices-${data.supplier.name.replace(/\s+/g, "_").toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const columns = [
    {
      title: "INVOICE #",
      dataIndex: "invoice_number",
      key: "invoice_number",
      ellipsis: true,
      render: (v: string) => (
        <span className="font-semibold text-blue-700 dark:text-blue-400 text-xs">{v}</span>
      ),
    },
    {
      title: "DATE",
      dataIndex: "invoice_date",
      key: "invoice_date",
      render: (v: string) => (
        <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          {formatDate(v)}
        </span>
      ),
    },
    {
      title: "CCY",
      key: "currency",
      align: "center" as const,
      render: () => (
        <Tag color="default" className="text-xs font-bold">
          {data?.supplier.currency.split(",")[0].trim() || "—"}
        </Tag>
      ),
    },
    {
      title: "LATEST FX RATE",
      key: "today_fx_rate",
      align: "center" as const,
      render: () => {
        if (fxRateLoading) {
          return <span className="text-xs text-slate-400">Loading…</span>;
        }
        if (todayFxRate == null) {
          return (
            <Tag
              color="error"
              className="text-xs"
              title="No saved FX rate was found. Add it in Daily FX Rates."
            >
              Not set
            </Tag>
          );
        }
        return (
          <span
            className="font-mono text-xs text-slate-700 dark:text-slate-300"
            title={[
              fxRateSource ? `Source: ${fxRateSource}` : null,
              fxRateDate ? `Rate date: ${formatDate(fxRateDate)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            {formatRate(todayFxRate)}
          </span>
        );
      },
    },
    {
      title: "BANK",
      dataIndex: "bank_name",
      key: "bank_name",
      ellipsis: true,
      render: (v: string) => (
        <span className="text-xs text-slate-600 dark:text-slate-400" title={v}>
          {v || "—"}
        </span>
      ),
    },
    {
      title: "TOTAL PAYABLE",
      dataIndex: "total_amount",
      key: "total_amount",
      align: "right" as const,
      render: (amt: number) => (
        <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100">
          {formatAmount(amt, decimals, showSeparator, data?.supplier.currency)}
        </span>
      ),
    },
    {
      title: "STATUS",
      dataIndex: "status",
      key: "status",
      align: "center" as const,
      render: getStatusTag,
    },
    {
      title: "PAYMENT",
      dataIndex: "payment_status",
      key: "payment_status",
      align: "center" as const,
      render: (v: string) => {
        const s = (v || "").toUpperCase();
        return <PaymentProgressBadge value={s || "READY_FOR_PAYMENT"} />;
      },
    },
    {
      title: "ACTIONS",
      key: "actions",
      align: "center" as const,
      render: (_: unknown, inv: CommercialInvoice) => (
        <div className="flex items-center justify-center gap-1">
          <button
            className="p-1.5 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors text-blue-600 dark:text-blue-400"
            title="View Invoice"
            onClick={() => handleViewInvoice(inv.id)}
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canCreateVoucher(inv) && (
            <button
              className="p-1.5 rounded-md hover:bg-green-50 dark:hover:bg-green-900/30 transition-colors text-green-600 dark:text-green-400"
              title="Create Payment Voucher"
              onClick={() => handleAddPaymentClick(inv)}
            >
              <PlusCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  // ─── Loading ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex flex-col h-full bg-white dark:bg-slate-900">
        <div className="border-b bg-slate-50 dark:bg-slate-800 px-6 py-4">
          <Skeleton.Input active style={{ width: 480 }} />
        </div>
        <div className="flex gap-6 p-6">
          <div className="flex-1">
            <Skeleton active paragraph={{ rows: 10 }} />
          </div>
          <div className="w-64">
            <Skeleton active paragraph={{ rows: 8 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-96 gap-4">
        <Text type="danger" className="text-base">
          {error}
        </Text>
        <Link
          to="/payables/suppliers"
          className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 transition-colors"
        >
          ← Back to Suppliers
        </Link>
      </div>
    );
  }

  if (!data) return <div className="p-6 text-center text-slate-500">No data found</div>;

  const { supplier } = data;
  const totalPayable = processedInvoices.reduce((s, inv) => s + inv.total_amount, 0);
  const currencyArray = supplier.currency.split(",");

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 overflow-hidden">
      <div className="flex flex-1 overflow-hidden">
        {/* ── LEFT: Invoices table ── */}
        <div className="flex flex-col flex-1 overflow-hidden border-r border-slate-200 dark:border-slate-700">
          {/* Breadcrumb */}
          <div className="shrink-0 px-5 py-2.5 border-b bg-slate-50 dark:bg-slate-800/40">
            <Breadcrumb
              items={[
                {
                  href: "/payables/suppliers",
                  title: (
                    <>
                      <HomeOutlined /> Suppliers
                    </>
                  ),
                },
                {
                  title: (
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {supplier.name}
                    </span>
                  ),
                },
              ]}
            />
          </div>

          {/* Toolbar */}
          <div className="shrink-0 border-b bg-slate-50 dark:bg-slate-800/50 px-4 py-3 flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative w-44">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice #…"
                className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-md text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition-all"
              />
            </div>

            <Select
              value={statusFilter}
              onChange={setStatusFilter}
              style={{ width: 170 }}
              size="small"
              options={[
                { value: "all", label: "All Statuses" },
                { value: "APPROVED", label: "Approved" },
                { value: "PENDING", label: "Pending" },
                { value: "REJECTED", label: "Rejected" },
              ]}
            />

            <Select
              value={sortOrder}
              onChange={(v) => setSortOrder(v as any)}
              style={{ width: 180 }}
              size="small"
              options={[
                { value: "latest", label: "↓ Latest Invoice First" },
                { value: "oldest", label: "↑ Oldest Invoice First" },
                { value: "amount_desc", label: "↓ Highest Amount" },
                { value: "amount_asc", label: "↑ Lowest Amount" },
              ]}
            />

            <div className="ml-auto flex items-center gap-2 border-l border-slate-200 dark:border-slate-700 pl-3">
              {/* Decimals */}
              <div className="flex items-center gap-1.5">
                <Settings2 className="w-3 h-3 text-slate-400" />
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                  Dec
                </span>
                <select
                  value={decimals}
                  onChange={(e) => setDecimals(Number(e.target.value))}
                  className="px-1.5 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-300 outline-none"
                >
                  {[0, 2, 3, 4].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Separator */}
              <div className="flex items-center gap-1 border-l border-slate-200 dark:border-slate-700 pl-2">
                <span className="text-[9px] font-bold text-slate-400 uppercase">Sep</span>
                <button
                  onClick={() => setShowSeparator(!showSeparator)}
                  className={`px-1.5 py-0.5 border rounded text-[9px] font-bold uppercase transition-colors ${
                    showSeparator
                      ? "bg-blue-50 dark:bg-blue-900/30 border-blue-200 text-blue-600"
                      : "bg-white dark:bg-slate-900 border-slate-200 text-slate-400"
                  }`}
                >
                  {showSeparator ? "On" : "Off"}
                </button>
              </div>

              <Button
                size="small"
                icon={<Download className="w-3 h-3" />}
                onClick={handleExportCSV}
                className="flex items-center gap-1"
              >
                Export
              </Button>
            </div>
          </div>

          {/* Summary bar */}
          <div className="shrink-0 px-5 py-2 border-b bg-white dark:bg-slate-900 text-sm flex flex-wrap items-center gap-x-6">
            <Text>
              Total Payable:{" "}
              <Text strong>{formatAmount(totalPayable, decimals, showSeparator, data?.supplier.currency)}</Text>
            </Text>
            <Text>
              Invoices: <Text strong>{processedInvoices.length}</Text>
            </Text>
            {!fxRateLoading && (
              <Text className="text-xs">
                Latest FX Rate ({supplier.currency.split(",")[0].trim()}):{" "}
                <Text strong>
                  {todayFxRate != null
                    ? `${formatRate(todayFxRate)}${fxRateDate ? ` (as of ${formatDate(fxRateDate)})` : ""}`
                    : "Not set"}
                </Text>
              </Text>
            )}
            <Text type="secondary" className="ml-auto text-xs">
              {searchQuery && processedInvoices.length === 0
                ? `No invoices found for "${searchQuery}"`
                : `${processedInvoices.length} invoice${processedInvoices.length !== 1 ? "s" : ""}`}
            </Text>
          </div>

          {/* Table */}
          <div className="flex-1 overflow-hidden">
            <Table
              columns={columns}
              dataSource={processedInvoices}
              rowKey="id"
              size="small"
              pagination={false}
              scroll={{ x: "min-content", y: "calc(100vh - 335px)" }}
              sticky
              rowClassName={(record) =>
                `hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                  (record.status || "").toUpperCase() === "APPROVED"
                    ? "bg-green-50/20 dark:bg-green-900/10"
                    : ""
                }`
              }
              locale={{
                emptyText: (
                  <Empty
                    image={<InboxOutlined style={{ fontSize: 40, color: "#cbd5e1" }} />}
                    description={
                      <Text type="secondary">
                        {searchQuery
                          ? `No invoices found for "${searchQuery}"`
                          : "No invoices found"}
                      </Text>
                    }
                  />
                ),
              }}
            />
          </div>

          {/* Custom Pagination at Bottom */}
          <div className="shrink-0 px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <Text type="secondary" className="text-xs">
                Showing{" "}
                {Math.min((page - 1) * pageSize + 1, processedInvoices.length)}–
                {Math.min(page * pageSize, processedInvoices.length)} of{" "}
                {processedInvoices.length} invoices
              </Text>
              <div className="flex items-center gap-2">
                <Button
                  size="small"
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page === 1}
                >
                  Previous
                </Button>
                <span className="px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded">
                  {page} of {Math.ceil(processedInvoices.length / pageSize) || 1}
                </span>
                <Button
                  size="small"
                  onClick={() =>
                    setPage(
                      Math.min(Math.ceil(processedInvoices.length / pageSize), page + 1),
                    )
                  }
                  disabled={page >= Math.ceil(processedInvoices.length / pageSize)}
                >
                  Next
                </Button>
                <Select
                  value={pageSize}
                  onChange={(newSize) => {
                    setPageSize(newSize);
                    setPage(1);
                  }}
                  size="small"
                  style={{ width: 80 }}
                  options={[
                    { value: 10, label: "10 / page" },
                    { value: 15, label: "15 / page" },
                    { value: 25, label: "25 / page" },
                    { value: 50, label: "50 / page" },
                  ]}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── RIGHT: Supplier card ── */}
        <div className="w-80 shrink-0 flex flex-col overflow-y-auto bg-white dark:bg-slate-900">
          <div className="shrink-0 px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700">
            <Text strong className="text-sm text-slate-800 dark:text-slate-200">
              Supplier Details
            </Text>
          </div>

          <div className="flex-1 px-5 py-4 space-y-4">
            {[
              { label: "Supplier Name", value: supplier.name, bold: true },
              { label: "Supplier Code", value: supplier.supplier_code },
              { label: "Category", value: supplier.supplier_category, bold: true },
              { label: "Address", value: supplier.address || "N/A" },
              { label: "Tax Number", value: supplier.tax_number || "N/A" },
            ].map(({ label, value, bold }) => (
              <div key={label}>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                  {label}
                </p>
                <p
                  className={`text-xs break-words ${
                    bold
                      ? "font-semibold text-slate-900 dark:text-slate-100"
                      : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {value}
                </p>
              </div>
            ))}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                  Credit Days
                </p>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {supplier.credit_days}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Currency
                </p>
                <div className="flex flex-wrap gap-1">
                  {currencyArray.map((c) => (
                    <Tag key={c} color="blue" className="text-xs font-semibold">
                      {c.trim()}
                    </Tag>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                Credit Limit
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formatAmount(supplier.credit_limit, 2, true, supplier.currency)}
              </p>
            </div>

            {/* Latest saved FX rate */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-0.5">
                Latest FX Rate
              </p>
              {fxRateLoading ? (
                <p className="text-xs text-slate-400">Loading…</p>
              ) : todayFxRate != null ? (
                <p className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                  1 {supplier.currency.split(",")[0].trim()} = {formatRate(todayFxRate)}
                  {fxRateSource ? (
                    <span className="ml-1 text-[10px] text-slate-400 font-sans font-normal">
                      ({fxRateSource})
                    </span>
                  ) : null}
                  {fxRateDate && (
                    <span className="ml-1 text-[10px] text-slate-400 font-sans font-normal">
                      as of {formatDate(fxRateDate)}
                    </span>
                  )}
                </p>
              ) : (
                <Tag color="error" className="text-xs">
                  Rate not set
                </Tag>
              )}
            </div>

            {/* Quick stats */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-2.5">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Quick Stats
              </p>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Total Invoices</span>
                <Text strong>{data.invoices.length}</Text>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Approved</span>
                <Tag color="success" className="text-xs">
                  {
                    data.invoices.filter(
                      (i) => (i.status || "").toUpperCase() === "APPROVED",
                    ).length
                  }
                </Tag>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">All-time Payable</span>
                <span className="font-mono font-semibold text-xs text-slate-900 dark:text-slate-100">
                  {formatAmount(
                    data.invoices.reduce((s, i) => s + i.total_amount, 0),
                    2,
                    true,
                    data.supplier.currency,
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <InvoiceDetailsPopup
        showPopup={showPopup}
        setShowPopup={setShowPopup}
        popupLoading={popupLoading}
        popupError={popupError}
        popupData={popupData}
      />

      {addPaymentInvoice && (
        <AddPaymentModal
          open={addPaymentOpen}
          onClose={() => {
            setAddPaymentOpen(false);
            setAddPaymentInvoice(null);
          }}
          paymentData={{
            supplier_id: data.supplier.id,
            supplier_name: data.supplier.name,
            supplier_category: data.supplier.supplier_category,

            bank_mapping_exists: addPaymentInvoice.bank_mapping_exists,
            slip_template_exists: addPaymentInvoice.slip_template_exists,

            invoice_number: addPaymentInvoice.invoice_number,

            total_amount: addPaymentInvoice.total_amount,

            remaining_amount:
              addPaymentInvoice.amount_need_to_pay ?? addPaymentInvoice.total_amount,

            bank_key: addPaymentInvoice.bank_key,
            bank_name: addPaymentInvoice.bank_name,

            ledger_account_id: addPaymentInvoice.ledger_account_id,
            ledger_name: addPaymentInvoice.ledger_name,
            ledger_code: addPaymentInvoice.ledger_code,

            currency: data.supplier.currency.split(",")[0].trim(),

            waiting_id:
              addPaymentInvoice.waiting_id ||
              addPaymentInvoice.payment_waiting_id ||
              addPaymentInvoice.id,
          }}
          onSuccess={fetchData}
        />
      )}
    </div>
  );
}