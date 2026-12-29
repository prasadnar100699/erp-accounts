import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'payroll_accounting_mapping_approval' })
@Index('idx_payroll_mapping_approval_mapping', ['mapping_id'])
export class PayrollAccountingMappingApproval {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: string;

  @Column({ type: 'bigint', unsigned: true })
  mapping_id: string;

  @Column({ type: 'varchar', length: 30 })
  action: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  actor_user_id: string | null;

  @Column({ type: 'text', nullable: true })
  comments: string | null;

  @CreateDateColumn({ name: 'acted_at', type: 'timestamp', precision: 0, default: () => 'CURRENT_TIMESTAMP' })
  acted_at: Date;
}
