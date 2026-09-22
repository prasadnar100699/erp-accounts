import api from '@/lib/api';
import type { Dmc, DmcListResponse } from '../types/dmc.types';

function normalizeDmc(raw: any): Dmc {
  return {
    dmcId: Number(raw.dmcId ?? raw.dmc_id ?? raw.dmcid),
    dmcNumber: raw.dmcNumber ?? raw.dmc_number ?? null,
    dmcDate: raw.dmcDate ?? raw.dmc_date ?? null,
    entryDate: raw.entryDate ?? raw.entry_date ?? null,
    chequeDate: raw.chequeDate ?? raw.cheque_date ?? null,
    chequeNumber: raw.chequeNumber ?? raw.cheque_number ?? null,
    companyKey: raw.companyKey != null ? Number(raw.companyKey) : null,
    invoiceKey: raw.invoiceKey != null ? Number(raw.invoiceKey) : null,
    modeOfPayment: raw.modeOfPayment ?? raw.mode_of_payment ?? null,
    totalAmount: raw.totalAmount != null ? Number(raw.totalAmount) : null,
    userId: raw.userId != null ? Number(raw.userId) : null,
    voucherNumber: raw.voucherNumber ?? raw.voucher_number ?? null,
    bankKey: raw.bankKey != null ? Number(raw.bankKey) : null,
    paymentPurpose: raw.paymentPurpose ?? raw.payment_purpose ?? null,
    supplementDmcAmount:
      raw.supplementDmcAmount != null ? Number(raw.supplementDmcAmount) : null,
    globalReimbursable: !!raw.globalReimbursable,
    amountReturnDate: raw.amountReturnDate ?? raw.amount_return_date ?? null,
    bankReturn: raw.bankReturn != null ? Number(raw.bankReturn) : null,
    reimbursableAmount: Number(raw.reimbursableAmount ?? 0),
    reimbursementStatus: raw.reimbursementStatus ?? 'No Reimbursable',
  };
}

export async function getDmcs(companyKey: number | null): Promise<DmcListResponse> {
  const res = await api.get('/dmcs', {
    params: { company_key: companyKey ?? undefined },
  });
  const raw = Array.isArray(res.data) ? res.data : res.data?.items ?? [];
  const items = raw.map(normalizeDmc);
  return { items, total: items.length };
}

export async function getDmcDetail(dmcId: number) {
  const res = await api.get(`/dmcs/${dmcId}`);
  return res.data;
}