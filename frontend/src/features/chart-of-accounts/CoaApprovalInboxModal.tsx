import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  Empty,
  Input,
  Segmented,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  ClockCircleOutlined,
  InboxOutlined,
  ReloadOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';

const { Text } = Typography;

type RequestRow = {
  id: number;
  module_code: string;
  operation_code: string;
  entity_type: string;
  entity_id: string | number | null;
  payload: any;
  requested_by: number;
  status: string;
  created_at: string;
  remarks?: string;
};

interface CoaApprovalInboxModalProps {
  open: boolean;
  onClose: () => void;
  focusRequestId?: string | null;
  onActionSuccess?: () => void;
}

const IGNORED_FIELDS = new Set([
  'id',
  'company_key',
  'requested_by',
  'created_at',
  'updated_at',
]);

const parsePayload = (payload: any): Record<string, any> => {
  if (!payload) return {};
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload);
    } catch {
      return {};
    }
  }
  return payload;
};

const operationColor = (op: string) =>
  op === 'DELETE' ? 'red' : op === 'CREATE' ? 'green' : 'blue';

const statusColor = (status: string) =>
  status === 'PENDING'
    ? 'gold'
    : status === 'APPROVED'
    ? 'green'
    : status === 'REJECTED'
    ? 'red'
    : 'default';

