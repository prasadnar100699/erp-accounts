import React from 'react';

const VoucherNarration: React.FC<{ narration?: string | null }> = ({ narration }) => {
  if (!narration) return null;
  return (
    <div className="mt-3 px-4 py-3 bg-white border border-slate-200 rounded-md">
      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
        Narration
      </div>
      <p className="text-xs text-slate-700 leading-relaxed">{narration}</p>
    </div>
  );
};

export default VoucherNarration;