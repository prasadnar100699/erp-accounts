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

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPagination((prev) => ({ ...prev, current: 1 }));
  }, [dateRange, typeFilter]);

  const columns: ColumnsType<any> = [
    {
      title: 'Posting Date',
      dataIndex: 'postingDate',
      key: 'postingDate',
      width: 140,
      render: (v: string) => (
        <Text strong>{dayjs(v).format('DD-MMM-YYYY HH:mm')}</Text>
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
      render: (v: string) => postingStatusTag(v),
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
            <RangePicker
              size="small"
              format="DD-MMM-YYYY"
              value={dateRange}
              onChange={(dates) => setDateRange(dates as [dayjs.Dayjs, dayjs.Dayjs] | null)}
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
              <Button size="small" icon={<DownloadOutlined />}>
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