import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Row,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
  Modal,
  Descriptions,
} from 'antd';
import {
  InboxOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SwapOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { roundPostingAmount } from '../utils/postingUtils';
import {
  fetchInventoryPostingQueue,
  postInventoryRecord,
  postPendingInventory,
  fetchInventoryPostingHistory,
  fetchInventoryPostingPreview,
  type InventoryPostingRow,
  type InventorySourceType,
} from '../api/inventoryPostingApi';

const { Text, Title } = Typography;

type InventoryTabKey = 'ALL' | InventorySourceType;

const SOURCE_CONFIG: Record<InventorySourceType, {
  title: string;
  singular: string;
  description: string;
  icon: React.ReactNode;
  color: string;
}> = {
  OPENING_STOCK: {
    title: 'Opening Stock',
    singular: 'opening stock entry',
    description: 'Initial inventory balances being brought into the accounting books.',
    icon: <InboxOutlined />,
    color: '#1677ff',
  },
  STOCK_ADJUSTMENT: {
    title: 'Stock Adjustments',
    singular: 'stock adjustment',
    description: 'Inventory increases, decreases, damages, losses and other approved adjustments.',
    icon: <SwapOutlined />,
    color: '#d48806',
  },
  SUPPLIER_MATERIAL_RETURN: {
    title: 'Supplier Material Returns',
    singular: 'supplier material return',
    description: 'Approved material returns to suppliers, posted against the configured accounting event.',
    icon: <RollbackOutlined />,
    color: '#722ed1',
  },
};

const SOURCE_ORDER: InventorySourceType[] = [
  'OPENING_STOCK',
  'STOCK_ADJUSTMENT',
  'SUPPLIER_MATERIAL_RETURN',
];

const statusColor = (status: string) => {
  if (status === 'POSTED') return 'success';
  if (status === 'FAILED') return 'error';
  if (status === 'BLOCKED') return 'default';
  return 'processing';
};

const InventoryPostingTable: React.FC<{ refreshTrigger?: number; onPosted?: () => void }> = ({
  refreshTrigger,
  onPosted,
}) => {
  const [rows, setRows] = useState<InventoryPostingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [historyRows, setHistoryRows] = useState<any[]>([]);
  const [postingDate, setPostingDate] = useState(dayjs(todayYmd()));
  const [activeSource, setActiveSource] = useState<InventoryTabKey>('ALL');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [queue, history] = await Promise.all([
        fetchInventoryPostingQueue(),
        fetchInventoryPostingHistory({ limit: 100 }),
      ]);
      setRows(Array.isArray(queue) ? queue : []);
      setHistoryRows(history?.rows || []);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Unable to load inventory posting queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshTrigger]);

  const sourceRows = useMemo(
    () => activeSource === 'ALL' ? rows : rows.filter((row) => row.sourceType === activeSource),
    [activeSource, rows],
  );

  const pendingRows = sourceRows.filter(
    (row) => row.postingStatus === 'PENDING' || row.postingStatus === 'FAILED',
  );
  const pendingCount = pendingRows.length;

  const counts = useMemo(() => {
    const result = {} as Record<InventorySourceType, { total: number; pending: number; posted: number; failed: number }>;
    SOURCE_ORDER.forEach((source) => {
      const items = rows.filter((row) => row.sourceType === source);
      result[source] = {
        total: items.length,
        pending: items.filter((row) => row.postingStatus === 'PENDING').length,
        posted: items.filter((row) => row.postingStatus === 'POSTED').length,
        failed: items.filter((row) => row.postingStatus === 'FAILED').length,
      };
    });
    return result;
  }, [rows]);

  const viewPreview = async (row: InventoryPostingRow) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewData(null);
    try {
      setPreviewData(await fetchInventoryPostingPreview(row.sourceType, Number(row.sourceId)));
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Unable to load inventory accounting preview');
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const postOne = async (row: InventoryPostingRow) => {
    try {
      await postInventoryRecord(row.sourceType, Number(row.sourceId), postingDate.format('YYYY-MM-DD'));
      message.success(`${row.sourceNumber || `#${row.sourceId}`} posted successfully`);
      await load();
      onPosted?.();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Posting failed');
      await load();
    }
  };

  const postBatch = async () => {
    setPosting(true);
    try {
      const sourceType = activeSource === 'ALL' ? undefined : activeSource;
      const result = await postPendingInventory(sourceType, 100, postingDate.format('YYYY-MM-DD'));
      message.success(
        `Batch completed: ${result.success || 0} posted, ${result.failed || 0} failed, ${result.remaining || 0} remaining.`,
      );
      await load();
      onPosted?.();
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Inventory batch posting failed');
    } finally {
      setPosting(false);
    }
  };

  const columns: ColumnsType<InventoryPostingRow> = useMemo(() => [
    ...(activeSource === 'ALL' ? [{
      title: 'Transaction Type',
      dataIndex: 'sourceType',
      width: 190,
      render: (value: InventorySourceType) => (
        <Tag color={SOURCE_CONFIG[value]?.color || 'default'}>
          {SOURCE_CONFIG[value]?.title || value}
        </Tag>
      ),
    }] : []),
    {
      title: 'Reference No.',
      dataIndex: 'sourceNumber',
      width: 150,
      render: (value, row) => <Text strong>{value || `#${row.sourceId}`}</Text>,
    },
    {
      title: 'Source Date',
      dataIndex: 'date',
      width: 120,
      render: (value) => value ? dayjs(value).format('DD/MM/YYYY') : '—',
    },
    { title: 'Company', dataIndex: 'companyKey', width: 100, render: (value) => value || '—' },
    {
      title: 'Transaction Narration',
      dataIndex: 'narration',
      ellipsis: { showTitle: true },
      render: (value) => value || '—',
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      align: 'right',
      width: 140,
      render: (value) => roundPostingAmount(value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
    },
    {
      title: 'Posting Status',
      dataIndex: 'postingStatus',
      width: 130,
      render: (value) => <Tag color={statusColor(value)}>{value}</Tag>,
    },
    {
      title: 'Journal Voucher',
      dataIndex: 'voucherNumber',
      width: 170,
      render: (value) => value || '—',
    },
    {
      title: 'Action',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, row) => (
        <Space size={6}>
          <Button size="small" onClick={() => viewPreview(row)}>View</Button>
          <Button
            size="small"
            type="primary"
            disabled={row.postingStatus === 'POSTED' || row.postingStatus === 'BLOCKED'}
            onClick={() => postOne(row)}
          >
            Post
          </Button>
        </Space>
      ),
    },
  ], [activeSource]);

  const makeTab = (source: InventoryTabKey, title: React.ReactNode) => ({
    key: source,
    label: title,
    children: null,
  });

  const tabItems = [
    makeTab('ALL', <Space size={6}>All Transactions <Badge count={rows.length} showZero color="#595959" /></Space>),
    ...SOURCE_ORDER.map((source) => makeTab(
      source,
      <Space size={6}>
        {SOURCE_CONFIG[source].icon}
        {SOURCE_CONFIG[source].title}
        <Badge count={counts[source].total} showZero color={SOURCE_CONFIG[source].color} />
      </Space>,
    )),
  ];

  const activeConfig = activeSource === 'ALL' ? null : SOURCE_CONFIG[activeSource];

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Row gutter={[12, 12]}>
        {SOURCE_ORDER.map((source) => {
          const item = counts[source];
          const config = SOURCE_CONFIG[source];
          return (
            <Col xs={24} sm={8} key={source}>
              <Card size="small" bodyStyle={{ padding: '12px 14px' }}>
                <Space align="start">
                  <span style={{ color: config.color, fontSize: 20, marginTop: 3 }}>{config.icon}</span>
                  <div style={{ flex: 1 }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>{config.title}</Text>
                    <Title level={4} style={{ margin: '2px 0 4px' }}>{item.total.toLocaleString()}</Title>
                    <Space size={12} wrap>
                      <Text type="secondary" style={{ fontSize: 11 }}>Pending: <Text strong>{item.pending}</Text></Text>
                      <Text type="secondary" style={{ fontSize: 11 }}>Posted: <Text strong>{item.posted}</Text></Text>
                      {item.failed > 0 && <Text type="danger" style={{ fontSize: 11 }}>Failed: {item.failed}</Text>}
                    </Space>
                  </div>
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>

      <div style={{ border: '1px solid #f0f0f0', borderRadius: 8, padding: '0 14px 14px', background: '#fff' }}>
        <Tabs
          activeKey={activeSource}
          onChange={(key) => setActiveSource(key as InventoryTabKey)}
          items={tabItems}
          size="middle"
          destroyOnHidden={false}
        />

        <Row gutter={[12, 12]} align="middle" justify="space-between" style={{ marginBottom: 12 }}>
          <Col flex="auto">
            <Space direction="vertical" size={2}>
              <Text strong style={{ fontSize: 15 }}>
                {activeConfig ? activeConfig.title : 'All Inventory Transactions'}
              </Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {activeConfig
                  ? activeConfig.description
                  : 'Combined view of opening stock, stock adjustments and supplier material returns.'}
              </Text>
            </Space>
          </Col>
          <Col>
            <Space wrap>
              <Text strong>Posting Date</Text>
              <DatePicker
                value={postingDate}
                onChange={(value) => value && setPostingDate(value)}
                format="DD/MM/YYYY"
                allowClear={false}
              />
              <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
              <Button
                type="primary"
                icon={<SyncOutlined />}
                onClick={postBatch}
                loading={posting}
                disabled={pendingCount === 0}
              >
                {activeSource === 'ALL' ? 'Post next batch' : `Post ${activeConfig?.title}`}
                {' '}({Math.min(pendingCount, 100)})
              </Button>
            </Space>
          </Col>
        </Row>

        <Table
          rowKey={(row) => `${row.sourceType}-${row.sourceId}`}
          size="small"
          columns={columns}
          dataSource={sourceRows}
          loading={loading}
          scroll={{ x: 1100 }}
          pagination={{
            pageSize: 15,
            showSizeChanger: true,
            showTotal: (total) => `${total} transaction${total === 1 ? '' : 's'}`,
          }}
          locale={{ emptyText: <Empty description="No transactions in this category" /> }}
          expandable={{
            expandedRowRender: (row) => (
              <Space direction="vertical" size={4}>
                <Text>{row.narration || 'No narration available'}</Text>
                {row.journalEntryId && <Text type="secondary">Journal Entry ID: {row.journalEntryId}</Text>}
                {(row.lastError || row.error) && (
                  <Text type="danger">Posting error: {row.lastError || row.error}</Text>
                )}
              </Space>
            ),
          }}
        />
      </div>

      <div style={{ background: '#fff', border: '1px solid #f0f0f0', borderRadius: 8, padding: 14 }}>
        <Title level={5} style={{ marginTop: 0 }}>Recent Inventory Posting History</Title>
        <Text type="secondary" style={{ display: 'block', marginBottom: 12, fontSize: 12 }}>
          Audit trail saved in the Accounts database.
        </Text>
        <Table
          size="small"
          rowKey="id"
          dataSource={historyRows}
          loading={loading}
          pagination={{ pageSize: 8, size: 'small' }}
          scroll={{ x: 950 }}
          columns={[
            {
              title: 'Transaction Type',
              dataIndex: 'source_type',
              render: (value: InventorySourceType) => SOURCE_CONFIG[value]?.title || value || '—',
            },
            { title: 'Reference', dataIndex: 'source_number', render: (value) => value || '—' },
            {
              title: 'Source Date',
              dataIndex: 'source_date',
              render: (value: string) => value ? dayjs(value).format('DD/MM/YYYY') : '—',
            },
            {
              title: 'Posting Date',
              dataIndex: 'posting_date',
              render: (value: string) => value ? dayjs(value).format('DD/MM/YYYY') : '—',
            },
            {
              title: 'Amount',
              dataIndex: 'amount',
              align: 'right' as const,
              render: (value: number) => roundPostingAmount(value).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
            },
            {
              title: 'Status',
              dataIndex: 'posting_status',
              render: (value: string) => <Tag color={statusColor(value)}>{value}</Tag>,
            },
            { title: 'Voucher', dataIndex: 'voucher_number', render: (value: string) => value || '—' },
            { title: 'Attempts', dataIndex: 'attempt_count', render: (value: number) => value ?? '—' },
            { title: 'Last Error', dataIndex: 'last_error', ellipsis: true, render: (value: string) => value || '—' },
          ]}
        />
      </div>
      <Modal
        open={previewOpen}
        onCancel={() => setPreviewOpen(false)}
        title={`Inventory Posting Preview${previewData?.transaction?.reference_no ? ` — ${previewData.transaction.reference_no}` : ''}`}
        width={820}
        footer={null}
      >
        {previewLoading ? <div style={{ padding: 32, textAlign: 'center' }}>Loading preview...</div> : previewData && (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Descriptions bordered size="small" column={2}>
              <Descriptions.Item label="Transaction">{previewData.transaction?.source_type || '—'}</Descriptions.Item>
              <Descriptions.Item label="Date">{previewData.transaction?.transaction_date ? dayjs(previewData.transaction.transaction_date).format('DD/MM/YYYY') : '—'}</Descriptions.Item>
              <Descriptions.Item label="Amount">{roundPostingAmount(previewData.transaction?.amount).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="Status">{previewData.transaction?.posting_status || '—'}</Descriptions.Item>
            </Descriptions>
            <Card size="small" title="Narration">{previewData.narration || '—'}</Card>
            <Table size="small" pagination={false} rowKey={(_, index) => String(index)} dataSource={previewData.accountingPreview || []} columns={[
              { title: 'Type', dataIndex: 'entry_type', width: 90, render: (v: string) => <Tag color={v === 'DEBIT' ? 'red' : 'green'}>{v}</Tag> },
              { title: 'Ledger', dataIndex: 'account', render: (v: string, r: any) => <Space>{v || '—'}{r.is_predicted && <Tag color="gold">Predicted</Tag>}</Space> },
              { title: 'Particulars', dataIndex: 'particulars' },
              { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (v: number) => roundPostingAmount(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 }) },
            ]} />
            <Alert type={previewData.totals?.isBalanced ? 'success' : 'warning'} showIcon message={`Debit: ${roundPostingAmount(previewData.totals?.totalDebit).toLocaleString()} · Credit: ${roundPostingAmount(previewData.totals?.totalCredit).toLocaleString()} · ${previewData.totals?.isBalanced ? 'Balanced' : 'Not balanced'}`} />
          </Space>
        )}
      </Modal>
    </Space>
  );
};

export default InventoryPostingTable;
