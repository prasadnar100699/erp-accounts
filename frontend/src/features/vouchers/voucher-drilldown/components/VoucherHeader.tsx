import React from 'react';
import { VoucherDetails } from '../types/voucher';

const Field: React.FC<{ label: string; value?: React.ReactNode }> = ({
  label,
  value,
}) => (
  <div>
    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-0.5">
      {label}
    </div>
    <div className="text-xs font-medium text-slate-800">{value ?? '—'}</div>
  </div>
);

const VoucherHeader: React.FC<{ voucher: VoucherDetails }> = ({ voucher }) => {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 px-5 py-4 bg-slate-50 border-b border-slate-200">
      <Field label="Voucher No" value={voucher.voucher_no} />
      <Field label="Voucher Type" value={voucher.voucher_type} />
      <Field
        label="Posting Date"
        value={
          voucher.posting_date
            ? new Date(voucher.posting_date).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : undefined
        }
      />
      <Field label="Reference No" value={voucher.reference_number} />
      <Field label="Reference Type" value={voucher.reference_type} />
      <Field label="Created By" value={voucher.created_by} />
      <Field
        label="Status"
        value={
          voucher.approval_status ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700">
              {voucher.approval_status}
            </span>
          ) : undefined
        }
      />
      {voucher.currency && <Field label="Currency" value={voucher.currency} />}
    </div>
  );
};

export default VoucherHeader;