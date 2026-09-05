// src/features/general-ledger/voucher-drilldown/components/VoucherFxDetails.tsx
import React from 'react';
import { Repeat } from 'lucide-react';
import { VoucherFxDetails as VoucherFxDetailsType } from '../types/voucher';

interface Props {
  fx: VoucherFxDetailsType | null | undefined;
}

const VoucherFxDetails: React.FC<Props> = ({ fx }) => {
  if (!fx) return null;

  return (
    <div className="mx-4 mb-4 rounded-md border border-blue-100 bg-blue-50 px-4 py-3">
      <div className="flex items-center gap-1.5 mb-2 text-xs font-semibold text-blue-700">
        <Repeat className="w-3.5 h-3.5" />
        Currency Conversion
      </div>
      <div className="grid grid-cols-3 gap-3 text-xs">
        <div>
          <div className="text-slate-400">Invoice Currency</div>
          <div className="font-mono font-semibold text-slate-700">{fx.invoiceCurrency}</div>
        </div>
        <div>
          <div className="text-slate-400">FX Rate</div>
          <div className="font-mono font-semibold text-slate-700">
            {fx.fxRate.toLocaleString(undefined, { maximumFractionDigits: 6 })}
          </div>
        </div>
        <div>
          <div className="text-slate-400">Local Currency</div>
          <div className="font-mono font-semibold text-slate-700">{fx.localCurrency}</div>
        </div>
      </div>
      <div className="mt-2 pt-2 border-t border-blue-100 font-mono text-xs text-slate-600">
        {fx.formula}
      </div>
    </div>
  );
};

export default VoucherFxDetails;