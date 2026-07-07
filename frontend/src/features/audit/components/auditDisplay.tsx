import React from 'react';
import { Tag, Badge } from 'antd';
import type { AuditAction, AuditModule, AuditStatus } from '../types/audit.types';

export const MODULE_TAG_COLOR: Record<AuditModule, string> = {
  AP: 'blue',
  AR: 'purple',
  GL: 'green',
  COA: 'cyan',
  FX: 'gold',
  REPORTS: 'geekblue',
  VOUCHER: 'magenta',
  SYSTEM: 'default',
  AUTHENTICATION: 'volcano',
  CONFIGURATION: 'orange',
  INTEGRATION: 'lime',
};

export const MODULE_LABEL: Record<AuditModule, string> = {
  AP: 'AP',
  AR: 'AR',
  GL: 'General Ledger',
  COA: 'COA',
  FX: 'FX',
  REPORTS: 'Reports',
  VOUCHER: 'Voucher',
  SYSTEM: 'System',
  AUTHENTICATION: 'Authentication',
  CONFIGURATION: 'Configuration',
  INTEGRATION: 'Integration',
};

export const ACTION_TAG_COLOR: Record<AuditAction, string> = {
  CREATE: 'green',
  UPDATE: 'blue',
  DELETE: 'red',
  POST: 'cyan',
  REVERSE: 'orange',
  APPROVE: 'purple',
  LOGIN: 'geekblue',
  LOGOUT: 'default',
  EXPORT: 'gold',
  DOWNLOAD: 'lime',
};

export const STATUS_CONFIG: Record<AuditStatus, { color: string; badge: 'success' | 'warning' | 'error' | 'processing' | 'default'; label: string }> = {
  SUCCESS: { color: '#52c41a', badge: 'success', label: 'Success' },
  WARNING: { color: '#fa8c16', badge: 'warning', label: 'Warning' },
  FAILED: { color: '#cf1322', badge: 'error', label: 'Failed' },
  PENDING: { color: '#1677ff', badge: 'processing', label: 'Pending' },
};

export const ModuleTag: React.FC<{ module: AuditModule }> = ({ module }) => (
  <Tag color={MODULE_TAG_COLOR[module]} style={{ fontSize: 11 }}>
    {MODULE_LABEL[module]}
  </Tag>
);

export const ActionTag: React.FC<{ action: AuditAction }> = ({ action }) => (
  <Tag color={ACTION_TAG_COLOR[action]} style={{ fontSize: 11 }}>
    {action}
  </Tag>
);

export const StatusBadge: React.FC<{ status: AuditStatus }> = ({ status }) => {
  const cfg = STATUS_CONFIG[status];
  return <Badge status={cfg.badge} text={cfg.label} />;
};