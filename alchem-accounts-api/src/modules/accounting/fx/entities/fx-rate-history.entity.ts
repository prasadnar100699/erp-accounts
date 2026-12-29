// src/modules/accounting/fx/entities/fx-rate-history.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('fx_rate_history')
export class FxRateHistory {
  // Real column name is history_id, not id.
  @PrimaryGeneratedColumn()
  history_id: number;

  @Column({ type: 'bigint' })
  company_key: number;

  @Column({ type: 'varchar', length: 20 })
  source_type: string;

  @Column({ type: 'bigint', nullable: true })
  source_invoice_id: number | null;

  @Column({ type: 'varchar', length: 10 })
  currency_code: string;

  @Column({ type: 'varchar', length: 20 })
  rate_type: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  old_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  new_rate: number | null;

  @Column({ type: 'bigint', nullable: true })
  changed_by: number | null;

  @Column({ type: 'text', nullable: true })
  change_reason: string | null;

  @CreateDateColumn()
  created_at: Date;
}
