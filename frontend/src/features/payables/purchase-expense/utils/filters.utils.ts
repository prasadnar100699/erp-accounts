import dayjs from 'dayjs';
import type { FilterQuery } from '../types/filters.types';

/** Format sent to the API. */
export const API_DATE_FORMAT = 'YYYY-MM-DD';
/** Format shown to users. */
export const DISPLAY_DATE_FORMAT = 'DD/MM/YYYY';

export const todayForApi = () => dayjs().format(API_DATE_FORMAT);

/** Drops empty and 'ALL' values so only active filters reach the backend. */
export function toFilterQuery(
  values: Record<string, string | null | undefined>,
): FilterQuery {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, (value ?? '').trim()])
      .filter(([, value]) => value !== '' && value !== 'ALL'),
  );
}

/** True when anything differs from the default view (today, no other filter). */
export function hasActiveQuery(query: FilterQuery): boolean {
  const today = todayForApi();
  return Object.entries(query).some(([key, value]) => {
    if (key === 'date_from' || key === 'date_to') return value !== today;
    if (key === 'date_field') return value !== 'dmc_date';
    return true;
  });
}

export const toOptions = (values: string[]) =>
  values.map((value) => ({ value, label: value }));
