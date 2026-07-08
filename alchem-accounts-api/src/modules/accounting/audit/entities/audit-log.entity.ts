import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'entity_type', type: 'varchar', length: 64 })
  entityType: string;

  @Column({ name: 'entity_id', type: 'int' })
  entityId: number;

  @Column({ type: 'varchar', length: 64 })
  action: string;

  @Column({ name: 'old_value', type: 'json', nullable: true })
  oldValue?: Record<string, any> | null;

  @Column({ name: 'new_value', type: 'json', nullable: true })
  newValue?: Record<string, any> | null;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ name: 'fiscal_period_id', type: 'int', nullable: true })
  fiscalPeriodId?: number;

  @CreateDateColumn({ name: 'timestamp', type: 'datetime' })
  timestamp: Date;
}
