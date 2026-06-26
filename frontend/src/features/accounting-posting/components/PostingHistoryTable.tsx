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
import { fetchPostingHistory } from '../api/accountingPostingApi';
import { postingStatusTag } from '../utils/postingUtils';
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
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | undefined>();

  const fetchData = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const data = await fetchPostingHistory({
          skip: (page - 1) * pageSize,
          limit: pageSize,
          date_from: dateRange?.[0]?.format('YYYY-MM-DD'),
          date_to: dateRange?.[1]?.format('YYYY-MM-DD'),
          reference_type: typeFilter,
        });
        setRecords(data.data ?? []);
        setTotal(data.total ?? 0);
      } catch {
        message.error('Failed to load posting history');
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize, dateRange, typeFilter],
  );

  useEffect(() => {
    fetchData(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize, refreshTrigger]);

  useEffect(() => {
    setPagination((p) => ({ ...p, current: 1 }));
  }, [dateRange, typeFilter]);

  const columns: ColumnsType<PostingHistoryRecord> = [
    {
      title: 'Posting Date',
      dataIndex: 'posting_date',
      key: 'posting_date',
      width: 140,
      sorter: (a, b) => dayjs(a.posting_date).unix() - dayjs(b.posting_date).unix(),
      render: (v: string) => <Text strong>{dayjs(v).format('DD-MMM-YYYY')}</Text>,
    },
    {
      title: 'Reference Type',
      dataIndex: 'reference_type',
      key: 'reference_type',
      width: 130,
      render: (v: ReferenceType) => (
        <Tag color={v === 'PURCHASE' ? 'blue' : 'purple'} style={{ fontWeight: 600 }}>
          {v}
        </Tag>
      ),
    },
    {
      title: 'Reference No',
      dataIndex: 'reference_no',
      key: 'reference_no',
      width: 160,
      render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Voucher Number',
      dataIndex: 'voucher_number',
      key: 'voucher_number',
      width: 160,
      render: (v: string) =>
        v ? (
          <Text code style={{ color: '#1677ff' }}>{v}</Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Journal Number',
      dataIndex: 'journal_number',
      key: 'journal_number',
      width: 160,
      render: (v: string) =>
        v ? <Text code>{v}</Text> : <Text type="secondary">—</Text>,
    },
    {
      title: 'Posted By',
      dataIndex: 'posted_by',
      key: 'posted_by',
      width: 130,
      render: (v: string) => <Text type="secondary">{v}</Text>,
    },
    {
      title: 'Duration',
      dataIndex: 'duration_ms',
      key: 'duration_ms',
      width: 100,
      align: 'right',
      render: (v: number) =>
        v != null ? (
          <Text type="secondary" style={{ fontFamily: 'monospace' }}>
            {v < 1000 ? `${v}ms` : `${(v / 1000).toFixed(2)}s`}
          </Text>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (v: any) => postingStatusTag(v),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      width: 160,
      render: (_: any, row: PostingHistoryRecord) => (
        <Space size={4}>
          <Tooltip title="View Posting Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => onViewDetails(row.posting_id, row.reference_type)}
            >
              View Posting
            </Button>
          </Tooltip>
          <Tooltip title="View Voucher">
            <Button size="small" icon={<FileTextOutlined />} />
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
              style={{ width: 160 }}
              size="small"
            >
              <Option value="PURCHASE">Purchase</Option>
              <Option value="SALES">Sales</Option>
            </Select>
          </Col>
          <Col>
            <RangePicker
              size="small"
              format="DD-MMM-YYYY"
              value={dateRange}
              onChange={(dates) =>
                setDateRange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)
              }
              style={{ width: 240 }}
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
              <Button size="small" icon={<DownloadOutlined />}>
                Export
              </Button>
            </Space>
          </Col>
        </Row>
      </div>

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<PostingHistoryRecord>
          columns={columns}
          dataSource={records}
          rowKey="posting_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) =>
              setPagination({ current: page, pageSize: pageSize ?? 20 }),
            showTotal: (t) => `${t} records`,
          }}
        />
      </Card>
    </div>
  );
};

export default PostingHistoryTable;