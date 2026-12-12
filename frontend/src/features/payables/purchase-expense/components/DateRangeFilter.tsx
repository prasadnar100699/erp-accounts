import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { API_DATE_FORMAT, DISPLAY_DATE_FORMAT } from '../utils/filters.utils';

const { RangePicker } = DatePicker;

interface Props {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

/** Mandatory date range (cannot be cleared), shown as DD/MM/YYYY. */
export function DateRangeFilter({ from, to, onChange }: Props) {
  const today = dayjs(todayYmd());
  const lastMonth = today.subtract(1, 'month');

  return (
    <RangePicker
      size="small"
      style={{ width: 240 }}
      format={DISPLAY_DATE_FORMAT}
      placeholder={[DISPLAY_DATE_FORMAT, DISPLAY_DATE_FORMAT]}
      allowClear={false}
      value={[dayjs(from), dayjs(to)]}
      presets={[
        { label: 'Today', value: [today, today] },
        {
          label: 'Yesterday',
          value: [today.subtract(1, 'day'), today.subtract(1, 'day')],
        },
        { label: 'Last 7 days', value: [today.subtract(6, 'day'), today] },
        { label: 'Last 30 days', value: [today.subtract(29, 'day'), today] },
        { label: 'This month', value: [today.startOf('month'), today.endOf('month')] },
        {
          label: 'Last month',
          value: [lastMonth.startOf('month'), lastMonth.endOf('month')],
        },
        { label: 'This year', value: [today.startOf('year'), today.endOf('year')] },
      ]}
      onChange={(dates) => {
        if (!dates?.[0] || !dates?.[1]) return;
        onChange(
          dates[0].format(API_DATE_FORMAT),
          dates[1].format(API_DATE_FORMAT),
        );
      }}
    />
  );
}