const prettyLabel = (value: string) =>
  value
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (s) => s.toUpperCase());

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const CoaApprovalInboxModal: React.FC<CoaApprovalInboxModalProps> = ({
  open,
  onClose,
  focusRequestId,
  onActionSuccess,
}) => {
  const [pending, setPending] = useState<RequestRow[]>([]);
  const [mine, setMine] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [remarks, setRemarks] = useState<Record<number, string>>({});
  const [activeTab, setActiveTab] = useState<'inbox' | 'mine'>('inbox');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [inboxRes, mineRes] = await Promise.all([
        api.get('/accounting/coa/approval/inbox'),
        api.get('/accounting/coa/approval/my-requests'),
      ]);
      setPending(Array.isArray(inboxRes.data) ? inboxRes.data : []);
      setMine(Array.isArray(mineRes.data) ? mineRes.data : []);
    } catch (error: any) {
      message.error(
        error.response?.data?.message || 'Unable to load COA approval requests',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (open && focusRequestId) {
      setActiveTab('inbox');
      setTimeout(() => {
        document
          .getElementById(`coa-approval-req-${focusRequestId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    }
  }, [open, focusRequestId, pending.length]);

  const counts = useMemo(
    () => ({
      assigned: pending.filter((x) => x.status === 'PENDING').length,
      submitted: mine.length,
      awaiting: mine.filter((x) => x.status === 'PENDING').length,
    }),
    [pending, mine],
  );

  const filteredInbox = useMemo(
    () =>
      statusFilter === 'ALL'
        ? pending
        : pending.filter((r) => r.status === statusFilter),
    [pending, statusFilter],
  );

  const filteredMine = useMemo(
    () =>
      statusFilter === 'ALL'
        ? mine
        : mine.filter((r) => r.status === statusFilter),
    [mine, statusFilter],
  );

  const review = async (id: number, decision: 'APPROVE' | 'REJECT') => {
    const remarkText = remarks[id]?.trim();
    if (decision === 'REJECT' && !remarkText) {
      message.warning('Please enter a remark before rejecting.');
      return;
    }

    setReviewing(id);
    try {
      await api.post(`/accounting/coa/approval/requests/${id}/review`, {
        decision,
        remarks: remarkText || undefined,
      });
      message.success(`Request #${id} ${decision === 'APPROVE' ? 'approved' : 'rejected'}`);
      setRemarks((prev) => ({ ...prev, [id]: '' }));
      await load();
      if (decision === 'APPROVE') onActionSuccess?.();
    } catch (error: any) {
      message.error(
        error.response?.data?.message ||
          `Unable to ${decision.toLowerCase()} request`,
      );
    } finally {
      setReviewing(null);
    }
  };

  const renderRequestCard = (row: RequestRow, isMine = false) => {
    const payload = parsePayload(row.payload);
    const changes = payload.changes || payload;
    const title =
      changes.name ||
      changes.account_name ||
      changes.code ||
      row.entity_type ||
      'Chart of Account';
    const isPending = row.status === 'PENDING';
    const isFocused = !!focusRequestId && String(focusRequestId) === String(row.id);

    const fields = Object.entries(changes)
      .filter(([key]) => !IGNORED_FIELDS.has(key))
      .slice(0, 8);

    return (
      <div
        key={row.id}
        id={`coa-approval-req-${row.id}`}
        className={`mb-2.5 rounded-lg border bg-white transition-colors ${
          isFocused
            ? 'border-blue-400 ring-2 ring-blue-100'
            : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Tag
              color={operationColor(row.operation_code)}
              style={{ margin: 0, fontSize: 10, lineHeight: '16px', padding: '0 6px' }}
            >
              {row.operation_code}
            </Tag>
            <Text strong className="truncate text-sm text-slate-800">
              {title}
            </Text>
            {isFocused && (
              <Tag color="processing" style={{ margin: 0, fontSize: 10 }}>
                Focused
              </Tag>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[11px] text-slate-400">
              #{row.id} · {row.entity_id ? `ID ${row.entity_id}` : 'New'}
            </span>
            <Tag
              color={statusColor(row.status)}
              style={{ margin: 0, fontSize: 10, lineHeight: '16px', padding: '0 6px' }}
            >
              {row.status}
            </Tag>
          </div>
        </div>

        {/* Body: Compact Key-Value Grid */}
        <div className="px-3 py-2.5">
          {fields.length > 0 ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
              {fields.map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                    {prettyLabel(key)}
                  </div>
                  <div className="truncate text-xs font-medium text-slate-700" title={formatValue(value)}>
                    {formatValue(value)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs italic text-slate-400">
              No additional field details provided.
            </div>
          )}

          {/* Meta & Existing Remark */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ClockCircleOutlined />
              {row.created_at ? new Date(row.created_at).toLocaleString() : 'Date unavailable'}
            </span>
            {row.remarks && (
              <span className="text-slate-600">
                <strong>Remark:</strong> {row.remarks}
              </span>
            )}
          </div>
        </div>

        {/* Inline Review Footer (Only for actionable inbox items) */}
        {!isMine && isPending && (
          <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/50 px-3 py-2 sm:flex-row sm:items-center">
            <Input
              size="small"
              maxLength={500}
              placeholder="Remark (required to reject)..."
              value={remarks[row.id] || ''}
              onChange={(e) =>
                setRemarks((prev) => ({ ...prev, [row.id]: e.target.value }))
              }
              className="flex-1"
            />
            <Space size={6} className="shrink-0">
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                loading={reviewing === row.id}
                onClick={() => void review(row.id, 'APPROVE')}
              >
                Approve
              </Button>
              <Button
                size="small"
                danger
                icon={<CloseOutlined />}
                disabled={reviewing === row.id}
                onClick={() => void review(row.id, 'REJECT')}
              >
                Reject
              </Button>
            </Space>
          </div>
        )}
      </div>
    );
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={740}
      destroyOnHidden
      styles={{
        header: { padding: '12px 16px', borderBottom: '1px solid #f1f5f9' },
        body: { padding: '12px 16px', background: '#f8fafc' },
      }}
      title={
        <div className="flex items-center gap-2">
          <InboxOutlined className="text-blue-600" />
          <span className="text-sm font-semibold text-slate-800">
            COA Approval Center
          </span>
          {counts.assigned > 0 && (
            <Badge count={counts.assigned} size="small" color="#2563eb" />
          )}
        </div>
      }
      extra={
        <Button
          size="small"
          icon={<ReloadOutlined />}
          onClick={() => void load()}
          loading={loading}
        >
          Refresh
        </Button>
      }
    >
      {/* Compact KPI Strip */}
      <div className="mb-3 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white py-2 text-center">
        <div>
          <div className="text-[11px] text-slate-400">Assigned to me</div>
          <div className="text-base font-semibold text-blue-600">{counts.assigned}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">My submissions</div>
          <div className="text-base font-semibold text-slate-700">{counts.submitted}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Awaiting review</div>
          <div className="text-base font-semibold text-amber-600">{counts.awaiting}</div>
        </div>
      </div>

      {/* Subtle Info Bar */}
      <div className="mb-3 flex items-center gap-2 rounded-md border border-blue-100 bg-blue-50/60 px-3 py-1.5 text-[11px] text-blue-700">
        <InfoCircleOutlined />
        <span>
          Approval rules and approver assignments can be configured in Settings.
        </span>
      </div>

      {/* Tabs + Status Filter */}
      <Tabs
        size="small"
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as 'inbox' | 'mine')}
        tabBarStyle={{ marginBottom: 10 }}
        tabBarExtraContent={
          <Segmented
            size="small"
            value={statusFilter}
            onChange={(val) => setStatusFilter(String(val))}
            options={[
              { label: 'All', value: 'ALL' },
              { label: 'Pending', value: 'PENDING' },
              { label: 'Approved', value: 'APPROVED' },
              { label: 'Rejected', value: 'REJECTED' },
            ]}
          />
        }
        items={[
          {
            key: 'inbox',
            label: (
              <span className="text-xs">
                Pending approvals ({counts.assigned})
              </span>
            ),
            children: (
              <Spin spinning={loading}>
                {filteredInbox.length > 0 ? (
                  filteredInbox.map((row) => renderRequestCard(row, false))
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      <span className="text-xs text-slate-400">
                        No approval requests match this filter.
                      </span>
                    }
                  />
                )}
              </Spin>
            ),
          },
          {
            key: 'mine',
            label: (
              <span className="text-xs">
                My requests ({counts.submitted})
              </span>
            ),
            children: (
              <Spin spinning={loading}>
                {filteredMine.length > 0 ? (
                  filteredMine.map((row) => renderRequestCard(row, true))
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      <span className="text-xs text-slate-400">
                        You haven't submitted any COA approval requests yet.
                      </span>
                    }
                  />
                )}
              </Spin>
            ),
          },
        ]}
      />
    </Drawer>
  );
};

export default CoaApprovalInboxModal;
