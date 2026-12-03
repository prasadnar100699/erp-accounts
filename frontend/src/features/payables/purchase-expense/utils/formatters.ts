import dayjs from 'dayjs';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';
import { DISPLAY_DATE_FORMAT } from './filters.utils';

/** DD/MM/YYYY everywhere: tables, drawers and CSV export. */
export function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  const date = dayjs(val);
  return date.isValid() ? date.format(DISPLAY_DATE_FORMAT) : val;
}

export function formatAmount(
  val: string | number | null | undefined,
  currencyCode?: string | null,
): string {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : formatCurrencyFromMaster(n, { currencyCode });
}
