// src/features/general-ledger/useVoucherViewDialog.tsx
import React, { useState } from 'react';
import VoucherViewDialog from './vouchers/VoucherViewDialog';

export function useVoucherViewDialog() {
  const [viewVoucherId, setViewVoucherId] = useState<number | null>(null);

  const dialog = (
    <VoucherViewDialog
      voucherId={viewVoucherId}
      open={viewVoucherId !== null}
      onClose={() => setViewVoucherId(null)}
    />
  );

  return {
    viewVoucher: viewVoucherId,
    setViewVoucher: setViewVoucherId,
    dialog,
  };
}