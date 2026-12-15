import dayjs from 'dayjs';
import { DateRangeFilter, DATE_FILTER_API_FORMAT, DATE_FILTER_DISPLAY_FORMAT, todayDateRange } from '@/components/common/DateRangeFilter';

export const CASHIER_API_DATE_FORMAT = DATE_FILTER_API_FORMAT;
export const CASHIER_DISPLAY_DATE_FORMAT = DATE_FILTER_DISPLAY_FORMAT;
export { todayDateRange };

interface Props {
  value: [string, string];
  onChange: (range: [string, string]) => void;
  width?: number;
}

/** Backwards-compatible Cashier adapter around the shared date filter. */
export function CashierDateRangeFilter({ value, onChange, width = 240 }: Props) {
  return (
    <DateRangeFilter
      style={{ width }}
      allowClear={false}
      value={[dayjs(value[0]), dayjs(value[1])]}
      onChange={(dates) => {
        if (!dates?.[0] || !dates?.[1]) return;
        onChange([dates[0].format(CASHIER_API_DATE_FORMAT), dates[1].format(CASHIER_API_DATE_FORMAT)]);
      }}
    />
  );
}
