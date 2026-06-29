// src/modules/accounting/ar/entities/ar-audit-log.entity.ts

import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('ar_audit_logs')
export class ARAuditLog {
  @PrimaryGeneratedColumn({ name: 'log_id' })
  log_id: number;

  @Column({ nullable: true })
  receipt_id?: number;

  @Column()
  action: string;

  @Column()
  entity_type: string;

  @Column()
  entity_id: number;

  @Column()
  performed_by: string;

  @Column({ type: 'text', nullable: true })
  change_description?: string;

  @Column({ type: 'datetime', default: () => 'CURRENT_TIMESTAMP' })
  performed_at: Date;
}