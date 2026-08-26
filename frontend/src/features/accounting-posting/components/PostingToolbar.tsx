import React from 'react';
import { Button, Col, DatePicker, Input, Row, Select, Space, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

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
    const today = dayjs().startOf('day');

    // Block future dates
    if (from.isAfter(today, 'day') || to.isAfter(today, 'day')) {
      message.error('Future dates are not allowed');
      return; // keep previous valid range
    }

    // Block End < Start
    if (to.isBefore(from, 'day')) {
      message.error('End date cannot be earlier than start date');
      return;
    }

    onDateRangeChange(range);
  };

  const showStatusFilter = typeof onStatusFilterChange === 'function';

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

        {/* Status filter — only rendered when parent provides the handler */}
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

        <Col>
          <RangePicker
            size="small"
            format="DD-MMM-YYYY"
            value={dateRange}
            onChange={handleRangeChange}
            style={{ width: 240 }}
            disabledDate={(current) => {
              // Grey out every date after today
              return !!current && current.isAfter(dayjs(), 'day');
            }}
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