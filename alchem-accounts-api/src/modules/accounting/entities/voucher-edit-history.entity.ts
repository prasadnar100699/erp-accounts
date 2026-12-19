import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type VoucherEditStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/**
 * Immutable audit record for a voucher edit request and its approval outcome.
 * Deliberately has no foreign keys so the audit trail remains available if a
 * related approval request or journal is later archived.
 */
@Entity('voucher_edit_history')
@Index('idx_voucher_edit_company_journal', ['company_key', 'journal_id', 'created_at'])
@Index('idx_voucher_edit_approval_request', ['approval_request_id'])
@Index('idx_voucher_edit_status', ['company_key', 'status'])
export class VoucherEditHistory {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'int' })
  company_key: number;

  @Column({ type: 'bigint' })
  journal_id: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  voucher_number: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  voucher_type: string | null;

  @Column({ type: 'int' })
  requested_by: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  requested_by_name: string | null;

  @Column({ type: 'varchar', length: 1000 })
  reason: string;

  @Column({ type: 'json' })
  before_values: Record<string, unknown>;

  @Column({ type: 'json' })
  proposed_values: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: ['PENDING', 'APPROVED', 'REJECTED'],
    default: 'PENDING',
  })
  status: VoucherEditStatus;

  @Column({ type: 'bigint', nullable: true })
  approval_request_id: string | null;

  @Column({ type: 'int', nullable: true })
  approved_by: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  approved_by_name: string | null;

  @Column({ type: 'datetime', nullable: true })
  approved_at: Date | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  approval_remarks: string | null;

  @Column({ type: 'datetime', nullable: true })
  applied_at: Date | null;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;
}
