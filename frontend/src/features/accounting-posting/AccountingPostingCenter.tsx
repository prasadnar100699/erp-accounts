import React, { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Col,
  Row,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  DownloadOutlined,
  ReloadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

import PostingStatistics from './components/PostingStatistics';
import PurchasePostingTable from './components/PurchasePostingTable';
import SalesPostingTable from './components/SalesPostingTable';
import PostingHistoryTable from './components/PostingHistoryTable';
import AgentInvoicePostingTable from './components/AgentInvoicePostingTable';
import InventoryPostingTable from './components/InventoryPostingTable';
import PostingDetailsDrawer from './components/PostingDetailsDrawer';

import { fetchPostingStatus } from './api/accountingPostingApi';
import { exportToCsv } from './utils/postingUtils';
import type {
  PostingStatusSummary,
  ReferenceType,
} from './types/posting.types';

const { Text } = Typography;

// ─── Main Component ───────────────────────────────────────────────────────────

const AccountingPostingCenter: React.FC = () => {
  const [activeTab, setActiveTab] = useState('purchase');
  const [statusSummary, setStatusSummary] = useState<PostingStatusSummary | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Triggers table re-fetches after a posting action.
  const [refreshTrigger, setRefreshTrigger] = useState(0);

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
        accessor: (r) => (r.last_posting_time ? dayjs(r.last_posting_time).format('DD/MM/YYYY HH:mm:ss') : ''),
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
      key: 'inventory',
      label: 'Inventory Transactions',
      children: (
        <InventoryPostingTable
          refreshTrigger={refreshTrigger}
          onPosted={() => { setRefreshTrigger((n) => n + 1); loadStatus(); }}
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
            </Space>
          </Col>
        </Row>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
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

    </div>
  );
};

export default AccountingPostingCenter;