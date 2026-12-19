import { Tag } from 'antd';
import type { PostingStatus } from '../types/posting.types';

export const postingStatusTag = (status: PostingStatus) => {
  const map: Record<PostingStatus, { color: string; label: string }> = {
    PENDING: { color: 'orange', label: 'Pending' },
    POSTING: { color: 'processing', label: 'Posting…' },
    POSTED: { color: 'success', label: 'Posted' },
    FAILED: { color: 'error', label: 'Failed' },
    SKIPPED: { color: 'default', label: 'Skipped' },
    ALREADY_POSTED: { color: 'cyan', label: 'Already Posted' },
  };

  const cfg = map[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};

// ─── CSV Export ────────────────────────────────────────────────────────────
//
// Fixes: "Verify Export data" — Export buttons across the Posting Center had
// no onClick handler at all. This is a pure client-side CSV export (no
// backend export endpoint exists yet), wired into each table's toolbar.

/**
 * Escapes a single CSV cell: wraps in quotes and doubles internal quotes
 * whenever the value contains a comma, quote, or newline.
 */
function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface CsvColumn<T> {
  header: string;
  accessor: (row: T) => unknown;
}

/**
 * Builds a CSV string from rows + column definitions and triggers a browser
 * download via a temporary anchor element.
 */
export function exportToCsv<T>(filename: string, rows: T[], columns: CsvColumn<T>[]): void {
  const headerLine = columns.map((c) => csvEscape(c.header)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((c) => csvEscape(c.accessor(row))).join(','),
  );
  const csvContent = [headerLine, ...dataLines].join('\r\n');

  // UTF-8 BOM so Excel renders non-ASCII characters (e.g. currency symbols) correctly
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
/** Posting Centre whole-unit amount rounding (0.50 and above rounds up). */
export function roundPostingAmount(value: unknown): number {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return 0;
  const rounded = Math.floor(Math.abs(amount) + 0.5);
  return amount < 0 ? -rounded : rounded;
}
