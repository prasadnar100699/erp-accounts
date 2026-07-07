import type {
  AuditLogEntry,
  AuditLogPage,
  AuditLogQuery,
  AuditStatusSummary,
  AuditModule,
  AuditAction,
  AuditStatus,
  EventCategory,
  ExportFormat,
} from '../types/audit.types';

// ────────────────────────────────────────────────────────────────────────────
// NOTE: This file is structured the same way as `accountingPostingApi.ts` —
// each export is a thin async function that (today) resolves against an
// in-memory mock dataset, and (once the backend endpoint exists) becomes a
// one-line `apiClient.get('/audit-trail/...')` call. Swap the body of each
// function below; the component layer does not need to change.
// ────────────────────────────────────────────────────────────────────────────

const MODULES: AuditModule[] = [
  'AP', 'AR', 'GL', 'COA', 'FX', 'REPORTS', 'VOUCHER', 'SYSTEM', 'AUTHENTICATION', 'CONFIGURATION', 'INTEGRATION',
];

const ACTIONS: AuditAction[] = [
  'CREATE', 'UPDATE', 'DELETE', 'POST', 'REVERSE', 'APPROVE', 'LOGIN', 'LOGOUT', 'EXPORT', 'DOWNLOAD',
];

const STATUSES: AuditStatus[] = ['SUCCESS', 'WARNING', 'FAILED', 'PENDING'];

const CATEGORIES: EventCategory[] = ['FINANCIAL', 'MASTER_DATA', 'SYSTEM_ACTIVITY', 'SECURITY'];

const USERS = [
  'prasad.kulkarni', 'anita.deshmukh', 'ravi.shah', 'meera.iyer', 'suresh.patil', 'system.scheduler',
];

const COMPANIES = ['Alchem Industries Pvt Ltd', 'Tej Agrotech Ltd', 'Alchem Exports FZE'];

const FISCAL_PERIODS = ['FY2025-26 / P03', 'FY2025-26 / P02', 'FY2025-26 / P01', 'FY2024-25 / P12'];

const ENTITY_TYPES: Record<AuditModule, string[]> = {
  AP: ['Agent Invoice', 'Agent Payment', 'Bank Slip'],
  AR: ['Receipt', 'Sales Invoice', 'Credit Note'],
  GL: ['Journal Entry', 'General Ledger Entry'],
  COA: ['Ledger Account', 'Account Group'],
  FX: ['FX Revaluation', 'Exchange Rate'],
  REPORTS: ['Trial Balance', 'P&L Statement', 'Balance Sheet'],
  VOUCHER: ['Payment Voucher', 'Receipt Voucher', 'Contra Voucher'],
  SYSTEM: ['Scheduled Job', 'Data Sync'],
  AUTHENTICATION: ['User Session', 'Password Reset'],
  CONFIGURATION: ['Company Master', 'Site Master', 'Numbering Series'],
  INTEGRATION: ['Bank Feed', 'GST Portal Sync'],
};

const REF_PREFIX: Record<AuditModule, string> = {
  AP: 'AP', AR: 'AR', GL: 'JE', COA: 'COA', FX: 'FX', REPORTS: 'RPT',
  VOUCHER: 'PV', SYSTEM: 'SYS', AUTHENTICATION: 'AUTH', CONFIGURATION: 'CFG', INTEGRATION: 'INT',
};

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function pick<T>(arr: T[], rnd: () => number): T {
  return arr[Math.floor(rnd() * arr.length)];
}

function pad(n: number, width = 5): string {
  return String(n).padStart(width, '0');
}

