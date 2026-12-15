import dayjs from 'dayjs';
import { DateRangeFilter as SharedDateRangeFilter, DATE_FILTER_API_FORMAT } from '@/components/common/DateRangeFilter';
import { API_DATE_FORMAT } from '../utils/filters.utils';

interface Props {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

export function DateRangeFilter({ from, to, onChange }: Props) {
  return (
    <SharedDateRangeFilter
      allowClear={false}
      value={[dayjs(from), dayjs(to)]}
      onChange={(dates) => {
        if (!dates?.[0] || !dates?.[1]) return;
        onChange(dates[0].format(API_DATE_FORMAT || DATE_FILTER_API_FORMAT), dates[1].format(API_DATE_FORMAT || DATE_FILTER_API_FORMAT));
      }}
    />
  );
}
