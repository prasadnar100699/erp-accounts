// src/modules/accounting/ar/utils/aging.util.ts
export type AgingBucket = 'not_due' | '0-30' | '31-60' | '61-90' | '90+';

/**
 * client_master.credit_period is a free-text varchar (e.g. "30", "30 Days",
 * ""). Extract the first number, default to 30 if nothing parses.
 * Mirrors the parsing already used in ARCustomerRepository.getCustomerDetail.
 */
export function parseCreditDays(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 30;
  const match = String(raw).match(/\d+/);
  return match ? parseInt(match[0], 10) : 30;
}

export function getAgingBucket(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return 'not_due';
  if (daysOverdue <= 30) return '0-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}