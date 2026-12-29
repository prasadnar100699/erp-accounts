// src/modules/accounting/fx/entities/fx-revaluation-run.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('fx_revaluation_run')
export class FxRevaluationRun {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  company_key: number;

  // 'AP' | 'AR'
  @Column({ type: 'varchar', length: 10 })
  module: string;

  @Column({ type: 'date' })
  revaluation_date: string;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  total_gain: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  total_loss: number;

  // 'POSTED' | 'REVERSED'
  @Column({ type: 'varchar', length: 20 })
  status: string;

  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @CreateDateColumn()
  created_at: Date;

  @Column({ type: 'tinyint', default: 0 })
  reversed: number;

  @Column({ type: 'timestamp', nullable: true })
  reversed_at: Date | null;

  @Column({ type: 'int', nullable: true })
  reversal_journal_id: number | null;
}
