// src/modules/accounting/payables/utils/filter.util.ts
import { BadRequestException } from '@nestjs/common';

/** MySQL bit(1) can arrive as a Buffer, and !!Buffer([0]) is true. */
export function toBit(value: unknown): boolean {
  if (Buffer.isBuffer(value)) return value[0] === 1;
  return value === true || Number(value) === 1;
}

/** Wraps a search term for LIKE, treating %, _ and \\ as normal characters. */
export function toLike(value: string): string {
  return `%${value.trim().replace(/[\\%_]/g, '\\$&')}%`;
}

export function assertDateRange(from?: string, to?: string): void {
  if (from && to && from > to) {
    throw new BadRequestException('date_from cannot be after date_to');
  }
}

/**
 * Appends an inclusive date range condition. `column` must be a trusted
 * constant, never user input.
 */
export function dateRangeSql(
  column: string,
  from: string | undefined,
  to: string | undefined,
  params: any[],
): string {
  let sql = '';
  if (from) {
    sql += ` AND ${column} >= ?`;
    params.push(from);
  }
  if (to) {
    sql += ` AND ${column} < DATE_ADD(?, INTERVAL 1 DAY)`;
    params.push(to);
  }
  return sql;
}
