import React from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { VoucherDetails } from '../types/voucher';
import { formatCurrency } from '@/lib/currencyFormatting';

const fmt = (n: number) => formatCurrency(n);

const VoucherSummary: React.FC<{ voucher: VoucherDetails }> = ({ voucher }) => {
  return (
    <div className="flex items-center justify-between px-5 py-3 bg-slate-900 text-white rounded-md mt-3">
      <div className="flex items-center gap-2 text-xs font-semibold">
        {voucher.is_balanced ? (
          <>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span className="text-emerald-400">Voucher Balanced</span>
          </>
        ) : (
          <>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <span className="text-amber-400">Voucher Not Balanced</span>
          </>
        )}
      </div>
      <div className="flex gap-8">
        <div className="text-right">
          <div className="text-[9px] uppercase text-slate-400 font-bold">
            Total Debit
          </div>
          <div className="text-xs font-mono font-bold">{fmt(voucher.total_debit)}</div>
        </div>
        <div className="text-right">
          <div className="text-[9px] uppercase text-slate-400 font-bold">
            Total Credit
          </div>
          <div className="text-xs font-mono font-bold">{fmt(voucher.total_credit)}</div>
        </div>
      </div>
    </div>
  );
};

export default VoucherSummary;