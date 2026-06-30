// src/modules/accounting/entities/ar-manual-adjustment.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('ar_manual_adjustmentss')
export class ARManualAdjustment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'bigint' })
  client_id: number;

  @Column({ type: 'varchar', length: 50 })
  company_key: string;

  @Column({ type: 'decimal', precision: 19, scale: 4 })
  adjusted_amount: number;

  @Column({ type: 'varchar', length: 20 })
  from_type: string; // 'ADVANCE' | 'ON_ACCOUNT'

  @Column({ type: 'bigint' })
  to_invoice_state_id: number;

  @Column({ type: 'date' })
  adjustment_date: Date;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remarks: string | null;

  @Column({ type: 'varchar', length: 100 })
  created_by: string;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id: number | null;
}