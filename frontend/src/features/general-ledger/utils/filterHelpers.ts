// frontend/src/features/general-ledger/utils/filterHelpers.ts
import type { FilterState } from '../types';
import { DEFAULT_FILTERS } from '../constants';

/**
 * Every one of these maps straight onto GeneralLedgerQueryDto — the backend
 * does ALL filtering now. Nothing here is applied client-side.
 */
export function toApiParams(
  filters: FilterState,
  fiscalPeriodId?: number,
): Record<string, unknown> {
  const params: Record<string, unknown> = {
    from: filters.from,
    to: filters.to,
  };

  const hasDateRange = !!(filters.from || filters.to);
  if (!hasDateRange) params.period = filters.period || 'current_fiscal';
  if (fiscalPeriodId) params.fiscal_period_id = fiscalPeriodId;

  if (filters.voucherTypes.length > 0) params.voucherTypes = filters.voucherTypes;
  if (filters.search) params.search = filters.search;
  if (filters.narration) params.narration = filters.narration;
  if (filters.invoice) params.invoice = filters.invoice;
  if (filters.minAmount != null) params.min_amount = filters.minAmount;
  if (filters.maxAmount != null) params.max_amount = filters.maxAmount;
  if (filters.currency) params.currency = filters.currency;
  if (filters.foreignOnly) params.foreign_only = true;
  if (filters.voucherNoFrom) params.voucher_no_from = filters.voucherNoFrom;
  if (filters.voucherNoTo) params.voucher_no_to = filters.voucherNoTo;
  if (filters.entrySide && filters.entrySide !== 'ALL') params.entry_side = filters.entrySide;
  if (filters.excludeZero) params.exclude_zero = true;
  if (filters.sortOrder && filters.sortOrder !== 'ASC') params.sort_order = filters.sortOrder;

  return params;
}

/** Count of filters beyond the plain date range — drives the "N filters" badge. */
export function countActiveFilters(filters: FilterState): number {
  let n = 0;
  if (filters.voucherTypes.length > 0) n++;
  if (filters.search) n++;
  if (filters.narration) n++;
  if (filters.invoice) n++;
  if (filters.minAmount != null) n++;
  if (filters.maxAmount != null) n++;
  if (filters.currency) n++;
  if (filters.foreignOnly) n++;
  if (filters.voucherNoFrom || filters.voucherNoTo) n++;
  if (filters.entrySide !== 'ALL') n++;
  if (filters.excludeZero) n++;
  return n;
}

export function isDefaultFilters(filters: FilterState): boolean {
  return JSON.stringify(filters) === JSON.stringify(DEFAULT_FILTERS);
}
