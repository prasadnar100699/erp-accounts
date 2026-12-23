// src/modules/accounting/coa/audit/coa-audit.types.ts

export type CoaAuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'TRANSFER'
  | 'ACTIVATE'
  | 'DEACTIVATE'
  | 'LOCK'
  | 'UNLOCK'
  | 'IMPORT_CREATE'
  | 'IMPORT_UPDATE'
  | 'SYSTEM_SYNC';

export interface AuditActor {
  id?: string | null;
  name?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  /** UI | IMPORT | SYSTEM */
  source?: 'UI' | 'IMPORT' | 'SYSTEM';
  batchId?: string | null;
}

export const SYSTEM_ACTOR: AuditActor = { name: 'SYSTEM', source: 'SYSTEM' };

/** Fields whose changes are written to the audit trail. */
export const TRACKED_FIELDS = [
  'code',
  'name',
  'description',
  'account_type',
  'normal_balance',
  'allow_posting',
  'is_group',
  'currency',
  'parent_id',
  'is_default_control',
  'is_active',
  'is_locked',
] as const;

const norm = (v: unknown) => (v === undefined || v === '' ? null : v);

export interface AuditDiff {
  oldValues: Record<string, any> | null;
  newValues: Record<string, any>;
  changed: string[];
}

/**
 * Compare two account snapshots on the tracked fields.
 * before === null means "creation": every non-null field is reported as new.
 */
export function diffTracked(
  before: Record<string, any> | null,
  after: Record<string, any>,
): AuditDiff {
  const oldValues: Record<string, any> = {};
  const newValues: Record<string, any> = {};
  const changed: string[] = [];

  for (const k of TRACKED_FIELDS) {
    const b = before ? norm(before[k]) : null;
    const a = norm(after[k]);
    if (before === null) {
      if (a !== null) {
        newValues[k] = a;
        changed.push(k);
      }
    } else if (b !== a) {
      oldValues[k] = b;
      newValues[k] = a;
      changed.push(k);
    }
  }

  return { oldValues: before === null ? null : oldValues, newValues, changed };
}
