import React from 'react';
import { Descriptions, Divider, Drawer, Empty, Skeleton, Table, Tag, Timeline, Typography } from 'antd';
import dayjs from 'dayjs';

import type { AuditLogEntry } from '../types/audit.types';
import { ActionTag, ModuleTag, STATUS_CONFIG, StatusBadge } from './auditDisplay';

const { Text, Title } = Typography;

interface Props {
  open: boolean;
  loading: boolean;
  entry: AuditLogEntry | null;
  onClose: () => void;
}

const jsonViewerStyle: React.CSSProperties = {
  background: '#1f1f1f',
  color: '#d4d4d4',
  borderRadius: 6,
  padding: 12,
  fontSize: 12,
  fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  maxHeight: 220,
  overflow: 'auto',
  whiteSpace: 'pre-wrap',
  margin: 0,
};

const AuditDetailDrawer: React.FC<Props> = ({ open, loading, entry, onClose }) => {
  return (
    <Drawer
      title={
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          Audit Log Detail
          {entry && <Tag>#{entry.id}</Tag>}
        </span>
      }
      width={560}
      open={open}
      onClose={onClose}
      destroyOnClose
    >
      {loading || !entry ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* ── General Information ── */}
          <div>
            <Title level={5} style={{ marginBottom: 12 }}>General Information</Title>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label="Timestamp" span={2}>
                {dayjs(entry.timestamp).format('DD MMM YYYY, HH:mm:ss')}
              </Descriptions.Item>
              <Descriptions.Item label="User">{entry.user}</Descriptions.Item>
              <Descriptions.Item label="Module"><ModuleTag module={entry.module} /></Descriptions.Item>
              <Descriptions.Item label="Entity">{entry.entityType}</Descriptions.Item>
              <Descriptions.Item label="Entity ID"><Text code>{entry.entityId}</Text></Descriptions.Item>
              <Descriptions.Item label="Reference No." span={2}>
                {entry.referenceNumber ? <Text code>{entry.referenceNumber}</Text> : <Text type="secondary">—</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Action"><ActionTag action={entry.action} /></Descriptions.Item>
              <Descriptions.Item label="Status"><StatusBadge status={entry.status} /></Descriptions.Item>
              <Descriptions.Item label="Company" span={2}>{entry.company}</Descriptions.Item>
              <Descriptions.Item label="Fiscal Period">{entry.fiscalPeriod}</Descriptions.Item>
              <Descriptions.Item label="IP Address"><Text code>{entry.ipAddress}</Text></Descriptions.Item>
              <Descriptions.Item label="Browser">{entry.browser}</Descriptions.Item>
              <Descriptions.Item label="Operating System">{entry.os}</Descriptions.Item>
              <Descriptions.Item label="Session ID"><Text code>{entry.sessionId}</Text></Descriptions.Item>
              <Descriptions.Item label="Correlation ID"><Text code>{entry.correlationId}</Text></Descriptions.Item>
            </Descriptions>
          </div>

          {/* ── Change Summary ── */}
          <div>
            <Title level={5} style={{ marginBottom: 12 }}>Change Summary</Title>
            <Tag color={STATUS_CONFIG[entry.status].color} style={{ fontSize: 12 }}>
              {entry.action.charAt(0) + entry.action.slice(1).toLowerCase()}d — {STATUS_CONFIG[entry.status].label}
            </Tag>
          </div>

          {/* ── Old / New Value ── */}
          {(entry.oldValue || entry.newValue) && (
            <div>
              <Title level={5} style={{ marginBottom: 12 }}>Old Value</Title>
              <pre style={jsonViewerStyle}>
                {entry.oldValue ? JSON.stringify(entry.oldValue, null, 2) : '// no prior value'}
              </pre>
              <Title level={5} style={{ margin: '12px 0' }}>New Value</Title>
              <pre style={jsonViewerStyle}>
                {entry.newValue ? JSON.stringify(entry.newValue, null, 2) : '// no new value'}
              </pre>
            </div>
          )}

          {/* ── Changed Fields ── */}
          {entry.changedFields.length > 0 && (
            <div>
              <Title level={5} style={{ marginBottom: 12 }}>Changed Fields</Title>
              <Table
                size="small"
                pagination={false}
                rowKey="field"
                dataSource={entry.changedFields}
                columns={[
                  { title: 'Field', dataIndex: 'field', width: '30%' },
                  {
                    title: 'Old Value',
                    dataIndex: 'oldValue',
                    render: (v) => <Text type="secondary">{String(v ?? '—')}</Text>,
                  },
                  {
                    title: 'New Value',
                    dataIndex: 'newValue',
                    render: (v) => <Text mark>{String(v ?? '—')}</Text>,
                  },
                ]}
              />
            </div>
          )}

          {/* ── Remarks ── */}
          {entry.remarks && (
            <div>
              <Title level={5} style={{ marginBottom: 8 }}>Remarks</Title>
              <Text type="danger">{entry.remarks}</Text>
            </div>
          )}

          <Divider style={{ margin: '4px 0' }} />

          {/* ── Timeline ── */}
          <div>
            <Title level={5} style={{ marginBottom: 12 }}>Timeline</Title>
            {entry.timeline.length ? (
              <Timeline
                items={entry.timeline.map((step) => ({
                  color: STATUS_CONFIG[step.status].color,
                  children: (
                    <>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{step.label}</div>
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        {dayjs(step.timestamp).format('DD MMM YYYY, HH:mm:ss')}
                      </Text>
                    </>
                  ),
                }))}
              />
            ) : (
              <Empty description="No timeline events" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
};

export default AuditDetailDrawer;
