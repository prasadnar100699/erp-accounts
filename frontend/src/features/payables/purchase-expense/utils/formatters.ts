import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

export function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return val;
  }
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
