import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'payroll_accounting_mapping' })
@Index('idx_payroll_mapping_company_status', ['company_key', 'status'])
@Index('idx_payroll_mapping_effective', ['company_key', 'effective_from', 'effective_to'])
export class PayrollAccountingMapping {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  company_key: string;

  @Column({ type: 'varchar', length: 150 })
  mapping_name: string;

  @Column({ type: 'int', unsigned: true })
  mapping_version: number;

  @Column({ type: 'date' })
  effective_from: string;

  @Column({ type: 'date', nullable: true })
  effective_to: string | null;

  @Column({ type: 'varchar', length: 30, default: 'DRAFT' })
  status: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  created_by: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  approved_by: string | null;

  @Column({ type: 'timestamp', precision: 0, nullable: true })
  approved_at: Date | null;

  @Column({ type: 'text', nullable: true })
  rejection_reason: string | null;

  @CreateDateColumn({ type: 'timestamp', precision: 0, default: () => 'CURRENT_TIMESTAMP' })
  created_at: Date;

  @UpdateDateColumn({
    type: 'timestamp',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at: Date;
}
