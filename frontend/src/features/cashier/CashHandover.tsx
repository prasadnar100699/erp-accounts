// src/features/cashier/CashHandover.tsx
// Cash Handover List View with modal popup for creating a new handover.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Input,
  message,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  PlusOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useCompany } from '@/context/CompanyContext';
import { todayYmd } from '@/lib/dateFormat';
import { CashierDateRangeFilter } from './components/CashierDateRangeFilter';
import { CashHandoverFormModal } from './components/CashHandoverFormModal';
import {
  printCashHandoverPdf,
  useCancelHandover,
  useHandoverList,
  type CashHandover as Handover,
} from './api/cashHandoverApi';

const { Title, Text } = Typography;

const money = (n: number) =>
  Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const mono: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12 };
const TAG: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
};
const BTN: React.CSSProperties = { height: 22, padding: '0 8px', fontSize: 12 };

const errorText = (e: any, fallback: string): string => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m || e?.message || fallback;
};

const CashHandover: React.FC = () => {
  const company = useCompany();
  const companyKey: number | undefined = company?.company_key
    ? Number(company.company_key)
    : undefined;

  const [range, setRange] = useState<[string, string]>(() => {
    const today = dayjs(todayYmd());
    return [today.startOf('month').format('YYYY-MM-DD'), today.format('YYYY-MM-DD')];
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'SUBMITTED' | 'CANCELLED' | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [cancelRow, setCancelRow] = useState<Handover | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const listQ = useHandoverList({
    companyKey,
    fromDate: range[0],
    toDate: range[1],
    page,
    limit,
  });
  const cancelMut = useCancelHandover();

  useEffect(() => {
    setPage(1);
  }, [companyKey, range, limit]);

  const rawRows = listQ.data?.data ?? [];

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawRows.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.handoverNo, r.cashierName, r.handedOverToName, r.remarks]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rawRows, statusFilter, search]);

  const summary = useMemo(() => {
    const submitted = rows.filter((r) => r.status === 'SUBMITTED');
    const cancelled = rows.filter((r) => r.status === 'CANCELLED');
    const totalHanded = submitted.reduce(
      (s, r) => s + Number(r.handoverAmount ?? 0),
      0,
    );
    const latestClosing =
      submitted.length > 0 ? Number(submitted[0].closingBalance ?? 0) : 0;
    return {
      totalCount: listQ.data?.total ?? rows.length,
      submittedCount: submitted.length,
      cancelledCount: cancelled.length,
      totalHanded,
      latestClosing,
    };
  }, [rows, listQ.data?.total]);

  const print = async (id: string) => {
    try {
      await printCashHandoverPdf(id);
    } catch (e) {
      message.error(errorText(e, 'Failed to print cash handover'));
    }
  };

  const confirmCancel = async () => {
    if (!cancelRow) return;
    try {
      await cancelMut.mutateAsync({
        id: cancelRow.id,
        reason: cancelReason.trim(),
      });
      message.success('Handover cancelled');
      setCancelRow(null);
    } catch (e) {
      message.error(errorText(e, 'Failed to cancel'));
    }
  };

  const amountColumn = (
    title: string,
    key: keyof Handover,
    bold = false,
  ): ColumnsType<Handover>[number] => ({
    title,
    dataIndex: key,
    align: 'right',
    width: 135,
    render: (v: number) => (
      <Text strong={bold} style={mono}>
        {money(v)}
      </Text>
    ),
  });

  const columns: ColumnsType<Handover> = [
    {
      title: 'Handover No.',
      dataIndex: 'handoverNo',
      width: 165,
      fixed: 'left',
      render: (v: string) => (
        <Text strong style={mono}>
          {v}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'handoverDate',
      width: 105,
      align: 'center',
      render: (v: string) =>
        v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—',
    },
    {
      title: 'Cashier',
      dataIndex: 'cashierName',
      width: 160,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Handover To',
      dataIndex: 'handedOverToName',
      width: 160,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    amountColumn('Opening (BIF)', 'openingCash'),
    amountColumn("Today's Net Cash (BIF)", 'todayCash'),
    amountColumn('Handed Over (BIF)', 'handoverAmount', true),
    {
      title: 'Cash Difference (BIF)',
      key: 'cashDifference',
      align: 'right',
      width: 150,
      render: (_, row) => {
        const difference = Number(row.totalBefore ?? 0) - Number(row.handoverAmount ?? 0);
        return <Text strong style={mono}>{money(difference)}</Text>;
      },
    },
    amountColumn('Closing (BIF)', 'closingBalance'),
    {
      title: 'Remarks',
      dataIndex: 'remarks',
      width: 180,
      ellipsis: { showTitle: false },
      render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      align: 'center',
      render: (v: Handover['status'], row) => (
        <Tooltip title={row.cancelReason ? `Reason: ${row.cancelReason}` : undefined}>
          <Tag
            color={v === 'SUBMITTED' ? 'green' : 'red'}
            style={{ ...TAG, fontWeight: 500 }}
          >
            {v}
          </Tag>
        </Tooltip>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      align: 'center',
      fixed: 'right',
      render: (_, row) => (
        <Space size={4}>
          <Tooltip title="Print cash handover form">
            <Button
              size="small"
              style={BTN}
              icon={<PrinterOutlined />}
              onClick={() => print(row.id)}
            >
              Print
            </Button>
          </Tooltip>
          {row.status === 'SUBMITTED' && (
            <Tooltip title="Cancel (latest handover only)">
              <Button
                size="small"
                danger
                style={BTN}
                icon={<StopOutlined />}
                onClick={() => {
                  setCancelReason('');
                  setCancelRow(row);
                }}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card
        size="small"
        style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }}
        styles={{ body: { padding: '8px 12px' } }}
      >
        <Text type="secondary" style={{ fontSize: 12 }}>
          {label}
        </Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      {/* Header Card with Popup Trigger Button */}
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 12px' } }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <Title level={5} style={{ margin: 0 }}>
            Cash Handover
          </Title>
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            disabled={!companyKey}
            onClick={() => setFormOpen(true)}
          >
            Add Cash Handover
          </Button>
        </div>
      </Card>

      {!companyKey && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 4 }}
          message="Select a company first."
        />
      )}

      {/* KPI Row */}
      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Handovers', summary.totalCount, '#722ed1')}
        {kpi(
          `Total Handed Over (${summary.submittedCount})`,
          `BIF ${money(summary.totalHanded)}`,
          '#1677ff',
        )}
        {kpi(
          'Latest Closing Balance',
          `BIF ${money(summary.latestClosing)}`,
          '#52c41a',
        )}
        {kpi('Cancelled', summary.cancelledCount, '#f5222d')}
      </Row>

      {/* Filters Card */}
      <Card
        size="small"
        style={{ marginBottom: 4, borderRadius: 8 }}
        styles={{ body: { padding: '8px 10px' } }}
      >
        <Space wrap size={6}>
          <Select
            size="small"
            allowClear
            placeholder="Status"
            style={{ width: 140 }}
            value={statusFilter}
            onChange={(v) => setStatusFilter(v ?? null)}
            options={[
              { value: 'SUBMITTED', label: 'Submitted' },
              { value: 'CANCELLED', label: 'Cancelled' },
            ]}
          />
          <CashierDateRangeFilter value={range} onChange={setRange} />
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Handover no, cashier, receiver…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 240 }}
          />
          <Button
            size="small"
            icon={<ReloadOutlined />}
            onClick={() => listQ.refetch()}
            loading={listQ.isFetching}
          >
            Refresh
          </Button>
        </Space>
      </Card>

      {/* List Table Card */}
      <Card
        size="small"
        style={{ borderRadius: 8 }}
        styles={{ body: { padding: 0 } }}
      >
        <ConfigProvider
          theme={{
            components: {
              Table: {
                cellPaddingBlockSM: 3,
                cellPaddingInlineSM: 8,
                cellFontSizeSM: 12,
                headerBg: '#fafafa',
              },
            },
          }}
        >
          <Table<Handover>
            columns={columns}
            dataSource={rows}
            rowKey="id"
            size="small"
            loading={listQ.isLoading}
            scroll={{ x: 1450 }}
            pagination={{
              current: page,
              pageSize: limit,
              total: listQ.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => {
                setPage(p);
                if (ps !== limit) setLimit(ps);
              },
            }}
            locale={{
              emptyText: listQ.error
                ? 'Failed to load handovers. Try Refresh.'
                : 'No cash handovers found',
            }}
          />
        </ConfigProvider>
      </Card>

      {/* Cash Handover Form Popup */}
      <CashHandoverFormModal
        open={formOpen}
        companyKey={companyKey}
        onClose={() => setFormOpen(false)}
        onSuccess={() => {
          listQ.refetch();
        }}
      />

      {/* Cancel Handover Confirmation Modal */}
      <Modal
        title={`Cancel ${cancelRow?.handoverNo ?? ''}`}
        open={!!cancelRow}
        onCancel={() => setCancelRow(null)}
        onOk={confirmCancel}
        okText="Cancel handover"
        cancelText="Keep"
        okButtonProps={{ danger: true, disabled: !cancelReason.trim() }}
        confirmLoading={cancelMut.isPending}
      >
        <Input.TextArea
          placeholder="Reason for cancellation"
          maxLength={300}
          rows={3}
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </Modal>
    </div>
  );
};

export default CashHandover;
