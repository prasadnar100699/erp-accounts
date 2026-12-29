// src/modules/accounting/fx/entities/fx-revaluation-line.entity.ts
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

/**
 * Trimmed to exactly match the real fx_revaluation_lines table (9 columns).
 * Earlier version invented extra columns (invoice_no, currency,
 * invoice_amount, etc.) that don't exist on this table — those were removed
 * since they would crash any query going through this entity. Enriched
 * display fields for FX history detail are now resolved by joining back to
 * ap_invoice_state / ar_invoice_state at read time instead, in
 * FxRevaluationService.getFxHistoryDetail().
 */
@Entity('fx_revaluation_lines')
export class FxRevaluationLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'bigint', nullable: true })
  run_id: number | null;

  @Column({ type: 'bigint', nullable: true })
  source_invoice_id: number | null;

  @Column({ type: 'bigint', nullable: true })
  party_key: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  old_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  new_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  foreign_amount: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  variance: number | null;

  @Column({ type: 'datetime', nullable: true })
  created_at: Date;
}
