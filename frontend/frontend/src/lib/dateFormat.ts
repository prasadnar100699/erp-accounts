// frontend/src/lib/dateFormat.ts
// One date format for the AP / Purchase screens: "13 Aug 2026".
// Date-only strings (YYYY-MM-DD) are parsed as plain calendar dates so they never shift by timezone.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.slice(0, 10));
    if (m && (value.length === 10 || value[10] === 'T' || value[10] === ' ')) {
      // Date-only, or ISO datetime: use the calendar part for date-only, Date for datetime
      if (value.length === 10) return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
    }
  }
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '—';
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Today as YYYY-MM-DD in local time (for <input type="date"> max/defaults). */
export function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}