import { DateRangeFilter } from '../../../components/common/DateRangeFilter';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  Col,
  DatePicker,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DownloadOutlined, EyeOutlined, FileTextOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { fetchPostingHistory } from '../api/accountingPostingApi';
import { exportToCsv, postingStatusTag } from '../utils/postingUtils';
import type { PostingHistoryRecord, ReferenceType } from '../types/posting.types';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const { Option } = Select;

interface PostingHistoryTableProps {
  onViewDetails: (referenceId: number, type: ReferenceType) => void;
  refreshTrigger?: number;
}

const PostingHistoryTable: React.FC<PostingHistoryTableProps> = ({
  onViewDetails,
  refreshTrigger,
}) => {
  const [records, setRecords] = useState<PostingHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(
    () => [dayjs(todayYmd()), dayjs(todayYmd())],
  );
  const [typeFilter, setTypeFilter] = useState<string | undefined>();

  const fetchData = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const response = await fetchPostingHistory({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
          date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
          referenceType: typeFilter,           // ← Match backend field
        });

        // API returns { success, total, skip, limit, rows }
        setRecords(response.rows ?? []);
        setTotal(response.total ?? 0);
      } catch (err) {
        console.error(err);
        message.error('Failed to load posting history');
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize, dateRange, typeFilter],
  );

  // Fetch whenever pagination changes or a manual refresh is triggered.
  useEffect(() => {
    fetchData(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize, refreshTrigger]);

  // Fix: "Verify filter by date range — Records within selected date range
  // are not displayed" (also affected Reference Type filter). This effect
  // previously only reset `pagination.current` to 1 and relied on the effect
  // above to notice that state change and refetch. If the user was already
  // on page 1, `setPagination` was a no-op, React skipped the re-render, and
  // the effect above never re-ran — so date range / type filter changes were
  // silently ignored. Now we explicitly refetch page 1 with the new filters.
  useEffect(() => {
    fetchData(1, pagination.pageSize);
    setPagination((prev) => (prev.current === 1 ? prev : { ...prev, current: 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange, typeFilter]);

  // Fix: "Verify Invalid date range — Set End Date earlier than Start Date"
  // was previously accepted with no validation.
  const handleRangeChange = (dates: any) => {
    const range = dates as [dayjs.Dayjs, dayjs.Dayjs] | null;

    if (range && range[0] && range[1] && range[1].isBefore(range[0], 'day')) {
      message.error('End date cannot be earlier than start date');
      return;
    }

    setDateRange(range);
  };

  // Fix: "Verify Export data — Not working". Button previously had no
  // onClick handler at all.
  const handleExport = () => {
    if (records.length === 0) {
      message.info('No records to export');
      return;
    }
    exportToCsv('posting-history', records, [
      { header: 'Posting Date', accessor: (r) => dayjs(r.postingDate).format('DD/MM/YYYY HH:mm:ss') },
      { header: 'Reference Type', accessor: (r) => r.referenceType },
      { header: 'Reference No', accessor: (r) => r.referenceNumber ?? '' },
      { header: 'Voucher Number', accessor: (r) => r.voucherNumber ?? '' },
      { header: 'Journal ID', accessor: (r) => r.journalId },
      { header: 'Posted By', accessor: (r) => r.postedBy ?? '' },
      { header: 'Status', accessor: (r) => r.status },
      { header: 'Balanced', accessor: (r) => (r.balanced ? 'Balanced' : 'Unbalanced') },
    ]);
  };

  const columns: ColumnsType<PostingHistoryRecord> = [
    {
      title: 'Posting Date',
      dataIndex: 'postingDate',
      key: 'postingDate',
      width: 140,
      render: (v: string) => (
        <Text strong>{dayjs(v).format('DD/MM/YYYY HH:mm:ss')}</Text>
      ),
      sorter: true,
    },
    {
      title: 'Reference Type',
      dataIndex: 'referenceType',
      key: 'referenceType',
      width: 140,
      render: (v: string) => (
        <Tag color={v?.includes('PURCHASE') ? 'blue' : 'purple'} style={{ fontWeight: 600 }}>
          {v}
        </Tag>
      ),
    },
    {
      title: 'Reference No',
      dataIndex: 'referenceNumber',
      key: 'referenceNumber',
      width: 160,
      render: (v: string) => <Text code>{v || '—'}</Text>,
    },
    {
      title: 'Voucher Number',
      dataIndex: 'voucherNumber',
      key: 'voucherNumber',
      width: 160,
      render: (v: string) => (v ? <Text code style={{ color: '#1677ff' }}>{v}</Text> : '—'),
    },
    {
      title: 'Journal ID',
      dataIndex: 'journalId',
      key: 'journalId',
      width: 100,
      render: (v: number) => <Text code>#{v}</Text>,
    },
    {
      title: 'Posted By',
      dataIndex: 'postedBy',
      key: 'postedBy',
      width: 120,
      render: (v: any) => v || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (v: string) => postingStatusTag(v as any),
    },
    {
      title: 'Balanced',
      dataIndex: 'balanced',
      key: 'balanced',
      width: 90,
      render: (balanced: boolean) => (
        <Tag color={balanced ? 'success' : 'error'}>
          {balanced ? 'Balanced' : 'Unbalanced'}
        </Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      width: 140,
      render: (_: any, row: any) => (
        <Space size={4}>
          <Tooltip title="View Posting Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => onViewDetails(row.journalId, row.referenceType as ReferenceType)}
            >
              View
            </Button>
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Toolbar */}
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
            <Select
              placeholder="Reference Type"
              value={typeFilter}
              onChange={setTypeFilter}
              allowClear
              style={{ width: 180 }}
              size="small"
            >
              <Option value="PURCHASE_INVOICE">Purchase Invoice</Option>
              <Option value="SALES">Sales</Option>
              <Option value="CUSTOMER_PAYMENT">Customer Payment</Option>
            </Select>
          </Col>
          <Col>
            <DateRangeFilter
              size="small"
              format="DD/MM/YYYY"
              value={dateRange}
              onChange={handleRangeChange}
              style={{ width: 260 }}
            />
          </Col>
          <Col style={{ marginLeft: 'auto' }}>
            <Space>
              <Button
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => fetchData(pagination.current, pagination.pageSize)}
              >
                Refresh
              </Button>
              <Button size="small" icon={<DownloadOutlined />} onClick={handleExport}>
                Export
              </Button>
            </Space>
          </Col>
        </Row>
      </div>

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table
          columns={columns}
          dataSource={records}
          rowKey="journalId"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) => setPagination({ current: page, pageSize: pageSize ?? 20 }),
            showTotal: (t) => `${t} records`,
          }}
        />
      </Card>
    </div>
  );
};

export default PostingHistoryTable;