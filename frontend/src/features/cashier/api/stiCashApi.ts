import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';

export interface StiCashInvoice {
  id: number;
  stiInvoiceNo: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPersonId: number | null;
  contactPersonName: string;
  companyKey: number | null;
  commissionAmount: number;
  creditNoteAmount?: number;
  invoiceCommissionValue: number | null;
  invoiceType: string;
  approvalStatus: string;
  invoiceStatus: string;
  stiInvoicePaymentStatus: string;
  stiInvoicePaymentDate: string | null;
  paymentDate: string | null;
  createdDate: string | null;
  approveDate: string | null;
  r1: string | null;
  r2: string | null;
}

export interface StiCashGroupItem {
  itemId: number;
  invoiceId: number;
  stiInvoiceNo: string;
  originalAmount: number;
  payableAmount: number;
}
export interface StiCashGroup {
  id: number;
  groupNo: string;
  companyKey: number;
  clientId: number;
  clientName: string;
  contactPersonId: number;
  contactPersonName: string;
  invoiceCount: number;
  totalOriginalAmount: number;
  totalPayableAmount: number;
  status: 'DRAFT' | 'PAID' | 'VOID';
  paymentDate?: string | null;
  paidByName?: string | null;
  items: StiCashGroupItem[];
}

interface ApiResponse<T> { success: boolean; data: T; pagination?: { page: number; limit: number; total: number; pages: number }; }

/** Backend maximum for `limit` (StiCashEligibleInvoicesQueryDto @Max(200)). */
const STI_PAGE_SIZE = 200;
/** Safety cap: 50 pages x 200 = 10,000 rows. */
const STI_MAX_PAGES = 50;

export function useStiInvoicesForPayment(search: string, dateRange: [string, string]) {
  return useQuery({
    queryKey: ['cashier', 'all-approved-verified-sti-invoices', search, dateRange],
    staleTime: 15_000,
    queryFn: async (): Promise<StiCashInvoice[]> => {
      const baseParams: Record<string, string | number> = { limit: STI_PAGE_SIZE };
      if (search.trim()) baseParams.search = search.trim();
      if (dateRange[0]) baseParams.fromDate = dateRange[0];
      if (dateRange[1]) baseParams.toDate = dateRange[1];

      const rows: StiCashInvoice[] = [];
      let page = 1;
      let pages = 1;
      do {
        const { data } = await api.get<ApiResponse<StiCashInvoice[]>>(
          '/cashier/sti-cash/eligible-invoices',
          { params: { ...baseParams, page } },
        );
        rows.push(...(data?.data ?? []));
        pages = data?.pagination?.pages ?? 1;
        page += 1;
      } while (page <= pages && page <= STI_MAX_PAGES);

      return rows.map((row) => ({
        ...row,
        id: Number(row.id),
        salesInvoiceId: row.salesInvoiceId == null ? null : Number(row.salesInvoiceId),
        clientId: row.clientId == null ? null : Number(row.clientId),
        contactPersonId: row.contactPersonId == null ? null : Number(row.contactPersonId),
        companyKey: row.companyKey == null ? null : Number(row.companyKey),
        commissionAmount: Number(row.commissionAmount ?? 0),
        creditNoteAmount: Number(row.creditNoteAmount ?? 0),
        invoiceCommissionValue: row.invoiceCommissionValue == null ? null : Number(row.invoiceCommissionValue),
      }));
    },
  });
}

export function useStiCashierGroups() {
  return useQuery({
    queryKey: ['cashier', 'sti-cashier-groups'],
    queryFn: async (): Promise<StiCashGroup[]> => {
      const { data } = await api.get<ApiResponse<StiCashGroup[]>>('/cashier/sti-cash/groups');
      return data?.data ?? [];
    },
  });
}

export function useCreateStiCashierGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { items: Array<{ invoiceId: number; payableAmount: number }>; narration?: string }) => {
      const { data } = await api.post<ApiResponse<StiCashGroup>>('/cashier/sti-cash/groups', payload);
      return data.data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['cashier', 'sti-cashier-groups'] }),
        qc.invalidateQueries({ queryKey: ['cashier', 'all-approved-verified-sti-invoices'] }),
      ]);
    },
  });
}

export function useUpdateStiCashierGroupItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { groupId: number; itemId: number; payableAmount: number }) => {
      const { groupId, itemId, payableAmount } = payload;
      const { data } = await api.patch(`/cashier/sti-cash/groups/${groupId}/items/${itemId}`, { payableAmount });
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cashier', 'sti-cashier-groups'] }),
  });
}

export function useMarkStiCashierGroupPaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: number) => {
      const { data } = await api.post(`/cashier/sti-cash/groups/${groupId}/mark-paid`);
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['cashier', 'sti-cashier-groups'] }),
        qc.invalidateQueries({ queryKey: ['cashier', 'all-approved-verified-sti-invoices'] }),
      ]);
    },
  });
}