function buildTimeline(action: AuditAction, status: AuditStatus, ts: Date): { label: string; timestamp: string; status: AuditStatus }[] {
  const steps: { label: string; timestamp: string; status: AuditStatus }[] = [];
  const base = ts.getTime();
  const add = (label: string, offsetMin: number, stepStatus: AuditStatus = 'SUCCESS') =>
    steps.push({ label, timestamp: new Date(base + offsetMin * 60000).toISOString(), status: stepStatus });

  switch (action) {
    case 'CREATE':
      add('Record Created', 0);
      break;
    case 'UPDATE':
      add('Record Created', -120);
      add('Record Updated', 0);
      break;
    case 'POST':
      add('Record Created', -60);
      add('Submitted for Posting', -10);
      add('Journal Posted', 0, status);
      break;
    case 'REVERSE':
      add('Record Created', -1440);
      add('Journal Posted', -60);
      add('Reversal Initiated', -5);
      add('Journal Reversed', 0, status);
      break;
    case 'APPROVE':
      add('Submitted for Approval', -30);
      add('Approved', 0, status);
      break;
    case 'DELETE':
      add('Record Created', -300);
      add('Record Deleted', 0, status);
      break;
    case 'LOGIN':
      add('Login Attempt', 0, status);
      break;
    case 'LOGOUT':
      add('Session Ended', 0);
      break;
    case 'EXPORT':
    case 'DOWNLOAD':
      add('Export Requested', -1);
      add('File Generated', 0, status);
      break;
    default:
      add('Event Recorded', 0, status);
  }
  return steps;
}

