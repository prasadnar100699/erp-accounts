// ─── Enums / Literal Unions ───────────────────────────────────────────────────

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'POST'
  | 'REVERSE'
  | 'APPROVE'
  | 'LOGIN'
  | 'LOGOUT'
  | 'EXPORT'
  | 'DOWNLOAD';

export type AuditStatus = 'SUCCESS' | 'WARNING' | 'FAILED' | 'PENDING';

export type AuditModule =
  | 'AP'
  | 'AR'
  | 'GL'
  | 'COA'
  | 'FX'
  | 'REPORTS'
  | 'VOUCHER'
  | 'SYSTEM'
  | 'AUTHENTICATION'
  | 'CONFIGURATION'
  | 'INTEGRATION';

export type EventCategory =
  | 'FINANCIAL'
  | 'MASTER_DATA'
  | 'SYSTEM_ACTIVITY'
  | 'SECURITY';

// ─── Core record ──────────────────────────────────────────────────────────────

export interface ChangedField {
  field: string;
  oldValue: string | number | null;
  newValue: string | number | null;
}

export interface TimelineStep {
  label: string;
  timestamp: string;
  status: AuditStatus;
}

export interface AuditLogEntry {
  id: number;
  timestamp: string; // ISO
  user: string;
  userId: number;
  module: AuditModule;
  entityType: string;
  entityId: string;
  referenceNumber: string | null;
  action: AuditAction;
  status: AuditStatus;
  company: string;
  fiscalPeriod: string;
  ipAddress: string;
  browser: string;
  os: string;
  sessionId: string;
  correlationId: string;
  eventCategory: EventCategory;
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  changedFields: ChangedField[];
  remarks: string | null;
  timeline: TimelineStep[];
}

// ─── Summary / KPI ────────────────────────────────────────────────────────────

export interface AuditStatusSummary {
  total_logs: number;
  today_count: number;
  financial_events_count: number;
  configuration_changes_count: number;
  failed_operations_count: number;
  login_events_count: number;
  log_integrity: 'VERIFIED' | 'UNVERIFIED';
  retention_policy_years: number;
  last_synchronized: string; // ISO
}

// ─── Filters ──────────────────────────────────────────────────────────────────

export interface AuditFilterState {
  search: string;
  dateRange: [string, string] | null;
  module: AuditModule | null;
  entityType: string | null;
  action: AuditAction | null;
  user: string | null;
  company: string | null;
  fiscalPeriod: string | null;
  status: AuditStatus | null;
  eventCategory: EventCategory | null;
}

export const DEFAULT_AUDIT_FILTERS: AuditFilterState = {
  search: '',
  dateRange: null,
  module: null,
  entityType: null,
  action: null,
  user: null,
  company: null,
  fiscalPeriod: null,
  status: null,
  eventCategory: null,
};

// ─── Query / Response ─────────────────────────────────────────────────────────

export interface AuditLogQuery extends AuditFilterState {
  page: number;
  pageSize: number;
  sortField?: string;
  sortOrder?: 'ascend' | 'descend';
}

export interface AuditLogPage {
  data: AuditLogEntry[];
  total: number;
}

export type ExportFormat = 'excel' | 'csv' | 'pdf' | 'json';