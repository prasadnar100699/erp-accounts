import api from '@/lib/api';
import { getDmcs } from '@/features/payables/purchase-expense/api/dmcApi';
import type { Dmc } from '@/features/payables/purchase-expense/types/dmc.types';

export type CashDmc = Dmc;

export async function getCashDmcs(
  companyKey: number | null | undefined,
): Promise<CashDmc[]> {
  const { items } = await getDmcs(companyKey ?? null);
  return items.filter(
    (row) => String(row.modeOfPayment ?? '').trim().toUpperCase() === 'CASH',
  );
}

export async function confirmDmcCashPayment(payload: {
  dmc_id: number;
  payment_date?: string;
  receiver_name: string;
  narration?: string;
  remarks?: string;
  ledger_account_id?: number;
}) {
  const { data } = await api.post('/dmcs/cash-paid', payload);
  return data;
}
