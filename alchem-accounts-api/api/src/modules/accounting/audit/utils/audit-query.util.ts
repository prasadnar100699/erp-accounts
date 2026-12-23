import { AuditFilterDto } from '../dto/audit-filter.dto';

/**
 * Small helper so every provider builds its WHERE clause the same way
 * instead of hand-rolling string concatenation seven times over.
 *
 * Mutates the `conditions` / `params` arrays that are passed in so callers
 * can freely mix these fragments with table-specific conditions.
 */
export class AuditQueryUtil {
  static dateRange(
    column: string,
    filters: AuditFilterDto,
    conditions: string[],
    params: any[],
  ): void {
    if (filters.fromDate) {
      conditions.push(`${column} >= ?`);
      params.push(filters.fromDate);
    }

    if (filters.toDate) {
      conditions.push(`${column} <= ?`);
      params.push(`${filters.toDate} 23:59:59`);
    }
  }

  static search(
    columns: string[],
    filters: AuditFilterDto,
    conditions: string[],
    params: any[],
  ): void {
    if (!filters.search || columns.length === 0) {
      return;
    }

    const likeFragments = columns.map((column) => `${column} LIKE ?`);
    conditions.push(`(${likeFragments.join(' OR ')})`);

    for (const _ of columns) {
      params.push(`%${filters.search}%`);
    }
  }

  static equals(
    column: string,
    value: string | number | undefined | null,
    conditions: string[],
    params: any[],
  ): void {
    if (value === undefined || value === null || value === '') {
      return;
    }

    conditions.push(`${column} = ?`);
    params.push(value);
  }

  static buildWhere(conditions: string[]): string {
    return conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  }
}
