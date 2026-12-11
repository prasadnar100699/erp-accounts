// src/features/cashier/api/cashHandoverApi.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export const DENOMINATIONS = [100, 500, 1000, 2000, 5000, 10000] as const;
export type QtyKey = `qty${(typeof DENOMINATIONS)[number]}`;

export interface HandoverContext {
  date: string;
  cashierName: string;
  openingCash: number;
  openingEditable: boolean;
  cashReceived: number;
  cashPaid: number;
  todayCash: number;
  totalBefore: number;
  blockedReason: string | null;
  previousHandoverNo: string | null;
  carriedCash: number;
}

export interface CashHandover extends Record<QtyKey, number> {
  id: string;
  handoverNo: string;
  handoverDate: string;
  cashierName: string;
  handedOverToName: string;
  handoverAmount: number;
  openingCash: number;
  todayCash: number;
  totalBefore: number;
  closingBalance: number;
  /** Derived as totalBefore - handoverAmount; may be negative. */
  cashDifference: number;
  remarks: string | null;
  status: 'SUBMITTED' | 'CANCELLED';
  cancelReason: string | null;
}

export interface CreateHandoverPayload extends Record<QtyKey, number> {
  companyKey: number;
  handoverDate: string;
  handedOverToName: string;
  handedOverToKey?: number;
  /** Only used to initialize cash before the company's first handover. */
  openingCash?: number;
  remarks?: string;
  // closingBalance intentionally omitted: backend always calculates it.
}

const BASE = '/cashier/handovers';
const KEY = ['cashier', 'handovers'] as const;

export function useHandoverContext(companyKey: number | undefined, date: string) {
  return useQuery({
    queryKey: [...KEY, 'context', companyKey, date],
    enabled: !!companyKey,
    queryFn: async () => {
      const { data } = await api.get(`${BASE}/context`, { params: { companyKey, date } });
      return data.data as HandoverContext;
    },
  });
}

export function useHandoverList(p: {
  companyKey?: number;
  fromDate: string;
  toDate: string;
  page: number;
  limit: number;
}) {
  return useQuery({
    queryKey: [...KEY, 'list', p],
    enabled: !!p.companyKey,
    queryFn: async () => {
      const { data } = await api.get(BASE, { params: p });
      return data as { data: CashHandover[]; total: number };
    },
  });
}

export function useHandoverRecipients(search: string) {
  return useQuery({
    queryKey: [...KEY, 'recipients', search],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await api.get(`${BASE}/recipients`, { params: { search } });
      return data.data as { userKey: number; name: string }[];
    },
  });
}

export function useCreateHandover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CreateHandoverPayload) => {
      const { data } = await api.post(BASE, payload);
      return data.data as CashHandover;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useCancelHandover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      await api.post(`${BASE}/${id}/cancel`, { reason });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

/** Opens the PDF in a new tab and starts the browser print dialog. */
export async function printCashHandoverPdf(id: string): Promise<void> {
  const printWindow = window.open('', '_blank');
  if (!printWindow) throw new Error('Allow pop-ups to print the cash handover');

  try {
    const { data } = await api.get<Blob>(`${BASE}/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    let started = false;
    const startPrint = () => {
      if (started || printWindow.closed) return;
      started = true;
      printWindow.focus();
      printWindow.print();
    };
    printWindow.addEventListener('load', startPrint, { once: true });
    printWindow.location.href = url;
    window.setTimeout(startPrint, 1500);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
