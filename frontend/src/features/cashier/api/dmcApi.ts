import api from '@/lib/api';

export type CashDmc = {
  dmcId: number;
  dmcNumber: string | null;
  dmcDate: string | null;
  entryDate?: string | null;
  chequeDate?: string | null;
  chequeNumber?: string | null;
  companyKey?: number | null;
  modeOfPayment?: string | null;
  totalAmount?: number | null;
  voucherNumber?: string | null;
  paymentPurpose?: string | null;
  reimbursableAmount?: number | null;
  reimbursementStatus?: string | null;
  accountingStatus?: string | null;
  dmcBooked?: boolean;
  dmcAllocated?: boolean;
  dmcExpenseVoucherNumber?: string | null;
  dmcAllocationVoucherNumber?: string | null;
  paymentId?: number | null;

  // cash book
  cashPaid?: boolean;
  cashTransactionId?: number | null;
  cashPaidDate?: string | null;
  cashPaidByName?: string | null;
};

export async function getCashDmcs(
  companyKey: number | null | undefined,
): Promise<CashDmc[]> {
  const params: Record<string, number> = {};
  if (companyKey != null) params.company_key = companyKey;

  const { data } = await api.get<CashDmc[] | { data: CashDmc[] }>('/dmcs', {
    params,
  });

  const list: CashDmc[] = Array.isArray(data) ? data : (data?.data ?? []);

  return list.filter(
    (row) =>
      String(row.modeOfPayment ?? '').trim().toUpperCase() === 'CASH',
  );
}

export async function confirmDmcCashPayment(payload: {
  dmc_id: number;
  payment_date?: string;
  remarks?: string;
  ledger_account_id?: number;
}) {
  const { data } = await api.post('/dmcs/cash-paid', payload);
  return data;
}

export type DmcReimbursementPreviewLine = {
  key: string;
  account_id: number;
  account_code: string | null;
  account_name: string | null;
  debit: number;
  credit: number;
  line_narration?: string;
};

export type DmcReimbursementPreview = {
  dmc_id: number;
  dmc_number: string | null;
  mode_of_payment: string | null;
  payment_voucher_number: string | null;
  payment_voucher_type: string | null;
  payment_journal_id: number;
  total_amount: number;
  reimbursable_amount: number;
  scale: number;
  suggested_date: string;
  suggested_narration: string;
  suggested_reference: string;
  lines: DmcReimbursementPreviewLine[];
};

export async function getDmcReimbursementPreview(
  dmcId: number,
): Promise<DmcReimbursementPreview> {
  const res = await api.get(`/dmcs/${dmcId}/reimbursement-preview`);
  return res.data;
}