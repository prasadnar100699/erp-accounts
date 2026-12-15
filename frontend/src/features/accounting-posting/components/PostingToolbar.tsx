import { DateRangeFilter } from '../../../components/common/DateRangeFilter';
import React from 'react';
import { Button, Checkbox, Col, DatePicker, Input, Row, Select, Space, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

const { RangePicker } = DatePicker;
const { Option } = Select;

interface PostingToolbarProps {
  searchInvoicePlaceholder?: string;
  searchPartyPlaceholder?: string;
  searchInvoice: string;
  onSearchInvoiceChange: (v: string) => void;
  searchParty: string;
  onSearchPartyChange: (v: string) => void;
  /** Optional — omit both to hide the Status filter */
  statusFilter?: string;
  onStatusFilterChange?: (v: string | undefined) => void;
  /** Optional — Amount Type multi-select with checkboxes */
  amountTypes?: string[];
  onAmountTypesChange?: (values: string[]) => void;
  amountTypeOptions?: { label: string; value: string }[];
  dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null;
  onDateRangeChange: (v: [dayjs.Dayjs, dayjs.Dayjs] | null) => void;
  onRefresh: () => void;
  onExport?: () => void;
  onRunPosting?: () => void;
  runPostingLabel?: string;
  runPostingLoading?: boolean;
}

const statusOptions = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'POSTED', label: 'Posted' },
  { value: 'ALREADY_POSTED', label: 'Already Posted' },
  { value: 'FAILED', label: 'Failed' },
  { value: 'SKIPPED', label: 'Skipped' },
];

const PostingToolbar: React.FC<PostingToolbarProps> = ({
  searchInvoicePlaceholder = 'Search Invoice',
  searchPartyPlaceholder = 'Search Supplier / Customer',
  searchInvoice,
  onSearchInvoiceChange,
  searchParty,
  onSearchPartyChange,
  statusFilter,
  onStatusFilterChange,
  amountTypes,
  onAmountTypesChange,
  amountTypeOptions,
  dateRange,
  onDateRangeChange,
  onRefresh,
  onExport,
  onRunPosting,
  runPostingLabel = 'Run Posting',
  runPostingLoading = false,
}) => {
  const handleRangeChange = (dates: any) => {
    const range = dates as [dayjs.Dayjs, dayjs.Dayjs] | null;

    if (!range || !range[0] || !range[1]) {
      onDateRangeChange(null);
      return;
    }

    const [from, to] = range;
    const today = dayjs(todayYmd()).startOf('day');

    if (from.isAfter(today, 'day') || to.isAfter(today, 'day')) {
      message.error('Future dates are not allowed');
      return;
    }

    if (to.isBefore(from, 'day')) {
      message.error('End date cannot be earlier than start date');
      return;
    }

    onDateRangeChange(range);
  };

  const showStatusFilter = typeof onStatusFilterChange === 'function';
  const showAmountTypeFilter =
    typeof onAmountTypesChange === 'function' && Array.isArray(amountTypeOptions) && amountTypeOptions.length > 0;

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #f0f0f0',
        borderRadius: 6,
        padding: '10px 14px',
      }}
    >
      <Row gutter={8} align="middle" wrap>
        <Col>
          <Input
            placeholder={searchInvoicePlaceholder}
            prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
            value={searchInvoice}
            onChange={(e) => onSearchInvoiceChange(e.target.value)}
            style={{ width: 160 }}
            size="small"
            allowClear
          />
        </Col>
        <Col>
          <Input
            placeholder={searchPartyPlaceholder}
            prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
            value={searchParty}
            onChange={(e) => onSearchPartyChange(e.target.value)}
            style={{ width: 175 }}
            size="small"
            allowClear
          />
        </Col>

        {showStatusFilter && (
          <Col>
            <Select
              placeholder="Status"
              value={statusFilter}
              onChange={onStatusFilterChange}
              allowClear
              style={{ width: 140 }}
              size="small"
            >
              {statusOptions.map((s) => (
                <Option key={s.value} value={s.value}>
                  {s.label}
                </Option>
              ))}
            </Select>
          </Col>
        )}

        {showAmountTypeFilter && (
          <Col>
            <Select
              mode="multiple"
              allowClear
              placeholder="Amount Type"
              value={amountTypes}
              onChange={onAmountTypesChange}
              style={{ minWidth: 180 }}
              size="small"
              maxTagCount="responsive"
              options={amountTypeOptions}
              optionRender={(option) => (
                <Checkbox
                  checked={amountTypes?.includes(String(option.value))}
                  style={{ pointerEvents: 'none' }}
                >
                  {option.label}
                </Checkbox>
              )}
            />
          </Col>
        )}

        <Col>
          <DateRangeFilter
            size="small"
            format="DD/MM/YYYY"
            value={dateRange}
            onChange={handleRangeChange}
            style={{ width: 240 }}
            disabledDate={(current) => !!current && current.isAfter(dayjs(todayYmd()), 'day')}
          />
        </Col>

        <Col style={{ marginLeft: 'auto' }}>
          <Space>
            <Button size="small" icon={<ReloadOutlined />} onClick={onRefresh}>
              Refresh
            </Button>
            {onExport && (
              <Button size="small" icon={<DownloadOutlined />} onClick={onExport}>
                Export
              </Button>
            )}
            {onRunPosting && (
              <Button
                size="small"
                type="primary"
                icon={<ThunderboltOutlined />}
                loading={runPostingLoading}
                onClick={onRunPosting}
              >
                {runPostingLabel}
              </Button>
            )}
          </Space>
        </Col>
      </Row>
    </div>
  );
};

export default PostingToolbar;