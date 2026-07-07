import React from 'react';
import { Button, Empty, Table, Tooltip, Typography } from 'antd';
import { EyeOutlined } from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import dayjs from 'dayjs';

import type { AuditLogEntry } from '../types/audit.types';
import { ActionTag, ModuleTag, StatusBadge } from './auditDisplay';

const { Text } = Typography;

interface Props {
  data: AuditLogEntry[];
  total: number;
  loading: boolean;
  page: number;
  pageSize: number;
  onView: (row: AuditLogEntry) => void;
  onTableChange: (
    pagination: TablePaginationConfig,
    sorter: SorterResult<AuditLogEntry> | SorterResult<AuditLogEntry>[],
  ) => void;
}

const AuditTable: React.FC<Props> = ({ data, total, loading, page, pageSize, onView, onTableChange }) => {
  const columns: ColumnsType<AuditLogEntry> = [
    {
      title: 'Timestamp',
      dataIndex: 'timestamp',
      key: 'timestamp',
      width: 160,
      fixed: 'left',
      sorter: true,
      render: (v: string) => (
        <div>
          <div style={{ fontSize: 12 }}>{dayjs(v).format('DD MMM YYYY')}</div>
          <Text type="secondary" style={{ fontSize: 11 }}>{dayjs(v).format('HH:mm:ss')}</Text>
        </div>
      ),
    },
    {
      title: 'User',
      dataIndex: 'user',
      key: 'user',
      width: 150,
      sorter: true,
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Module',
      dataIndex: 'module',
      key: 'module',
      width: 130,
      render: (v: AuditLogEntry['module']) => <ModuleTag module={v} />,
    },
    {
      title: 'Entity',
      dataIndex: 'entityType',
      key: 'entityType',
      width: 140,
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Reference No.',
      dataIndex: 'referenceNumber',
      key: 'referenceNumber',
      width: 150,
      render: (v: string | null) => (v ? <Text code style={{ fontSize: 12 }}>{v}</Text> : <Text type="secondary">—</Text>),
    },
    {
      title: 'Action',
      dataIndex: 'action',
      key: 'action',
      width: 110,
      render: (v: AuditLogEntry['action']) => <ActionTag action={v} />,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: (v: AuditLogEntry['status']) => <StatusBadge status={v} />,
    },
    {
      title: 'Company',
      dataIndex: 'company',
      key: 'company',
      width: 180,
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Fiscal Period',
      dataIndex: 'fiscalPeriod',
      key: 'fiscalPeriod',
      width: 140,
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'IP Address',
      dataIndex: 'ipAddress',
      key: 'ipAddress',
      width: 130,
      render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text>,
    },
    {
      title: 'Details',
      key: 'details',
      width: 80,
      fixed: 'right',
      render: (_: unknown, row: AuditLogEntry) => (
        <Tooltip title="View Details">
          <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => onView(row)} />
        </Tooltip>
      ),
    },
  ];

  return (
    <Table<AuditLogEntry>
      columns={columns}
      dataSource={data}
      rowKey="id"
      loading={loading}
      size="small"
      sticky
      scroll={{ x: 1500 }}
      locale={{
        emptyText: <Empty description="No audit records found." image={Empty.PRESENTED_IMAGE_SIMPLE} />,
      }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        showTotal: (t, range) => `${range[0]}–${range[1]} of ${t} records`,
      }}
      onChange={(pagination, _filters, sorter) => onTableChange(pagination, sorter as any)}
    />
  );
};

export default AuditTable;