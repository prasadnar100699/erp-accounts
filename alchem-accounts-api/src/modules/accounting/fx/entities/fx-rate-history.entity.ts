// src/modules/accounting/fx/entities/fx-rate-history.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('fx_rate_history')
export class FxRateHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  company_key: number;

  // 'AP' | 'AR' | 'DAILY_RATE'
  @Column({ type: 'varchar', length: 20 })
  source_type: string;

  @Column({ type: 'int', nullable: true })
  source_invoice_id: number | null;

  @Column({ type: 'varchar', length: 10 })
  currency_code: string;

  // 'INVOICE' | 'PAYMENT' | 'REVALUATION'
  @Column({ type: 'varchar', length: 20 })
  rate_type: string;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  old_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6 })
  new_rate: number;

  @Column({ type: 'int', nullable: true })
  changed_by: number | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  change_reason: string | null;

  @CreateDateColumn()
  created_at: Date;
}