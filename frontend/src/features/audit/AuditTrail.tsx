import React, { useCallback, useEffect, useState } from 'react';
import { Button, Col, Dropdown, Row, Space, Tag, Tooltip, Typography, message } from 'antd';
import type { MenuProps } from 'antd';
import type { TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import {
  SafetyCertificateOutlined,
  ReloadOutlined,
  DownloadOutlined,
  ClearOutlined,
  CheckCircleOutlined,
  FileExcelOutlined,
  FileTextOutlined,
  FilePdfOutlined,
  FileOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

import AuditStatistics from './components/AuditStatistics';
import AuditFilters from './components/AuditFilters';
import AuditTable from './components/AuditTable';
import AuditDetailDrawer from './components/AuditDetailDrawer';

import {
  exportAuditLogs,
  fetchAuditLogById,
  fetchAuditLogs,
  fetchAuditStatusSummary,
} from './api/auditApi';
import type {
  AuditFilterState,
  AuditLogEntry,
  AuditStatusSummary,
  ExportFormat,
} from './types/audit.types';
import { DEFAULT_AUDIT_FILTERS } from './types/audit.types';

const { Text } = Typography;

const PAGE_SIZE_DEFAULT = 20;

const AuditTrail: React.FC = () => {
  // ─── Summary / KPIs ─────────────────────────────────────────────────────────
  const [summary, setSummary] = useState<AuditStatusSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  // ─── Filters ────────────────────────────────────────────────────────────────
  const [filters, setFilters] = useState<AuditFilterState>(DEFAULT_AUDIT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilterState>(DEFAULT_AUDIT_FILTERS);

  // ─── Table state ────────────────────────────────────────────────────────────
  const [rows, setRows] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [tableLoading, setTableLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_DEFAULT);
  const [sortField, setSortField] = useState<string | undefined>('timestamp');
  const [sortOrder, setSortOrder] = useState<'ascend' | 'descend' | undefined>('descend');

  // ─── Detail drawer ──────────────────────────────────────────────────────────
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);

  // ─── Export ─────────────────────────────────────────────────────────────────
  const [exporting, setExporting] = useState(false);

  // ─── Data loading ───────────────────────────────────────────────────────────

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const data = await fetchAuditStatusSummary();
      setSummary(data);
    } catch {
      // Non-fatal — KPI cards render "—"
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadRows = useCallback(async () => {
    setTableLoading(true);
    try {
      const result = await fetchAuditLogs({
        ...appliedFilters,
        page,
        pageSize,
        sortField,
        sortOrder,
      });
      setRows(result.data);
      setTotal(result.total);
    } catch {
      message.error('Failed to load audit logs');
    } finally {
      setTableLoading(false);
    }
  }, [appliedFilters, page, pageSize, sortField, sortOrder]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadRows(); }, [loadRows]);

  // ─── Handlers ───────────────────────────────────────────────────────────────

  const handleSearch = () => {
    setAppliedFilters(filters);
    setPage(1);
  };

  const handleReset = () => {
    setFilters(DEFAULT_AUDIT_FILTERS);
    setAppliedFilters(DEFAULT_AUDIT_FILTERS);
    setPage(1);
  };

  const handleRefresh = () => {
    loadSummary();
    loadRows();
  };

  const handleTableChange = (
    pagination: TablePaginationConfig,
    sorter: SorterResult<AuditLogEntry> | SorterResult<AuditLogEntry>[],
  ) => {
    setPage(pagination.current ?? 1);
    setPageSize(pagination.pageSize ?? PAGE_SIZE_DEFAULT);

    const s = Array.isArray(sorter) ? sorter[0] : sorter;
    setSortField((s?.field as string) ?? 'timestamp');
    setSortOrder(s?.order ?? undefined);
  };

  const handleView = async (row: AuditLogEntry) => {
    setDrawerOpen(true);
    setDrawerLoading(true);
    setSelectedEntry(row);
    try {
      const full = await fetchAuditLogById(row.id);
      setSelectedEntry(full);
    } catch {
      message.error('Failed to load audit log detail');
    } finally {
      setDrawerLoading(false);
    }
  };

  const handleExport = async (format: ExportFormat) => {
    setExporting(true);
    try {
      await exportAuditLogs({ ...appliedFilters, page, pageSize, sortField, sortOrder }, format);
      message.success(`Export started (${format.toUpperCase()}) — download will begin shortly`);
    } catch {
      message.error('Export failed');
    } finally {
      setExporting(false);
    }
  };

  const exportMenuItems: MenuProps['items'] = [
    { key: 'excel', label: 'Excel', icon: <FileExcelOutlined /> },
    { key: 'csv', label: 'CSV', icon: <FileTextOutlined /> },
    { key: 'pdf', label: 'PDF', icon: <FilePdfOutlined /> },
    { key: 'json', label: 'JSON', icon: <FileOutlined /> },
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
                Audit Trail
              </span>
              <Tag color="success" icon={<CheckCircleOutlined />} style={{ fontSize: 11, padding: '2px 8px' }}>
                Log Integrity Verified
              </Tag>
            </div>
            <Text type="secondary" style={{ fontSize: 12 }}>
              Immutable log of all financial transactions, master data changes, system activities, and security events.
            </Text>
          </Col>
          <Col>
            <Space>
              <Tooltip title="Refresh">
                <Button icon={<ReloadOutlined />} size="small" loading={summaryLoading || tableLoading} onClick={handleRefresh}>
                  Refresh
                </Button>
              </Tooltip>
              <Button icon={<ClearOutlined />} size="small" onClick={handleReset}>
                Clear Filters
              </Button>
              <Dropdown
                menu={{ items: exportMenuItems, onClick: (info) => handleExport(info.key as ExportFormat) }}
                trigger={['click']}
              >
                <Button type="primary" icon={<DownloadOutlined />} size="small" loading={exporting}>
                  Export
                </Button>
              </Dropdown>
            </Space>
          </Col>
        </Row>
      </div>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          padding: '4px 4px',
          display: 'flex',
          flexDirection: 'column',
          gap: 0,
        }}
      >
        {/* KPI Cards */}
        <AuditStatistics summary={summary} loading={summaryLoading} />

        {/* Search & Filters + Table */}
        <div
          style={{
            background: '#fff',
            borderRadius: 8,
            border: '1px solid #f0f0f0',
            padding: 16,
            flex: 1,
          }}
        >
          <AuditFilters value={filters} onChange={setFilters} onSearch={handleSearch} onReset={handleReset} />
          <AuditTable
            data={rows}
            total={total}
            loading={tableLoading}
            page={page}
            pageSize={pageSize}
            onView={handleView}
            onTableChange={handleTableChange}
          />
        </div>

        {/* Footer strip */}
        <Row justify="space-between" align="middle" style={{ padding: '0 4px' }}>
          <Col>
            <Space size={16}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Total Records: <Text strong>{summary?.total_logs ?? '—'}</Text>
              </Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Showing: <Text strong>{total}</Text>
              </Text>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Page Size: <Text strong>{pageSize}</Text>
              </Text>
              <Space size={4}>
                <SafetyCertificateOutlined style={{ color: '#52c41a' }} />
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Retention Policy: {summary?.retention_policy_years ?? 7} Years
                </Text>
              </Space>
            </Space>
          </Col>
          <Col>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Last synchronized {summary ? dayjs(summary.last_synchronized).format('DD MMM YYYY, HH:mm:ss') : '—'}
            </Text>
          </Col>
        </Row>
      </div>

      {/* ── Detail Drawer ────────────────────────────────────────────────────── */}
      <AuditDetailDrawer
        open={drawerOpen}
        loading={drawerLoading}
        entry={selectedEntry}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
};

export default AuditTrail;