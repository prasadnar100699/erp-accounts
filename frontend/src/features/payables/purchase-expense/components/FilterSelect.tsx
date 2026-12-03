import { Select } from 'antd';
import type { SelectOption } from '../types/filters.types';

interface Props {
  value: string;
  /** Label of the "no filter" choice, e.g. "All Banks". */
  allLabel: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  width?: number;
}

export function FilterSelect({
  value,
  allLabel,
  options,
  onChange,
  width = 150,
}: Props) {
  return (
    <Select
      size="small"
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      style={{ width }}
      value={value}
      onChange={onChange}
      options={[{ value: 'ALL', label: allLabel }, ...options]}
    />
  );
}
