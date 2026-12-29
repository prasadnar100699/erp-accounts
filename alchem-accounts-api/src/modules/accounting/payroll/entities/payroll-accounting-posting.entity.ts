import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'payroll_accounting_posting' })
@Index('uq_payroll_posting_source_period', ['company_key', 'payroll_year', 'payroll_month', 'posting_type'], { unique: true })
@Index('idx_payroll_posting_mapping', ['mapping_id'])
export class PayrollAccountingPosting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  company_key: string;

  @Column({ type: 'int' })
  payroll_year: number;

  @Column({ type: 'int' })
  payroll_month: number;

  @Column({ type: 'varchar', length: 30 })
  posting_type: string;

  @Column({ type: 'bigint', unsigned: true })
  mapping_id: string;

  @Column({ type: 'int', unsigned: true })
  mapping_version: number;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  journal_entry_id: string | null;

  @Column({ type: 'varchar', length: 30, default: 'PREVIEWED' })
  status: string;

  @Column({ type: 'decimal', precision: 20, scale: 4, default: 0 })
  total_debit: string;

  @Column({ type: 'decimal', precision: 20, scale: 4, default: 0 })
  total_credit: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  reversed_by_posting_id: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  created_by: string | null;

  @CreateDateColumn({ type: 'timestamp', precision: 0, default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;

  @Column({ type: 'timestamp', precision: 0, nullable: true })
  posted_at: Date | null;
}
