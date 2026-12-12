// Shared date and time formatting for business dates and actual timestamps.
export const DISPLAY_DATE_FORMAT = 'DD/MM/YYYY';
export const DISPLAY_TIME_FORMAT = 'HH:mm:ss';
export const DISPLAY_DATE_TIME_FORMAT = 'DD/MM/YYYY HH:mm:ss';
export const API_DATE_FORMAT = 'YYYY-MM-DD';
export const DEFAULT_BUSINESS_TIMEZONE = 'Africa/Bujumbura';

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WALL_CLOCK_PATTERN =
  /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;
const pad = (value: number | string) => String(value).padStart(2, '0');

export function getBusinessTimezone(): string {
  return import.meta.env.VITE_APP_TIMEZONE?.trim() || DEFAULT_BUSINESS_TIMEZONE;
}

function validDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1000 && month >= 1 && month <= 12 && day >= 1 && day <= monthLengths[month - 1];
}

function wallClockParts(value: string) {
  const match = WALL_CLOCK_PATTERN.exec(value);
  if (!match || !validDateOnly(match[1])) return null;
  const hour = Number(match[2] ?? 0);
  const minute = Number(match[3] ?? 0);
  const second = Number(match[4] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const [year, month, day] = match[1].split('-');
  return {
    year,
    month,
    day,
    hour: pad(hour),
    minute: pad(minute),
    second: pad(second),
  };
}

function businessParts(value: Date) {
  return Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: getBusinessTimezone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(value)
      .map(({ type, value: part }) => [type, part]),
  );
}

function formatWallDate(parts: ReturnType<typeof wallClockParts>): string {
  return `${parts!.day}/${parts!.month}/${parts!.year}`;
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  return validDateOnly(value)
    ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
    : '—';
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const wall = wallClockParts(value);
    if (wall) return formatWallDate(wall);
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = businessParts(date);
  return `${parts.day}/${parts.month}/${parts.year}`;
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const wall = wallClockParts(value);
    if (wall) return `${wall.hour}:${wall.minute}:${wall.second}`;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = businessParts(date);
  return `${parts.hour}:${parts.minute}:${parts.second}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const wall = wallClockParts(value);
    if (wall) {
      return `${formatWallDate(wall)} ${wall.hour}:${wall.minute}:${wall.second}`;
    }
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = businessParts(date);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function formatDateTimeUtc(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

export function todayYmd(now: Date = new Date()): string {
  if (Number.isNaN(now.getTime())) throw new RangeError('Cannot derive a date from an invalid timestamp.');
  const parts = businessParts(now);
  return `${parts.year}-${parts.month}-${parts.day}`;
}
