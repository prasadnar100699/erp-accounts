import React from 'react';
import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

const { RangePicker } = DatePicker;

export const DATE_FILTER_API_FORMAT = 'YYYY-MM-DD';
export const DATE_FILTER_DISPLAY_FORMAT = 'DD/MM/YYYY';
export const todayDateRange = (): [string, string] => {
  const today = todayYmd();
  return [today, today];
};

export type DateRangeFilterProps = React.ComponentProps<typeof RangePicker>;

/** Shared date-range filter used across modules. 'This year' is year-to-date,
 * and shared presets override page-level presets for consistent behavior. */
export function DateRangeFilter(props: DateRangeFilterProps) {
  const today = dayjs(todayYmd());
  const lastMonth = today.subtract(1, 'month');
  return (
    <RangePicker
      size="small"
      style={{ width: 240, ...props.style }}
      format={DATE_FILTER_DISPLAY_FORMAT}
      allowClear={false}
      placeholder={[DATE_FILTER_DISPLAY_FORMAT, DATE_FILTER_DISPLAY_FORMAT]}
      {...props}
      presets={[
        { label: 'Today', value: [today, today] },
        { label: 'Yesterday', value: [today.subtract(1, 'day'), today.subtract(1, 'day')] },
        { label: 'Last 7 days', value: [today.subtract(6, 'day'), today] },
        { label: 'Last 30 days', value: [today.subtract(29, 'day'), today] },
        { label: 'This month', value: [today.startOf('month'), today.endOf('month')] },
        { label: 'Last month', value: [lastMonth.startOf('month'), lastMonth.endOf('month')] },
        { label: 'This year', value: [today.startOf('year'), today] },
      ]}
    />
  );
}
