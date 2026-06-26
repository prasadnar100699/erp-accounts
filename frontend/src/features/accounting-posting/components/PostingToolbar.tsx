import React from 'react';
import { Button, Col, DatePicker, Input, Row, Select, Space } from 'antd';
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
  statusFilter?: string;
  onStatusFilterChange: (v: string | undefined) => void;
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
}) => (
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
      <Col>
        <Select
          placeholder="Status"
          value={statusFilter}
          onChange={onStatusFilterChange}
          allowClear
          style={{ width: 120 }}
          size="small"
        >
          {statusOptions.map((s) => (
            <Option key={s.value} value={s.value}>
              {s.label}
            </Option>
          ))}
        </Select>
      </Col>
      <Col>
        <RangePicker
          size="small"
          format="DD-MMM-YYYY"
          value={dateRange}
          onChange={(dates) =>
            onDateRangeChange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)
          }
          style={{ width: 240 }}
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

export default PostingToolbar;