export interface DateOnlyParts {
  year: number;
  month: number;
  day: number;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateOnly(value: string): DateOnlyParts {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) {
    throw new RangeError(`Invalid date-only value "${value}". Expected YYYY-MM-DD.`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > monthLengths[month - 1]) {
    throw new RangeError(`Invalid calendar date "${value}".`);
  }

  return { year, month, day };
}

export function formatDateOnly(value: string): string {
  parseDateOnly(value);
  return value;
}

export function dateOnlyAtUtcNoon(value: string): Date {
  formatDateOnly(value);
  return new Date(`${value}T12:00:00.000Z`);
}

export function formatDatabaseDateOnly(
  value: Date | string | null | undefined,
): string | null {
  if (value == null || value === '') return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new RangeError('Database returned an invalid DATE value.');
    }

    return formatDateOnly(
      `${String(value.getFullYear()).padStart(4, '0')}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`,
    );
  }

  const dateOnly = value.slice(0, 10);
  if (value.length !== 10 && !/^\d{4}-\d{2}-\d{2}[ T]/.test(value)) {
    throw new RangeError(`Unexpected database DATE value "${value}".`);
  }
  return formatDateOnly(dateOnly);
}

export function addDaysToDateOnly(value: string, days: number): string {
  const { year, month, day } = parseDateOnly(value);
  if (!Number.isInteger(days)) {
    throw new RangeError('Date-only day adjustment must be an integer.');
  }

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day + days);

  const yyyy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return formatDateOnly(`${yyyy}-${mm}-${dd}`);
}