function generateMockDataset(count: number): AuditLogEntry[] {
  const rnd = seededRandom(42);
  const now = Date.now();
  const rows: AuditLogEntry[] = [];

  for (let i = 1; i <= count; i++) {
    const module = pick(MODULES, rnd);
    const action = pick(ACTIONS, rnd);
    const rawStatus = rnd();
    const status: AuditStatus = rawStatus < 0.72 ? 'SUCCESS' : rawStatus < 0.85 ? 'WARNING' : rawStatus < 0.95 ? 'FAILED' : 'PENDING';
    const entityType = pick(ENTITY_TYPES[module], rnd);
    const minutesAgo = Math.floor(rnd() * 60 * 24 * 45); // up to 45 days back
    const ts = new Date(now - minutesAgo * 60000);
    const user = module === 'SYSTEM' ? 'system.scheduler' : pick(USERS, rnd);
    const category: EventCategory =
      module === 'AUTHENTICATION' ? 'SECURITY' :
      module === 'CONFIGURATION' ? 'MASTER_DATA' :
      module === 'SYSTEM' || module === 'INTEGRATION' ? 'SYSTEM_ACTIVITY' :
      pick(CATEGORIES, rnd);

    const changedFields = action === 'UPDATE' || action === 'REVERSE'
      ? [
          { field: 'status', oldValue: 'DRAFT', newValue: status === 'FAILED' ? 'FAILED' : 'POSTED' },
          { field: 'amount', oldValue: (rnd() * 100000).toFixed(2), newValue: (rnd() * 100000).toFixed(2) },
        ]
      : [];

    rows.push({
      id: i,
      timestamp: ts.toISOString(),
      user,
      userId: USERS.indexOf(user) + 1,
      module,
      entityType,
      entityId: pad(i),
      referenceNumber: action === 'LOGIN' || action === 'LOGOUT' ? null : `${REF_PREFIX[module]}-${new Date(ts).getFullYear()}-${pad(i, 4)}`,
      action,
      status,
      company: pick(COMPANIES, rnd),
      fiscalPeriod: pick(FISCAL_PERIODS, rnd),
      ipAddress: `10.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}`,
      browser: pick(['Chrome 126', 'Edge 125', 'Firefox 127', 'Safari 17'], rnd),
      os: pick(['Windows 11', 'Windows 10', 'macOS 14', 'Ubuntu 24.04'], rnd),
      sessionId: `sess_${pad(i, 8)}`,
      correlationId: `corr_${pad(i, 8)}`,
      eventCategory: category,
      oldValue: changedFields.length ? { status: 'DRAFT', amount: changedFields[1].oldValue } : null,
      newValue: changedFields.length ? { status: status === 'FAILED' ? 'FAILED' : 'POSTED', amount: changedFields[1].newValue } : null,
      changedFields,
      remarks: status === 'FAILED' ? 'Posting failed — unmapped ledger account for this transaction type.' : null,
      timeline: buildTimeline(action, status, ts),
    });
  }

  return rows.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

const MOCK_DATASET = generateMockDataset(238);

function matchesQuery(row: AuditLogEntry, q: AuditLogQuery): boolean {
  if (q.search) {
    const needle = q.search.toLowerCase();
    const haystack = [
      row.user, row.referenceNumber, row.entityId, row.ipAddress, row.sessionId,
    ].filter(Boolean).join(' ').toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (q.module && row.module !== q.module) return false;
  if (q.entityType && row.entityType !== q.entityType) return false;
  if (q.action && row.action !== q.action) return false;
  if (q.user && row.user !== q.user) return false;
  if (q.company && row.company !== q.company) return false;
  if (q.fiscalPeriod && row.fiscalPeriod !== q.fiscalPeriod) return false;
  if (q.status && row.status !== q.status) return false;
  if (q.eventCategory && row.eventCategory !== q.eventCategory) return false;
  if (q.dateRange) {
    const t = new Date(row.timestamp).getTime();
    const [start, end] = q.dateRange;
    if (t < new Date(start).getTime() || t > new Date(end).getTime()) return false;
  }
  return true;
}

function simulateLatency<T>(value: T, ms = 350): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function fetchAuditStatusSummary(): Promise<AuditStatusSummary> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const summary: AuditStatusSummary = {
    total_logs: MOCK_DATASET.length,
    today_count: MOCK_DATASET.filter((r) => new Date(r.timestamp) >= todayStart).length,
    financial_events_count: MOCK_DATASET.filter((r) => r.eventCategory === 'FINANCIAL').length,
    configuration_changes_count: MOCK_DATASET.filter((r) => r.eventCategory === 'MASTER_DATA').length,
    failed_operations_count: MOCK_DATASET.filter((r) => r.status === 'FAILED').length,
    login_events_count: MOCK_DATASET.filter((r) => r.action === 'LOGIN').length,
    log_integrity: 'VERIFIED',
    retention_policy_years: 7,
    last_synchronized: new Date().toISOString(),
  };

  return simulateLatency(summary);
}

export async function fetchAuditLogs(query: AuditLogQuery): Promise<AuditLogPage> {
  const filtered = MOCK_DATASET.filter((row) => matchesQuery(row, query));

  const sorted = query.sortField
    ? [...filtered].sort((a, b) => {
        const av = (a as any)[query.sortField!];
        const bv = (b as any)[query.sortField!];
        const cmp = String(av).localeCompare(String(bv));
        return query.sortOrder === 'ascend' ? cmp : -cmp;
      })
    : filtered;

  const start = (query.page - 1) * query.pageSize;
  const page = sorted.slice(start, start + query.pageSize);

  return simulateLatency({ data: page, total: filtered.length });
}

export async function fetchAuditLogById(id: number): Promise<AuditLogEntry | null> {
  const row = MOCK_DATASET.find((r) => r.id === id) ?? null;
  return simulateLatency(row, 150);
}

export async function exportAuditLogs(query: AuditLogQuery, format: ExportFormat): Promise<{ url: string; filename: string }> {
  const filename = `audit-trail-export-${Date.now()}.${format === 'excel' ? 'xlsx' : format}`;
  // Real implementation: POST query + format to /audit-trail/export and receive a signed download URL.
  return simulateLatency({ url: '#', filename }, 500);
}

export const AUDIT_FILTER_OPTIONS = {
  modules: MODULES,
  actions: ACTIONS,
  statuses: STATUSES,
  categories: CATEGORIES,
  users: USERS,
  companies: COMPANIES,
  fiscalPeriods: FISCAL_PERIODS,
  entityTypes: Array.from(new Set(MODULES.flatMap((m) => ENTITY_TYPES[m]))),
};