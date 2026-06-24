import React, { useState } from 'react';
import VoucherViewDialog from './vouchers/VoucherViewDialog';

export function useVoucherViewDialog() {
  const [viewVoucherId, setViewVoucherId] = useState<number | null>(null);

  const dialog = (
    <VoucherViewDialog
      voucherNumber={viewVoucherId}        // ← Fixed
      open={viewVoucherId !== null}
      onClose={() => setViewVoucherId(null)}
    />
  );

  return { 
    viewVoucher: viewVoucherId, 
    setViewVoucher: setViewVoucherId, 
    dialog 
  };
}