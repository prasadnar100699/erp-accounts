// src/modules/accounting/entities/coa-audit-log.entity.ts
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type CoaAuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'ACTIVATE'
  | 'DEACTIVATE'
  | 'LOCK'
  | 'UNLOCK'
  | 'IMPORT_CREATE'
  | 'IMPORT_UPDATE'
  | 'SYSTEM_SYNC';

/**
 * Append-only audit trail for the Chart of Accounts.
 * Deliberately NO foreign key to chart_of_accounts: history must survive even
 * if an account row is ever removed. code/name are snapshotted for that reason.
 */
@Entity('coa_audit_logs')
@Index('idx_coa_audit_account', ['account_id', 'created_at'])
@Index('idx_coa_audit_action', ['action'])
@Index('idx_coa_audit_user', ['performed_by_id'])
export class CoaAuditLog {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'int' })
  account_id: number;

  @Column({ type: 'varchar', length: 50 })
  account_code: string;

  @Column({ type: 'varchar', length: 255 })
  account_name: string;

  @Column({ type: 'varchar', length: 30 })
  action: CoaAuditAction;

  @Column({ type: 'simple-json', nullable: true })
  old_values: Record<string, any> | null;

  @Column({ type: 'simple-json', nullable: true })
  new_values: Record<string, any> | null;

  /** Names of the fields whose value actually changed. */
  @Column({ type: 'simple-json', nullable: true })
  changed_fields: string[] | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  summary: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  performed_by_id: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  performed_by_name: string | null;

  /** UI | IMPORT | SYSTEM */
  @Column({ type: 'varchar', length: 20, default: 'UI' })
  source: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip_address: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  user_agent: string | null;

  /** coa_import_batches.session_id / batch reference for bulk imports. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  batch_id: string | null;

  @CreateDateColumn({ type: 'datetime', precision: 6 })
  created_at: Date;
}
