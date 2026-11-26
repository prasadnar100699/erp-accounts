// frontend/src/features/ap/InvoiceDetailsPopup.tsx
import { useEffect, useState, type ReactNode } from 'react';
import {
  Modal,
  Tabs,
  Tag,
  Descriptions,
  Spin,
  Empty,
  Typography,
  Space,
  Divider,
  Timeline,
  Button,
  Tooltip,
} from 'antd';
import {
  FileTextOutlined,
  BankOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  DownloadOutlined,
  CloseOutlined,
  UserOutlined,
  CalendarOutlined,
  NumberOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';
import { formatDateTimeUtc } from '../../lib/dateFormat';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;

interface InvoiceDetailsPopupProps {
  showPopup: boolean;
  setShowPopup: (show: boolean) => void;
  popupLoading: boolean;
  popupError: string | null;
  popupData: any;
  slipDownloadDateTime?: string | null;
}

// Standard grouping (1,234,567.89)
const fmt = (n: number | null | undefined, d = 2, currencyCode?: string | null) =>
  formatCurrency(n, {
    currencyCode,
    minimumFractionDigits: d,
    maximumFractionDigits: d,
    includeSymbol: d === 4 ? false : undefined,
  });

// 'YYYY-MM-DD' -> 'DD/MM/YYYY'
const fmtYmd = (value: string | null | undefined): string => {
  if (!value) return '—';
  const ymd = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—';
  return ymd.split('-').reverse().join('/');
};

const statusColor = (status?: string) => {
  const s = (status || '').toLowerCase();
  if (s.includes('rejected')) return 'error';
  if (s.includes('paid') || s.includes('confirmed')) return 'success';
  if (s.includes('pending') || s.includes('created') || s.includes('ovp')) return 'warning';
  return 'default';
};

const LabelValue = ({
  label,
  value,
  mono,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) => (
  <div className="min-w-0">
    <div className="text-[11px] text-slate-500 leading-tight">{label}</div>
    <div
      className={`mt-0.5 text-xs font-medium text-slate-800 break-words ${
        mono ? 'font-mono' : ''
      }`}
    >
      {value == null || value === '' ? '—' : value}
    </div>
  </div>
);

export default function InvoiceDetailsPopup({
  showPopup,
  setShowPopup,
  popupLoading,
  popupError,
  popupData,
  slipDownloadDateTime,
}: InvoiceDetailsPopupProps) {
  const [documents, setDocuments] = useState<any[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('invoice');

  // Escape handled by Modal
  useEffect(() => {
    if (!showPopup) {
      setActiveTab('invoice');
      setDocuments([]);
    }
  }, [showPopup]);

  // Documents (soft-fail)
  useEffect(() => {
    if (!showPopup || !popupData) {
      setDocuments([]);
      return;
    }

    // Invoice-details response: { invoice: { id = payment_waiting_id, invoice_number } }
    const waitingId = popupData.invoice?.id ?? null;

    // Payment-details response (flat): { paymentId, invoiceNumber }
    const paymentId = popupData.paymentId ?? null;

    const invoiceNumber =
      popupData.invoiceNumber ?? popupData.invoice?.invoice_number ?? null;

    const params: Record<string, string> = {};
    if (waitingId != null) params.payment_waiting_id = String(waitingId);
    else if (paymentId != null) params.payment_id = String(paymentId);
    else if (invoiceNumber) params.transaction_key = String(invoiceNumber);

    if (!Object.keys(params).length) {
      setDocuments([]);
      return;
    }

    let cancelled = false;
    setDocumentsLoading(true);
    api
      .get('/documents', { params })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data)
          ? res.data
          : res.data?.data || res.data?.documents || [];
        setDocuments(list);
      })
      .catch(() => {
        if (!cancelled) setDocuments([]);
      })
      .finally(() => {
        if (!cancelled) setDocumentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showPopup, popupData]);

  if (!showPopup) return null;

  // ── Normalize data (supports both old nested + new flat response) ──
  const inv = popupData?.invoice || {};
  const pay = popupData?.payment || {};
  const amounts = popupData?.amounts || {};
  const bank = popupData?.bank || {};
  const invDetails = popupData?.invoiceDetails || {};
  const paymentDetails = popupData?.paymentDetails || pay?.payment_details || {};

  const invoiceNumber =
    popupData?.invoiceNumber || inv.invoice_number || 'N/A';
  const paymentStatus =
    popupData?.paymentStatus || inv.payment_status || pay.payment_status || 'N/A';
  const currency = popupData?.currency || amounts.currency || getDefaultCurrencyCode();
  const localCcy =
    popupData?.localCurrency || amounts.local_currency || getDefaultCurrencyCode();
  const fxRate =
    popupData?.exchangeRate ??
    popupData?.paymentFxRate ??
    amounts.exchange_rate ??
    null;
  const foreignAmt = Number(
    popupData?.foreignAmount ??
      popupData?.amount ??
      amounts.foreign_amount ??
      amounts.total_amount ??
      0,
  );
  const localAmt =
    popupData?.localAmount != null
      ? Number(popupData.localAmount)
      : amounts.local_amount != null
        ? Number(amounts.local_amount)
        : fxRate != null
          ? Math.round(foreignAmt * Number(fxRate) * 100) / 100
          : null;

  const voucherNumber =
    popupData?.voucherNumber || pay.voucher_number || null;
  const createdByName =
    popupData?.createdByName || pay.created_by_name || null;
  const createdAt = popupData?.createdAt || pay.created_at || null;
  const rejectionType =
    popupData?.rejectionType || popupData?.rejection?.type || null;
  const rejectionReason =
    popupData?.rejectionReason || popupData?.rejection?.reason || null;
  const rejectedByName =
    popupData?.rejectedByName ||
    popupData?.rejection?.rejected_by_name ||
    null;
  const rejectedAt =
    popupData?.rejectedAt || popupData?.rejection?.rejected_at || null;
  const auditHistory =
    popupData?.auditHistory || popupData?.audit_history || [];

  const bankName =
    bank.bankName ||
    bank.bank_name ||
    pay.bank_name ||
    inv.bank_name ||
    '—';
  const ledgerName =
    bank.ledgerName || bank.ledger_name || pay.ledger_name || null;
  const ledgerCode =
    bank.ledgerCode || bank.ledger_code || pay.ledger_code || null;

  // ── Tab content ──────────────────────────────────────────────────

  const invoiceTab = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-5 gap-y-3">
        <LabelValue label="Invoice Date" value={fmtYmd(popupData?.invoiceDate || inv.invoice_date)} />
        <LabelValue label="Against" value={invDetails.againstType || inv.against_type} />
        <LabelValue label="Order For" value={invDetails.orderFor || inv.order_for} />
        <LabelValue label="License Number" value={invDetails.licenseNumber || inv.license_number} />
        <LabelValue label="Payment Terms" value={invDetails.paymentTerms || inv.payment_terms} />
        <LabelValue label="Currency" value={currency} />
        <LabelValue label="Currency Key" value={invDetails.currencyKey || inv.currency_key} />
        <LabelValue
          label="Tax Amount"
          value={fmt(invDetails.taxAmount ?? inv.tax_amount, 2, currency)}
        />
      </div>

      {(invDetails.remark || inv.remark || popupData?.remark) && (
        <>
          <Divider className="!my-2" />
          <LabelValue
            label="Remark"
            value={invDetails.remark || inv.remark || popupData?.remark}
          />
        </>
      )}

      {/* Amount summary card */}
      <div className="mt-3 rounded-lg border border-blue-100 bg-gradient-to-br from-blue-50/80 to-white p-3.5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Foreign Amount
            </div>
            <div className="mt-0.5 text-lg font-bold font-mono text-slate-900">
              {fmt(foreignAmt, 2, currency)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              FX Rate
            </div>
            <div className="mt-0.5 text-sm font-mono font-semibold text-blue-700">
              {fxRate != null ? fmt(Number(fxRate), 4) : '—'}
            </div>
          </div>
          <div className="text-right pl-4 border-l border-blue-100">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Local ({localCcy})
            </div>
            <div className="mt-0.5 text-base font-bold font-mono text-emerald-600">
              {localAmt != null ? fmt(localAmt, 2, localCcy) : '—'}
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          <div>
            <span className="text-slate-400">Partial Paid</span>
            <div className="font-medium">
              {fmt(popupData?.partialPaidAmount ?? amounts.partial_paid_amount, 2, currency)}
            </div>
          </div>
          <div>
            <span className="text-slate-400">Credit</span>
            <div className="font-medium">
              {fmt(popupData?.creditAmount ?? amounts.credit_amount, 2, currency)}
            </div>
          </div>
          <div>
            <span className="text-slate-400">Tax</span>
            <div className="font-medium">
              {fmt(invDetails.taxAmount ?? amounts.tax_amount, 2, currency)}
            </div>
          </div>
          <div>
            <span className="text-slate-400">Invoice FX</span>
            <div className="font-mono">
              {popupData?.invoiceFxRate != null
                ? fmt(Number(popupData.invoiceFxRate), 4)
                : '—'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const paymentTab = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-5 gap-y-3">
        <LabelValue label="Payment ID" value={popupData?.paymentId || pay.payment_id} mono />
        <LabelValue label="Voucher Number" value={voucherNumber} mono />
        <LabelValue label="Payment Mode" value={popupData?.paymentMode || pay.payment_mode} />
        <LabelValue
          label="Payment Date"
          value={formatDateTimeUtc(popupData?.paymentDate || pay.payment_date)}
        />
        <LabelValue label="Bank Status" value={popupData?.bankStatus || pay.bank_status} />
        <LabelValue
          label="OVP Sent"
          value={
            popupData?.ovpSent == null && pay.ovp_sent == null
              ? null
              : (popupData?.ovpSent ?? pay.ovp_sent)
                ? 'Yes'
                : 'No'
          }
        />
        <LabelValue
          label="OVP Sent Date"
          value={fmtYmd(popupData?.ovpSentDate || pay.ovp_sent_date)}
        />
        <LabelValue
          label="OVP Reference"
          value={popupData?.ovpReferenceNo || pay.ovp_reference_no}
          mono
        />
      </div>

      <Divider className="!my-2" orientation="left" orientationMargin={0}>
        <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
          Instrument Details
        </span>
      </Divider>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-5 gap-y-3">
        <LabelValue label="Cheque Number" value={paymentDetails.chequeNumber} mono />
        <LabelValue label="Cheque Date" value={fmtYmd(paymentDetails.chequeDate)} />
        <LabelValue label="DD Number" value={paymentDetails.ddNumber} mono />
        <LabelValue label="DD Issue Date" value={fmtYmd(paymentDetails.ddIssueDate)} />
        <LabelValue label="UPI ID" value={paymentDetails.upiId} />
        <LabelValue label="UPI Txn ID" value={paymentDetails.upiTransactionId} mono />
        <LabelValue label="Bank Reference" value={paymentDetails.bankReference} mono />
        <LabelValue
          label="Bank Slip"
          value={
            popupData?.documents?.hasSlip || pay?.documents?.hasSlip
              ? 'Available'
              : 'Not available'
          }
        />
      </div>

      {/* Bank card */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
        <div className="flex items-center gap-2 mb-2">
          <BankOutlined className="text-blue-600" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Bank / Ledger
          </span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block">Bank</span>
            <span className="font-semibold text-blue-700">{bankName}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Ledger</span>
            <span className="text-slate-800">
              {ledgerName
                ? `${ledgerName}${ledgerCode ? ` (${ledgerCode})` : ''}`
                : '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Bank ID</span>
            <span className="font-mono">{bank.bankId || pay.bank_id || '—'}</span>
          </div>
        </div>
      </div>

      {rejectionType && (
        <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-red-700 mb-2">
            Rejection
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-500">Type</span>
              <div className="font-semibold text-red-800">
                {rejectionType === 'REJECTED_FROM_BANK'
                  ? 'Rejected from Bank'
                  : rejectionType}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Rejected By</span>
              <div className="font-medium text-slate-800">
                {rejectedByName || '—'}
              </div>
            </div>
            <div>
              <span className="text-slate-500">Rejected At</span>
              <div className="font-mono text-slate-700">
                {formatDateTimeUtc(rejectedAt)}
              </div>
            </div>
            <div className="sm:col-span-2">
              <span className="text-slate-500">Reason</span>
              <div className="mt-0.5 whitespace-pre-wrap break-words text-slate-800">
                {rejectionReason || '—'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const documentsTab = (
    <div>
      {documentsLoading ? (
        <div className="flex justify-center py-10">
          <Spin tip="Loading documents…" />
        </div>
      ) : documents.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No documents attached"
          className="py-8"
        />
      ) : (
        <ul className="space-y-1.5">
          {documents.map((doc, idx) => (
            <li
              key={doc.document_key || idx}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-white px-3 py-2.5 hover:border-emerald-200 hover:bg-emerald-50/30 transition-colors"
            >
              <div className="min-w-0 flex-1 flex items-start gap-2.5">
                <PaperClipOutlined className="mt-0.5 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 truncate">
                    {doc.document_name || 'Untitled'}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {[doc.category_desc || doc.doc_category_key, doc.doc_desc || doc.doc_type_key]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </div>
                </div>
              </div>
              {doc.download_url ? (
                <Tooltip title="Download">
                  <Button
                    type="link"
                    size="small"
                    icon={<DownloadOutlined />}
                    href={doc.download_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={doc.document_name || 'document'}
                    className="!text-emerald-600 hover:!text-emerald-700 shrink-0"
                  >
                    Download
                  </Button>
                </Tooltip>
              ) : (
                <span className="text-[11px] text-slate-300 shrink-0">—</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const auditTab = (
    <div>
      {!Array.isArray(auditHistory) || auditHistory.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No audit events"
          className="py-8"
        />
      ) : (
        <Timeline
          className="!mt-1 !px-1"
          items={auditHistory.map((event: any, index: number) => ({
            key: `${event.action}-${event.performedAt}-${index}`,
            color:
              event.action?.includes('REJECT')
                ? 'red'
                : event.action?.includes('CREATE') || event.action?.includes('CONFIRM')
                  ? 'green'
                  : 'blue',
            children: (
              <div className="pb-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <Text strong className="!text-xs !text-slate-800">
                    {event.action}
                  </Text>
                  <Text type="secondary" className="!text-[11px] font-mono">
                    {formatDateTimeUtc(event.performedAt)}
                  </Text>
                </div>
                {(event.oldStatus || event.newStatus) && (
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    <Tag className="!text-[10px] !m-0 !mr-1">{event.oldStatus || '—'}</Tag>
                    <span className="text-slate-400">→</span>
                    <Tag className="!text-[10px] !m-0 !ml-1" color="blue">
                      {event.newStatus || '—'}
                    </Tag>
                  </div>
                )}
                {event.reason && (
                  <div className="mt-1 text-[11px] text-slate-700 whitespace-pre-wrap break-words">
                    {event.reason}
                  </div>
                )}
                <div className="mt-0.5 text-[11px] text-slate-500">
                  By {event.performedByName || `User #${event.performedBy}`}
                </div>
              </div>
            ),
          }))}
        />
      )}
    </div>
  );

  // ── Modal ────────────────────────────────────────────────────────

  return (
    <Modal
      open={showPopup}
      onCancel={() => setShowPopup(false)}
      footer={null}
      width={920}
      centered
      destroyOnClose
      closeIcon={<CloseOutlined className="text-slate-400" />}
      styles={{
        body: { paddingTop: 12, paddingBottom: 8, maxHeight: '78vh', overflowY: 'auto' },
        header: { display: 'none' },
      }}
      className="invoice-details-modal"
    >
      {popupLoading ? (
        <div className="flex items-center justify-center py-20">
          <Spin size="large" tip="Loading invoice details…" />
        </div>
      ) : popupError ? (
        <div className="text-center text-red-600 py-16 px-6">
          <p className="font-semibold text-sm">{popupError}</p>
        </div>
      ) : popupData ? (
        <>
          {/* ── Custom Header ───────────────────────────────────── */}
          <div className="pr-6 pb-3 border-b border-slate-100">
            <div className="flex items-start gap-3 flex-wrap">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Title level={4} className="!m-0 !text-slate-900 !tracking-tight">
                    {invoiceNumber}
                  </Title>
                  <Tag color={statusColor(paymentStatus)} className="!m-0 !text-[11px] !font-semibold">
                    {paymentStatus}
                  </Tag>
                </div>

                <Space size={12} wrap className="mt-1.5 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <CalendarOutlined />
                    {fmtYmd(popupData?.invoiceDate || inv.invoice_date)}
                  </span>
                  {voucherNumber && (
                    <span className="inline-flex items-center gap-1">
                      <NumberOutlined />
                      <span className="font-mono font-medium text-slate-700">
                        {voucherNumber}
                      </span>
                    </span>
                  )}
                  {createdByName && (
                    <span className="inline-flex items-center gap-1">
                      <UserOutlined />
                      <span className="font-medium text-slate-700">{createdByName}</span>
                    </span>
                  )}
                  {createdAt && (
                    <span className="font-mono text-slate-600">
                      {new Date(createdAt).toLocaleString('en-GB')}
                    </span>
                  )}
                  {slipDownloadDateTime && (
                    <span className="text-emerald-600">
                      Slip: {new Date(slipDownloadDateTime).toLocaleString('en-GB')}
                    </span>
                  )}
                </Space>
              </div>

              {/* Quick amount chip */}
              <div className="text-right shrink-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Amount
                </div>
                <div className="text-base font-bold font-mono text-slate-900">
                  {fmt(foreignAmt, 2, currency)}
                </div>
                {localAmt != null && (
                  <div className="text-xs font-mono text-emerald-600">
                    ≈ {fmt(localAmt, 2, localCcy)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── Tabs ────────────────────────────────────────────── */}
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            size="small"
            className="invoice-details-tabs mt-1"
            items={[
              {
                key: 'invoice',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <FileTextOutlined />
                    Invoice
                  </span>
                ),
                children: invoiceTab,
              },
              {
                key: 'payment',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <BankOutlined />
                    Payment
                  </span>
                ),
                children: paymentTab,
              },
              {
                key: 'documents',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <PaperClipOutlined />
                    Documents
                    {documents.length > 0 && (
                      <Tag className="!m-0 !ml-1 !text-[10px] !leading-4 !px-1.5">
                        {documents.length}
                      </Tag>
                    )}
                  </span>
                ),
                children: documentsTab,
              },
              {
                key: 'audit',
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <HistoryOutlined />
                    Audit Trail
                    {auditHistory.length > 0 && (
                      <Tag className="!m-0 !ml-1 !text-[10px] !leading-4 !px-1.5">
                        {auditHistory.length}
                      </Tag>
                    )}
                  </span>
                ),
                children: auditTab,
              },
            ]}
          />
        </>
      ) : null}
    </Modal>
  );
}