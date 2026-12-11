import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, ReloadOutlined, SyncOutlined, WarningOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { fetchFailedPostings, syncPurchaseInvoice, syncSalesInvoice } from '../api/accountingPostingApi';
import type { FailedPosting, ReferenceType } from '../types/posting.types';

const { Text } = Typography;

interface FailedPostingTableProps {
  onViewDetails: (referenceId: number, type: ReferenceType) => void;
  refreshTrigger?: number;
}

const FailedPostingTable: React.FC<FailedPostingTableProps> = ({
  onViewDetails,
  refreshTrigger,
}) => {
  const [records, setRecords] = useState<FailedPosting[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 20 });
  const [retryingId, setRetryingId] = useState<number | null>(null);

  const fetchData = useCallback(
    async (page = pagination.current, pageSize = pagination.pageSize) => {
      setLoading(true);
      try {
        const data = await fetchFailedPostings({
          skip: (page - 1) * pageSize,
          limit: pageSize,
        });
        setRecords(data.data ?? []);
        setTotal(data.total ?? 0);
      } catch {
        message.error('Failed to load failed postings');
      } finally {
        setLoading(false);
      }
    },
    [pagination.current, pagination.pageSize],
  );

  useEffect(() => {
    fetchData(pagination.current, pagination.pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagination.current, pagination.pageSize, refreshTrigger]);

  const handleRetry = async (row: FailedPosting) => {
    setRetryingId(row.posting_id);
    try {
      const fn =
        row.reference_type === 'PURCHASE' ? syncPurchaseInvoice : syncSalesInvoice;
      const result = await fn(row.posting_id);
      if (result.status === 'SUCCESS') {
        message.success(`Retry succeeded — Voucher: ${result.voucherNumber}`);
      } else {
        message.warning(result.message ?? 'Retry did not succeed');
      }
      fetchData(pagination.current, pagination.pageSize);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Retry failed');
    } finally {
      setRetryingId(null);
    }
  };

  const columns: ColumnsType<FailedPosting> = [
    {
      title: 'Reference No',
      dataIndex: 'reference_no',
      key: 'reference_no',
      width: 160,
      render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Type',
      dataIndex: 'reference_type',
      key: 'reference_type',
      width: 110,
      render: (v: ReferenceType) => (
        <Tag color={v === 'PURCHASE' ? 'blue' : 'purple'} style={{ fontWeight: 600 }}>
          {v}
        </Tag>
      ),
    },
    {
      title: 'Failure Reason',
      dataIndex: 'failure_reason',
      key: 'failure_reason',
      render: (v: string) => (
        <Space>
          <WarningOutlined style={{ color: '#cf1322' }} />
          <Text type="danger" style={{ fontSize: 12 }}>
            {v}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Attempts',
      dataIndex: 'attempts',
      key: 'attempts',
      width: 90,
      align: 'center',
      render: (v: number) => (
        <Tag
          color={v >= 3 ? 'error' : v === 2 ? 'warning' : 'default'}
          style={{ fontFamily: 'monospace', fontWeight: 700 }}
        >
          {v}×
        </Tag>
      ),
    },
    {
      title: 'Last Attempt',
      dataIndex: 'last_attempt',
      key: 'last_attempt',
      width: 160,
      render: (v: string) => (
        <Text type="secondary">
          {v ? dayjs(v).format('DD/MM/YYYY HH:mm:ss') : '—'}
        </Text>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      fixed: 'right',
      width: 170,
      render: (_: any, row: FailedPosting) => (
        <Space size={4}>
          <Tooltip title="View Details">
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => onViewDetails(row.posting_id, row.reference_type)}
            >
              Details
            </Button>
          </Tooltip>
          <Button
            size="small"
            type="primary"
            danger
            icon={<SyncOutlined />}
            loading={retryingId === row.posting_id}
            onClick={() => handleRetry(row)}
          >
            Retry
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {total > 0 && (
        <Alert
          type="error"
          showIcon
          message={`${total} posting${total > 1 ? 's' : ''} failed and require attention. Use Retry to re-attempt individual postings, or Run Full Posting from the header to reprocess all.`}
        />
      )}

      <div
        style={{
          background: '#fff',
          border: '1px solid #f0f0f0',
          borderRadius: 6,
          padding: '10px 14px',
        }}
      >
        <Space>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => fetchData(pagination.current, pagination.pageSize)}
          >
            Refresh
          </Button>
        </Space>
      </div>

      <Card size="small" bodyStyle={{ padding: 0 }}>
        <Table<FailedPosting>
          columns={columns}
          dataSource={records}
          rowKey="posting_id"
          loading={loading}
          size="small"
          scroll={{ x: 'max-content' }}
          rowClassName={() => 'failed-posting-row'}
          pagination={{
            current: pagination.current,
            pageSize: pagination.pageSize,
            total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (page, pageSize) =>
              setPagination({ current: page, pageSize: pageSize ?? 20 }),
            showTotal: (t) => `${t} failed records`,
          }}
        />
      </Card>
    </div>
  );
};

export default FailedPostingTable;