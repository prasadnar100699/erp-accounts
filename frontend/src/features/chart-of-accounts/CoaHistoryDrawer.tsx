import { useEffect, useState } from 'react';
import type { FC } from 'react';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Space,
  Spin,
  Table,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import api from '@/lib/api';
import { formatDateTime } from '@/lib/dateFormat';

const { Text } = Typography;

interface CoaHistoryAccount {
  id: number;
  code: string;
  name: string;
}

interface CoaAuditEntry {
  id: string;
  account_code: string;
  account_name: string;
  action: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  changed_fields: string[] | null;
  summary: string | null;
  performed_by_id: string | null;
  performed_by_name: string | null;
  source: string;
  created_at: string;
}

interface CoaAccountHistory {
  account_id: number;
  created: {
    at: string;
    by_id: string | null;
    by_name: string | null;
    source: string;
  } | null;
  last_modified: {
    at: string;
    by_id: string | null;
    by_name: string | null;
    source: string;
  } | null;
  total: number;
  entries: CoaAuditEntry[];
}

interface Props {
  account: CoaHistoryAccount | null;
  onClose: () => void;
}

function formatDate(value: string | null | undefined): string {
  return formatDateTime(value);
}

function formatValue(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value) ?? String(value);
  return String(value);
}

function actionColor(action: string): string {
  if (action.includes('CREATE')) return 'green';
  if (action === 'UPDATE' || action === 'IMPORT_UPDATE') return 'blue';
  if (action === 'TRANSFER') return 'purple';
  if (action === 'DEACTIVATE' || action === 'LOCK') return 'orange';
  if (action === 'SYSTEM_SYNC') return 'purple';
  return 'default';
}

function actorName(entry: CoaAuditEntry): string {
  return entry.performed_by_name || entry.performed_by_id || 'Unknown user';
}

const CoaHistoryDrawer: FC<Props> = ({ account, onClose }) => {
  const accountId = account?.id ?? null;
  const [history, setHistory] = useState<CoaAccountHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    if (accountId === null) {
      setHistory(null);
      setLoadError(false);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setHistory(null);
    setLoadError(false);
    setLoading(true);
    api
      .get<CoaAccountHistory>(`/accounting/coa/${accountId}/history`)
      .then(({ data }) => {
        if (active) setHistory(data);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accountId, reloadKey]);

  return (
    <Drawer
      title={
        account ? (
          <Space size={8} wrap>
            <span>Account history</span>
            <Text code>{account.code}</Text>
            <Text>{account.name}</Text>
          </Space>
        ) : (
          'Account history'
        )
      }
      width={640}
      open={account !== null}
      onClose={onClose}
      destroyOnHidden
    >
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <Spin />
        </div>
      ) : loadError ? (
        <Alert
          type="error"
          showIcon
          message="Could not load account history."
          action={
            <Button size="small" onClick={() => setReloadKey((key) => key + 1)}>
              Retry
            </Button>
          }
        />
      ) : !history || history.entries.length === 0 ? (
        <Empty description="No audit history is recorded for this account.">
          <Text type="secondary">
            Accounts created before audit logging was enabled may not have history.
          </Text>
        </Empty>
      ) : (
        <Space direction="vertical" size="large" style={{ width: '100%' }}>
          <Descriptions size="small" bordered column={1}>
            <Descriptions.Item label="Created">
              {history.created
                ? `${formatDate(history.created.at)} by ${
                    history.created.by_name || history.created.by_id || 'Unknown user'
                  }`
                : 'No creation event recorded'}
            </Descriptions.Item>
            <Descriptions.Item label="Last modified">
              {history.last_modified
                ? `${formatDate(history.last_modified.at)} by ${
                    history.last_modified.by_name ||
                    history.last_modified.by_id ||
                    'Unknown user'
                  }`
                : 'No modifications recorded'}
            </Descriptions.Item>
            <Descriptions.Item label="Events">{history.total}</Descriptions.Item>
          </Descriptions>

          <Timeline
            items={history.entries.map((entry) => {
              const fields = entry.changed_fields ?? [];
              const changes = fields.map((field) => ({
                key: field,
                field,
                oldValue: entry.old_values?.[field],
                newValue: entry.new_values?.[field],
              }));

              return {
                key: entry.id,
                color: actionColor(entry.action),
                children: (
                  <div style={{ paddingBottom: 8 }}>
                    <Space wrap size={[6, 4]}>
                      <Tag color={actionColor(entry.action)}>{entry.action}</Tag>
                      <Text type="secondary">{formatDate(entry.created_at)}</Text>
                    </Space>
                    <div style={{ margin: '6px 0' }}>
                      <Text strong>{actorName(entry)}</Text>
                      <Text type="secondary"> · {entry.source}</Text>
                    </div>
                    {entry.summary && <div style={{ marginBottom: 8 }}>{entry.summary}</div>}
                    {changes.length > 0 && (
                      <Table
                        size="small"
                        pagination={false}
                        dataSource={changes}
                        columns={[
                          { title: 'Field', dataIndex: 'field', width: '28%' },
                          {
                            title: 'Previous',
                            dataIndex: 'oldValue',
                            render: (value: unknown) => (
                              <Text type="secondary">{formatValue(value)}</Text>
                            ),
                          },
                          {
                            title: 'New',
                            dataIndex: 'newValue',
                            render: (value: unknown) => formatValue(value),
                          },
                        ]}
                      />
                    )}
                  </div>
                ),
              };
            })}
          />
        </Space>
      )}
    </Drawer>
  );
};

export default CoaHistoryDrawer;
