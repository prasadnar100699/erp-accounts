import { addDaysToDateOnly, formatDateOnly, parseDateOnly } from './date-only.util';
import { formatBusinessDateTime, getBusinessToday } from './business-date.util';

describe('date-only utilities', () => {
  it('preserves valid date-only strings without converting them to timestamps', () => {
    expect(formatDateOnly('2026-12-11')).toBe('2026-12-11');
    expect(parseDateOnly('2026-12-11')).toEqual({ year: 2026, month: 12, day: 11 });
  });

  it('validates leap days and rejects invalid calendar dates', () => {
    expect(formatDateOnly('2028-02-29')).toBe('2028-02-29');
    expect(() => parseDateOnly('2026-02-29')).toThrow(RangeError);
    expect(() => parseDateOnly('2026-12-11T00:00:00Z')).toThrow(RangeError);
  });

  it('adds days across month and year boundaries without local timezone arithmetic', () => {
    expect(addDaysToDateOnly('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateOnly('2027-01-01', -1)).toBe('2026-12-31');
  });
});

describe('business timezone utilities', () => {
  it('calculates the business date at a timezone boundary', () => {
    expect(getBusinessToday(new Date('2026-12-11T22:30:00.000Z'), 'Africa/Bujumbura'))
      .toBe('2026-12-12');
    expect(getBusinessToday(new Date('2026-12-11T22:30:00.000Z'), 'America/Los_Angeles'))
      .toBe('2026-12-11');
  });

  it('formats an actual instant in the requested business timezone', () => {
    expect(formatBusinessDateTime('2026-12-11T22:30:00.000Z', 'Africa/Bujumbura'))
      .toBe('12/12/2026, 00:30:00');
    expect(() => formatBusinessDateTime('2026-12-11 22:30:00', 'Africa/Bujumbura'))
      .toThrow(RangeError);
  });
});
