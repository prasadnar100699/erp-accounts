import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useCompany } from '@/context/CompanyContext';
import type { CashVoucherRow } from '../types/cashVoucher.types';

function mapApiRow(item: any): CashVoucherRow {
  return {
    key: item.key,
    sourceType: item.sourceType,
    sourceId: Number(item.sourceId),
    direction: item.direction,
    voucherNo: item.voucherNo,
    date: item.date ?? '',
    voucherType: item.voucherType,
    department: item.department,
    amount: Number(item.amount ?? 0),
    currency: item.currency || 'BIF',
    party: item.party ?? '',
    status: item.status,
    preparedBy: item.preparedBy ?? null,
    approvedBy: item.approvedBy ?? null,
    attachmentUrl: item.attachmentUrl ?? null,
    subtotalAmount: item.subtotalAmount != null ? Number(item.subtotalAmount) : null,
    discountAmount: item.discountAmount != null ? Number(item.discountAmount) : null,
    netAmount: item.netAmount != null ? Number(item.netAmount) : null,
    taxAmount: item.taxAmount != null ? Number(item.taxAmount) : null,
    receipt: {
      id: Number(item.sourceId),
      expenseNo: item.voucherNo,
      salesInvoice: item.salesInvoiceNo ?? '',
      client: item.party ?? '',
      contactPerson: item.contactPerson ?? '',
      expenseAmount: Number(item.amount ?? 0),
      expenseType: item.sourceType,
      status: item.status === 'PAID' || item.status === 'RECEIVED' ? 'Paid' : 'Pending',
      createdDate: item.date ?? '',
      paymentDate: item.status === 'PAID' || item.status === 'RECEIVED' ? item.date : null,
      remarks: item.remarks ?? null,
      cashierName: item.preparedBy ?? null,
      receiptNo: item.receiptNo ?? null,
    },
    raw: item,
  };
}

export function useCashVouchers() {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;

  const paymentsQ = useQuery({
    queryKey: ['cashier', 'cash-payments', companyKey],
    queryFn: async () => {
      const { data } = await api.get('/cashier/cash-payments', {
        params: { companyKey, limit: 500 },
      });
      return (data.data ?? []).map(mapApiRow) as CashVoucherRow[];
    },
    staleTime: 20_000,
  });

  const receivesQ = useQuery({
    queryKey: ['cashier', 'cash-sales-receives', companyKey],
    queryFn: async () => {
      const { data } = await api.get('/cashier/cash-sales-receives', {
        params: { companyKey, limit: 500 },
      });
      return (data.data ?? []).map(mapApiRow) as CashVoucherRow[];
    },
    staleTime: 20_000,
  });

  return {
    payments: paymentsQ.data ?? [],
    receipts: receivesQ.data ?? [],
    isLoading: paymentsQ.isLoading || receivesQ.isLoading,
    isFetching: paymentsQ.isFetching || receivesQ.isFetching,
    hasError: !!(paymentsQ.error || receivesQ.error),
    refetch: () => Promise.all([paymentsQ.refetch(), receivesQ.refetch()]),
  };
}