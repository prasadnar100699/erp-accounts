// frontend/src/features/general-ledger/useVoucherViewDialog.tsx
import React, { useState } from 'react';
import VoucherViewDialog from './vouchers/VoucherViewDialog';

export function useVoucherViewDialog() {
  const [viewVoucher, setViewVoucher] = useState<string | null>(null);
  const dialog = (
    <VoucherViewDialog
      voucherNumber={viewVoucher}
      open={!!viewVoucher}
      onClose={() => setViewVoucher(null)}
    />
  );
  return { viewVoucher, setViewVoucher, dialog };
}
