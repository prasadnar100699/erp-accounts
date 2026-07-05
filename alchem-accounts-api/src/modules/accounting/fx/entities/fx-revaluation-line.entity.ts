// src/modules/accounting/fx/entities/fx-revaluation-line.entity.ts
import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

/**
 * NOTE: The Python original's post_revaluation() only ever INSERTs
 * (run_id, source_invoice_id, party_key, old_rate, new_rate, foreign_amount,
 * variance), while get_fx_history_detail() SELECTs additional columns
 * (invoice_no, currency, invoice_amount, paid_amount, outstanding_amount,
 * invoice_fx_rate, payment_fx_rate, revaluation_rate, realized_fx,
 * unrealized_fx, total_fx, impact) that are never populated by that insert.
 * This is a pre-existing inconsistency in the source, not introduced here —
 * preserved as nullable columns so both call sites remain valid, but the
 * extra fields will read as NULL until the insert is fixed to populate them.
 */
@Entity('fx_revaluation_lines')
export class FxRevaluationLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  run_id: number;

  @Column({ type: 'int', nullable: true })
  source_invoice_id: number | null;

  @Column({ type: 'int', nullable: true })
  party_key: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  old_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  new_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  foreign_amount: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  variance: number | null;

  // --- columns read by get_fx_history_detail() but never written by
  // post_revaluation() in the Python source (see class-level note above) ---
  @Column({ type: 'varchar', length: 100, nullable: true })
  invoice_no: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  currency: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  invoice_amount: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  paid_amount: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  outstanding_amount: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  invoice_fx_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  payment_fx_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 6, nullable: true })
  revaluation_rate: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  realized_fx: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  unrealized_fx: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, nullable: true })
  total_fx: number | null;

  // 'GAIN' | 'LOSS'
  @Column({ type: 'varchar', length: 10, nullable: true })
  impact: string | null;
}