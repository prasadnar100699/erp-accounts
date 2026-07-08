import type {
  AuditLogEntry,
  AuditLogPage,
  AuditLogQuery,
  AuditStatusSummary,
  ExportFormat,
} from '../types/audit.types';

const API_BASE = '/api/v1/audit'; // ← Correct base path

function buildQueryParams(query: AuditLogQuery): URLSearchParams {
  const params = new URLSearchParams();

  if (query.search?.trim()) params.append('search', query.search.trim());
  if (query.dateRange?.length === 2) {
    params.append('fromDate', query.dateRange[0]);
    params.append('toDate', query.dateRange[1]);
  }
  if (query.module) params.append('module', query.module);
  if (query.entityType) params.append('entityType', query.entityType);
  if (query.action) params.append('action', query.action);
  if (query.user) params.append('userId', query.user); // backend expects userId
  if (query.company) params.append('company', String(query.company));
  if (query.fiscalPeriod) params.append('fiscalPeriodId', query.fiscalPeriod);
  if (query.status) params.append('status', query.status);
  if (query.eventCategory) params.append('eventCategory', query.eventCategory);

  params.append('page', (query.page || 1).toString());
  params.append('limit', (query.pageSize || 20).toString()); // backend uses 'limit'

  if (query.sortField) params.append('sortBy', query.sortField);
  if (query.sortOrder) params.append('sortOrder', query.sortOrder.toUpperCase());

  return params;
}

export async function fetchAuditStatusSummary(): Promise<AuditStatusSummary> {
  const res = await fetch(`${API_BASE}/summary`);
  if (!res.ok) throw new Error('Failed to fetch summary');
  return res.json();
}

export async function fetchAuditLogs(query: AuditLogQuery): Promise<AuditLogPage> {
  const params = buildQueryParams(query);
  const res = await fetch(`${API_BASE}?${params.toString()}`);

  if (!res.ok) throw new Error('Failed to fetch audit logs');
  return res.json();
}

export async function fetchAuditLogById(id: string): Promise<AuditLogEntry | null> {
  const res = await fetch(`${API_BASE}/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Failed to fetch detail');
  return res.json();
}

export async function exportAuditLogs(
  query: AuditLogQuery,
  format: ExportFormat
): Promise<{ url: string; filename: string }> {
  const params = buildQueryParams(query);
  params.append('format', format);

  const res = await fetch(`${API_BASE}/export?${params.toString()}`);
  if (!res.ok) throw new Error('Export failed');
  return res.json();
}

// Static options (you can make these dynamic later)
export const AUDIT_FILTER_OPTIONS = {
  modules: ['GL', 'AP', 'AR', 'FX', 'EXPENSES', 'SYNC', 'SYSTEM'] as const,
  actions: ['CREATE', 'POST', 'UPDATE', 'SYNC', 'CONFIRM', 'REVERSE'] as const,
  statuses: ['SUCCESS', 'FAILED', 'WARNING', 'PENDING'] as const,
  categories: ['FINANCIAL', 'MASTER_DATA', 'SYSTEM_ACTIVITY', 'SECURITY'] as const,
  users: [],
  companies: [],
  fiscalPeriods: [],
  entityTypes: [],
};