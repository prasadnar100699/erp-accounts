// frontend/src/components/ap/PaymentStatusBadges.tsx
// Presentational badges only. They render what the API returns; they never derive state.
// Unknown enum values are shown as-is in a neutral style (never guessed into a known state).
import React from 'react';

type Tone = 'grey' | 'amber' | 'blue' | 'indigo' | 'green' | 'red' | 'orange';

const TONE: Record<Tone, string> = {
  grey: 'bg-slate-100 text-slate-600 border-slate-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  orange: 'bg-orange-50 text-orange-800 border-orange-200',
};

const norm = (v: unknown) =>
  String(v ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');

const Pill: React.FC<{ tone: Tone; children: React.ReactNode; title?: string }> = ({
  tone,
  children,
  title,
}) => (
  <span
    title={title}
    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${TONE[tone]}`}
  >
    {children}
  </span>
);

interface MapEntry { label: string; tone: Tone }

function makeBadge(map: Record<string, MapEntry>, emptyLabel = '—') {
  const Badge: React.FC<{ value?: string | null }> = ({ value }) => {
    if (value === null || value === undefined || value === '') {
      return <span className="text-slate-400 text-xs">{emptyLabel}</span>;
    }
    const hit = map[norm(value)];
    return hit ? <Pill tone={hit.tone}>{hit.label}</Pill> : <Pill tone="grey">{String(value)}</Pill>;
  };
  return Badge;
}

/** payment_waiting.status — INTERNAL workflow status. "Rejected" here is an internal rejection. */
export const InternalStatusBadge = makeBadge({
  PENDING: { label: 'Pending', tone: 'amber' },
  APPROVED: { label: 'Approved', tone: 'blue' },
  REJECTED: { label: 'Internally Rejected', tone: 'red' },
  CANCELLED: { label: 'Cancelled', tone: 'grey' },
});

/**
 * payment_status. Covers BOTH sources, matched against the real backend values:
 *  - AP payments / payment_waiting_list (ap.service.ts, supplier-payment.service.ts):
 *    READY_FOR_PAYMENT (normalised from PENDING/null), PAYMENT_CREATED,
 *    BANK_SLIP_CREATED, BANK_SLIP_GENERATED, IN_PROCESS, PAID
 *  - Agent invoices (/agent-invoices): UNPAID, PARTIAL, PAID
 * Explicit map: "UNPAID" must never match "PAID".
 */
export const PaymentProgressBadge = makeBadge({
  PENDING: { label: 'Pending', tone: 'amber' },
  READY_FOR_PAYMENT: { label: 'Ready for Payment', tone: 'amber' },
  PAYMENT_CREATED: { label: 'Payment Created', tone: 'blue' },
  BANK_SLIP_CREATED: { label: 'Bank Slip Created', tone: 'blue' },
  BANK_SLIP_GENERATED: { label: 'Bank Slip Created', tone: 'blue' },
  IN_PROCESS: { label: 'In Process', tone: 'amber' },
  REJECTED: { label: 'Rejected', tone: 'red' },
  REJECTED_FROM_BANK: { label: 'Rejected from Bank', tone: 'red' },
  UNPAID: { label: 'Pending Payment', tone: 'amber' },
  PARTIAL: { label: 'Partially Paid', tone: 'orange' },
  PARTIALLY_PAID: { label: 'Partially Paid', tone: 'orange' },
  PAID: { label: 'Fully Paid', tone: 'green' },
});

/**
 * Bank-side status. Distinct from InternalStatusBadge on purpose.
 * Bank-side status, distinct from the payment status.
 */
export const BankStatusBadge = makeBadge({
  PROCESSING: { label: 'Bank Processing', tone: 'amber' },
  ACCEPTED: { label: 'Bank Accepted', tone: 'green' },
  COMPLETED: { label: 'Completed', tone: 'green' },
  REJECTED_FROM_BANK: { label: 'Rejected from Bank', tone: 'red' },
  BANK_REJECTED: { label: 'Rejected from Bank', tone: 'red' },
});

/** OVP flag from the API (boolean). null/undefined renders "Not Sent" — never an assumed date. */
export const OvpBadge: React.FC<{ sent?: boolean | null; sentDate?: string | null }> = ({ sent }) =>
  sent ? <Pill tone="indigo">OVP Sent</Pill> : <Pill tone="grey">Not Sent</Pill>;

export const SwiftBadge: React.FC<{ uploaded?: boolean | null }> = ({ uploaded }) =>
  uploaded ? <Pill tone="blue">SWIFT Uploaded</Pill> : <Pill tone="grey">SWIFT Not Uploaded</Pill>;

export const AccountingPostedBadge: React.FC<{ posted?: boolean | null }> = ({ posted }) =>
  posted ? <Pill tone="green">Posted to Accounts</Pill> : <Pill tone="amber">Pending Accounting</Pill>;