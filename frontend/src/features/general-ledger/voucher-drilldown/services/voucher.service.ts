import api from '@/lib/api';
import { VoucherDetails } from '../types/voucher';

// Simple in-memory cache — "recent vouchers" per session.
const voucherCache = new Map<number, VoucherDetails>();

export const voucherService = {
  async getVoucherDetails(
    journalId: number,
    opts: { forceRefresh?: boolean } = {},
  ): Promise<VoucherDetails> {
    if (!opts.forceRefresh && voucherCache.has(journalId)) {
      return voucherCache.get(journalId)!;
    }
    const { data } = await api.get<VoucherDetails>(
      `/general-ledger/voucher/${journalId}`,
    );
    voucherCache.set(journalId, data);
    return data;
  },

  clearCache(journalId?: number) {
    if (journalId !== undefined) voucherCache.delete(journalId);
    else voucherCache.clear();
  },
};