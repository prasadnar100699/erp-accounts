import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Col,
  Modal,
  Row,
  Space,
  Spin,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  ReloadOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingStatistics from './components/PostingStatistics';
import PurchasePostingTable from './components/PurchasePostingTable';
import SalesPostingTable from './components/SalesPostingTable';
import PostingHistoryTable from './components/PostingHistoryTable';
import AgentInvoicePostingTable from './components/AgentInvoicePostingTable';
import PurchaseExpensePostingTable from './components/PurchaseExpensePostingTable';
import PostingDetailsDrawer from './components/PostingDetailsDrawer';

import {
  fetchPostingStatus,
  syncEverything,
  syncPendingPurchases,
  syncPendingSales,
  syncPendingAgentInvoices,
  syncPendingPurchaseExpenses,
} from './api/accountingPostingApi';
import { exportToCsv } from './utils/postingUtils';
import type {
  BatchSyncResult,
  BatchSyncResultItem,
  FullSyncResult,
  PostingStatusSummary,
  ReferenceType,
} from './types/posting.types';

const { Text } = Typography;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const isFullSync = (r: BatchSyncResult | FullSyncResult): r is FullSyncResult =>
  'purchase' in r && 'sales' in r;

// ─── Failed Items Table (shown inside modal) ─────────────────────────────────

const failedItemColumns: ColumnsType<BatchSyncResultItem> = [
  {
    title: 'Invoice ID',
    dataIndex: 'invoiceId',
    key: 'invoiceId',
    width: 100,
    render: (v: string | number) => <Text code>#{v}</Text>,
  },
  {
    title: 'Invoice No',
    dataIndex: 'invoiceNo',
    key: 'invoiceNo',
    width: 130,
    render: (v: string | null) =>
      v ? <Text code>{v}</Text> : <Text type="secondary">—</Text>,
  },
  {
    title: 'Error',
    dataIndex: 'error',
    key: 'error',
    render: (v: string) => (
      <Text type="danger" style={{ fontSize: 12 }}>
        {v ?? '—'}
      </Text>
    ),
  },
];

// ─── Batch Result Modal ───────────────────────────────────────────────────────

