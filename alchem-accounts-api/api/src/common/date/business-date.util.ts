export const DEFAULT_BUSINESS_TIMEZONE = 'Africa/Bujumbura';

export function getBusinessTimezone(): string {
  const timezone =
    process.env.APP_TIMEZONE?.trim() ||
    process.env.CASHIER_TIMEZONE?.trim() ||
    DEFAULT_BUSINESS_TIMEZONE;

  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new RangeError(`Invalid business timezone "${timezone}".`);
  }

  return timezone;
}

export function getBusinessToday(
  now: Date = new Date(),
  timezone: string = getBusinessTimezone(),
): string {
  if (Number.isNaN(now.getTime())) {
    throw new RangeError('Cannot derive a business date from an invalid timestamp.');
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatBusinessDateTime(
  value: Date | string,
  timezone: string = getBusinessTimezone(),
): string {
  const date =
    value instanceof Date
      ? value
      : /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
        ? new Date(value)
        : null;

  if (!date || Number.isNaN(date.getTime())) {
    throw new RangeError('A valid timestamp with an explicit timezone is required.');
  }

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}
