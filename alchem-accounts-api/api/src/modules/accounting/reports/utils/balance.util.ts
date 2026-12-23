/**
 * Small numeric helpers used across the report services.
 * Mirrors the `Decimal` handling done in the Python services, but since
 * MySQL DECIMAL columns come back from `mysql2`/TypeORM as strings, every
 * raw value should be piped through `toNumber` before arithmetic.
 */

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isZero(value: number, epsilon = 0.01): boolean {
  return Math.abs(value) < epsilon;
}