const BatchResultModal: React.FC<{
  open: boolean;
  title: string;
  result: BatchSyncResult | FullSyncResult | null;
  onClose: () => void;
}> = ({ open, title, result, onClose }) => {
  if (!result) return null;

  const full = isFullSync(result);

  // Collect all failed items across both modules for display
  const failedItems: BatchSyncResultItem[] = full
    ? [
        ...(result.purchase.results ?? []).filter((r) => r.status === 'FAILED'),
        ...(result.sales.results ?? []).filter((r) => r.status === 'FAILED'),
      ]
    : (result.results ?? []).filter((r) => r.status === 'FAILED');

  return (
    <Modal
      open={open}
      onCancel={onClose}
      onOk={onClose}
      title={
        <Space>
          <ThunderboltOutlined style={{ color: '#1677ff' }} />
          {title}
        </Space>
      }
      width={560}
      okText="Close"
      cancelButtonProps={{ style: { display: 'none' } }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ── Summary stats ── */}
        <Row gutter={12}>
          <Col span={8}>
            <Statistic title="Total Processed" value={result.total} />
          </Col>
          <Col span={8}>
            <Statistic
              title="Succeeded"
              value={result.success}
              valueStyle={{ color: '#52c41a' }}
              prefix={<CheckCircleOutlined />}
            />
          </Col>
          <Col span={8}>
            <Statistic
              title="Failed"
              value={result.failed}
              valueStyle={{ color: result.failed > 0 ? '#cf1322' : '#8c8c8c' }}
              prefix={<CloseCircleOutlined />}
            />
          </Col>
        </Row>

        {/* ── Full sync: per-module breakdown ── */}
        {full && (
          <Row gutter={12}>
            <Col span={12}>
              <div
                style={{
                  padding: '8px 12px',
                  background: '#e6f4ff',
                  borderRadius: 6,
                  border: '1px solid #91caff',
                }}
              >
                <Text type="secondary" style={{ fontSize: 11 }}>Purchase Invoices</Text>
                <div style={{ fontWeight: 700, marginTop: 2 }}>
                  {result.purchase.success} posted&nbsp;/&nbsp;
                  <span style={{ color: result.purchase.failed > 0 ? '#cf1322' : 'inherit' }}>
                    {result.purchase.failed} failed
                  </span>
                  &nbsp;of {result.purchase.total}
                </div>
              </div>
            </Col>
            <Col span={12}>
              <div
                style={{
                  padding: '8px 12px',
                  background: '#f9f0ff',
                  borderRadius: 6,
                  border: '1px solid #d3adf7',
                }}
              >
                <Text type="secondary" style={{ fontSize: 11 }}>Sales Invoices</Text>
                <div style={{ fontWeight: 700, marginTop: 2 }}>
                  {result.sales.success} posted&nbsp;/&nbsp;
                  <span style={{ color: result.sales.failed > 0 ? '#cf1322' : 'inherit' }}>
                    {result.sales.failed} failed
                  </span>
                  &nbsp;of {result.sales.total}
                </div>
              </div>
            </Col>
          </Row>
        )}

        {/* ── Duration (full sync only) ── */}
        {full && result.duration && (
          <Text type="secondary" style={{ fontSize: 12 }}>
            Duration: <Text code>{result.duration}</Text>
          </Text>
        )}

        {/* ── Failed items detail ── */}
        {failedItems.length > 0 && (
          <>
            <Alert
              type="error"
              showIcon
              message={`${failedItems.length} invoice${failedItems.length > 1 ? 's' : ''} could not be posted`}
              description="Review the errors below. Common causes: missing line items, unmapped accounts, or unset exchange rates."
            />
            <Table<BatchSyncResultItem>
              columns={failedItemColumns}
              dataSource={failedItems}
              rowKey={(r) => String(r.invoiceId)}
              size="small"
              pagination={false}
              scroll={{ y: 220 }}
            />
          </>
        )}

        {/* ── All succeeded ── */}
        {result.failed === 0 && result.total > 0 && (
          <Alert
            type="success"
            showIcon
            icon={<CheckCircleOutlined />}
            message="All invoices posted successfully"
          />
        )}

        {/* ── Nothing to post ── */}
        {result.total === 0 && (
          <Alert
            type="info"
            showIcon
            message="No pending invoices found — nothing to post."
          />
        )}

      </div>
    </Modal>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const AccountingPostingCenter: React.FC = () => {
  const [activeTab, setActiveTab] = useState('purchase');
  const [statusSummary, setStatusSummary] = useState<PostingStatusSummary | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Incremented after any batch sync — triggers table re-fetches
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Sync loading flags
  const [fullSyncLoading, setFullSyncLoading] = useState(false);
  const [purchaseSyncLoading, setPurchaseSyncLoading] = useState(false);
  const [salesSyncLoading, setSalesSyncLoading] = useState(false);
  const [agentSyncLoading, setAgentSyncLoading] = useState(false);
  const [peSyncLoading, setPeSyncLoading] = useState(false);

  // Batch result modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchModalTitle, setBatchModalTitle] = useState('');
  const [batchResult, setBatchResult] = useState<BatchSyncResult | FullSyncResult | null>(null);

  // Details drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerReferenceId, setDrawerReferenceId] = useState<number | null>(null);
  const [drawerReferenceType, setDrawerReferenceType] = useState<ReferenceType | null>(null);

  // ─── Load KPI summary ────────────────────────────────────────────────────────

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const data = await fetchPostingStatus();
      setStatusSummary(data);
    } catch {
      // Non-fatal — KPI cards render "—"
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // ─── Sync handlers ───────────────────────────────────────────────────────────

  const showBatchResult = (title: string, result: BatchSyncResult | FullSyncResult) => {
    setBatchResult(result);
    setBatchModalTitle(title);
    setBatchModalOpen(true);
    setRefreshTrigger((n) => n + 1);
    loadStatus();
  };

  const handlePurchaseExpenseSync = async () => {
    setPeSyncLoading(true);
    try {
      const result = await syncPendingPurchaseExpenses();
      showBatchResult('Purchase Expense Posting Complete', result);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Purchase Expense posting failed');
    } finally {
      setPeSyncLoading(false);
    }
  };

  const handleFullSync = async () => {
    setFullSyncLoading(true);
    try {
      const result = await syncEverything();
      showBatchResult('Full Posting Complete', result);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Full posting failed');
    } finally {
      setFullSyncLoading(false);
    }
  };

  const handlePurchaseSync = async () => {
    setPurchaseSyncLoading(true);
    try {
      const result = await syncPendingPurchases();
      showBatchResult('Purchase Posting Complete', result);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Purchase posting failed');
    } finally {
      setPurchaseSyncLoading(false);
    }
  };

  const handleSalesSync = async () => {
    setSalesSyncLoading(true);
    try {
      const result = await syncPendingSales();
      showBatchResult('Sales Posting Complete', result);
    } catch (err: any) {
      message.error(err?.response?.data?.detail ?? 'Sales posting failed');
    } finally {
      setSalesSyncLoading(false);
    }
  };

  const handleAgentSync = async () => {
    setAgentSyncLoading(true);

    try {
        const result = await syncPendingAgentInvoices();

        showBatchResult(
            'Agent Invoice Posting Complete',
            result,
        );
    } catch (err: any) {
        message.error(
            err?.response?.data?.detail ??
            'Agent invoice posting failed',
        );
    } finally {
        setAgentSyncLoading(false);
    }
  };

  // ─── Export ──────────────────────────────────────────────────────────────────
  //
  // Fix: "Verify Export data — Not working". The header Export button
  // previously had no onClick at all. This tab is a summary view (not a
  // record list) so it exports the current KPI snapshot; each detail tab
  // (Purchase / Sales / Agent / History) additionally exports its own
  // record list via its own Export button.
  const handleExportSummary = () => {
    if (!statusSummary) {
      message.info('Nothing to export yet — try Refresh first');
      return;
    }
    exportToCsv('posting-status-summary', [statusSummary], [
      { header: 'Pending Purchase Invoices', accessor: (r) => r.pending_purchase_count },
      { header: 'Pending Sales Invoices', accessor: (r) => r.pending_sales_count },
      { header: 'Pending Agent Invoices', accessor: (r) => r.pending_agent_count },
      { header: 'Posted Today', accessor: (r) => r.posted_today ?? '' },
      { header: 'Failed', accessor: (r) => r.failed_count ?? '' },
      { header: 'Total Pending', accessor: (r) => r.total_pending ?? '' },
      {
        header: 'Last Posting Time',
        accessor: (r) => (r.last_posting_time ? dayjs(r.last_posting_time).format('DD-MMM-YYYY HH:mm') : ''),
      },
      { header: 'System Status', accessor: (r) => r.system_status ?? '' },
    ]);
  };

  // ─── Drawer ──────────────────────────────────────────────────────────────────

  const openDrawer = (referenceId: number, type: ReferenceType) => {
    setDrawerReferenceId(referenceId);
    setDrawerReferenceType(type);
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setDrawerReferenceId(null);
    setDrawerReferenceType(null);
  };

  // ─── System health badge ─────────────────────────────────────────────────────

  const systemHealthBadge = () => {
    if (!statusSummary || !statusSummary.system_status) return null;

    const map = {
      HEALTHY:  { color: 'success', icon: <CheckCircleOutlined />, label: 'Engine Healthy' },
      DEGRADED: { color: 'warning', icon: <WarningOutlined />,     label: 'Degraded' },
      ERROR:    { color: 'error',   icon: <CloseCircleOutlined />, label: 'Engine Error' },
    };

    // Use a fallback config if the API returns an unexpected string value
    const cfg = map[statusSummary.system_status] || {
      color: 'default',
      icon: <WarningOutlined />,
      label: statusSummary.system_status
    };

    return (
      <Tag color={cfg.color} icon={cfg.icon} style={{ fontSize: 11, padding: '2px 8px' }}>
        {cfg.label}
      </Tag>
    );
  };

  // ─── Tabs ────────────────────────────────────────────────────────────────────

  const tabItems = [
    {
      key: 'purchase',
      label: (
        <Space size={6}>
          Purchase Invoices
          {(statusSummary?.pending_purchase_count ?? 0) > 0 && (
            <Badge
              count={statusSummary?.pending_purchase_count}
              size="small"
              style={{ backgroundColor: '#fa8c16' }}
            />
          )}
        </Space>
      ),
      children: (
        <PurchasePostingTable
          onViewDetails={openDrawer}
          refreshTrigger={refreshTrigger}
          onPosted={() => {
            setRefreshTrigger((n) => n + 1);
            loadStatus(); // refresh badges immediately
          }}
        />
      ),
    },
    {
      key: 'sales',
      label: (
        <Space size={6}>
          Sales Invoices
          {(statusSummary?.pending_sales_count ?? 0) > 0 && (
            <Badge
              count={statusSummary?.pending_sales_count}
              size="small"
              style={{ backgroundColor: '#1677ff' }}
            />
          )}
        </Space>
      ),
      children: (
        <SalesPostingTable onViewDetails={openDrawer} refreshTrigger={refreshTrigger} />
      ),
    },
    {
      key: 'agent',

      label: (
          <Space size={6}>
              Agent Invoices

              {(statusSummary?.pending_agent_count ?? 0) > 0 && (
                  <Badge
                      count={statusSummary.pending_agent_count}
                      size="small"
                      style={{
                          backgroundColor: '#13c2c2',
                      }}
                  />
              )}
          </Space>
      ),

      children: (
          <AgentInvoicePostingTable
              onViewDetails={openDrawer}
              refreshTrigger={refreshTrigger}
          />
      ),
    },
    {
      key: 'purchase-expense',
      label: (
        <Space size={6}>
          Purchase Expenses
          {/* You can later wire pending_purchase_expense_count from status API */}
        </Space>
      ),
      children: (
        <PurchaseExpensePostingTable
          onViewDetails={openDrawer}
          refreshTrigger={refreshTrigger}
          onPosted={() => {
            setRefreshTrigger((n) => n + 1);
            loadStatus();
          }}
        />
      ),
    },
    {
      key: 'history',
      label: 'Posting History',
      children: (
        <PostingHistoryTable onViewDetails={openDrawer} refreshTrigger={refreshTrigger} />
      ),
    },
  ];

  const tabBarExtra = () => {
    if (activeTab === 'purchase') {
      return (
        <Button
          size="small"
          type="primary"
          icon={<ThunderboltOutlined />}
          loading={purchaseSyncLoading}
          onClick={handlePurchaseSync}
          style={{ marginRight: 8 }}
        >
          Run Purchase Posting
        </Button>
      );
    }
    if (activeTab === 'sales') {
      return (
        <Button
          size="small"
          type="primary"
          icon={<ThunderboltOutlined />}
          loading={salesSyncLoading}
          onClick={handleSalesSync}
          style={{ marginRight: 8 }}
        >
          Run Sales Posting
        </Button>
      );
    }
    if (activeTab === 'agent') {
      return (
          <Button
              size="small"
              type="primary"
              icon={<ThunderboltOutlined />}
              loading={agentSyncLoading}
              onClick={handleAgentSync}
              style={{ marginRight: 8 }}
          >
              Run Agent Posting
          </Button>
      );
    }
    if (activeTab === 'purchase-expense') {
      return (
        <Button
          size="small"
          type="primary"
          icon={<ThunderboltOutlined />}
          loading={peSyncLoading}
          onClick={handlePurchaseExpenseSync}
          style={{ marginRight: 8 }}
        >
          Run Purchase Expense Posting
        </Button>
      );
    }
    return null;
  };

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f5f5f5' }}>

      {/* ── Page Header ──────────────────────────────────────────────────────── */}
      <div
        style={{
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          padding: '12px 24px',
          flexShrink: 0,
        }}
      >
        <Row align="middle" justify="space-between">
          <Col>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: '#1f1f1f' }}>
                Accounting Posting Center
              </span>
              {systemHealthBadge()}
            </div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Synchronize approved operational transactions into the Accounting Ledger.
            </Text>
          </Col>
          <Col>
            <Space>
              <Tooltip title="Refresh KPI summary">
                <Button
                  icon={<ReloadOutlined />}
                  size="small"
                  loading={statusLoading}
                  onClick={loadStatus}
                >
                  Refresh
                </Button>
              </Tooltip>
              <Tooltip title="Export the current KPI summary as CSV">
                <Button icon={<DownloadOutlined />} size="small" onClick={handleExportSummary}>
                  Export
                </Button>
              </Tooltip>
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                size="small"
                loading={fullSyncLoading}
                onClick={handleFullSync}
              >
                Run Full Posting
              </Button>
            </Space>
          </Col>
        </Row>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '16px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* KPI Cards */}
        <Spin spinning={statusLoading}>
          <PostingStatistics summary={statusSummary} loading={statusLoading} />
        </Spin>

        {/* Tabs */}
        <div
          style={{
            background: '#fff',
            borderRadius: 8,
            border: '1px solid #f0f0f0',
            padding: '0 16px 16px',
            flex: 1,
          }}
        >
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            size="small"
            items={tabItems}
            tabBarExtraContent={tabBarExtra()}
            style={{ minHeight: 400 }}
          />
        </div>
      </div>

      {/* ── Drawer ───────────────────────────────────────────────────────────── */}
      <PostingDetailsDrawer
        open={drawerOpen}
        referenceId={drawerReferenceId}
        referenceType={drawerReferenceType}
        onClose={closeDrawer}
      />

      {/* ── Batch Result Modal ────────────────────────────────────────────────── */}
      <BatchResultModal
        open={batchModalOpen}
        title={batchModalTitle}
        result={batchResult}
        onClose={() => setBatchModalOpen(false)}
      />
    </div>
  );
};

export default AccountingPostingCenter;