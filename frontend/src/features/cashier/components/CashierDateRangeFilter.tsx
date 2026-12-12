import { DatePicker } from 'antd';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

const { RangePicker } = DatePicker;

export const CASHIER_API_DATE_FORMAT = 'YYYY-MM-DD';
export const CASHIER_DISPLAY_DATE_FORMAT = 'DD/MM/YYYY';

export const todayDateRange = (): [string, string] => {
  const today = todayYmd();
  return [today, today];
};

interface Props {
  value: [string, string];
  onChange: (range: [string, string]) => void;
  width?: number;
}

/** Mandatory date range (cannot be cleared), displayed as DD/MM/YYYY with quick presets. */
export function CashierDateRangeFilter({ value, onChange, width = 240 }: Props) {
  const today = dayjs(todayYmd());
  const lastMonth = today.subtract(1, 'month');

  return (
    <RangePicker
      size="small"
      style={{ width }}
      format={CASHIER_DISPLAY_DATE_FORMAT}
      placeholder={[CASHIER_DISPLAY_DATE_FORMAT, CASHIER_DISPLAY_DATE_FORMAT]}
      allowClear={false}
      value={[dayjs(value[0]), dayjs(value[1])]}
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
        onChange([
          dates[0].format(CASHIER_API_DATE_FORMAT),
          dates[1].format(CASHIER_API_DATE_FORMAT),
        ]);
      }}
    />
  );
}