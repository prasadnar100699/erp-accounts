// src/modules/accounting/coa-import/entities/coa-import-batch.entity.ts
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type CoaImportBatchStatus =
  | 'DRAFT'
  | 'READY'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type CoaImportBatchType = 'SUPPLIER' | 'CLIENT' | 'GENERAL';

/**
 * Durable record of a party COA import session / completed batch.
 * Links the single opening journal (if any) for audit and idempotency.
 */
@Entity('coa_import_batch')
export class CoaImportBatch {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  /** Public session token returned to the UI (UUID). */
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 36 })
  session_id: string;

  @Column({ type: 'varchar', length: 20 })
  type: CoaImportBatchType;

  @Column({ type: 'varchar', length: 20, default: 'DRAFT' })
  status: CoaImportBatchStatus;

  @Column({ type: 'bigint' })
  parent_account_id: number;

  @Column({ name: 'offset_account_id', type: 'bigint', nullable: true })
  offset_account_id: number | null;

  @Column({ type: 'date' })
  voucher_date: string;

  @Column({ type: 'bigint' }) 
  fiscal_period_id: number;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  update_existing: boolean;

  @Column({ type: 'varchar', length: 10, nullable: true })
  default_currency: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  company_key: string | null;

  /** JSON snapshot of validated/edited rows (or use coa_import_batch_row). */
  @Column({ type: 'longtext', nullable: true })
  rows_json: string | null;

  @Column({ type: 'bigint', nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  voucher_number: string | null;

  @Column({ type: 'int', default: 0 })
  created_count: number;

  @Column({ type: 'int', default: 0 })
  updated_count: number;

  @Column({ type: 'int', default: 0 })
  opening_line_count: number;

  @Column({ type: 'varchar', length: 128, nullable: true })
  created_by: string | null;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;

  @Column({ type: 'datetime', nullable: true })
  expires_at: Date | null;

  @Column({ type: 'datetime', nullable: true })
  completed_at: Date | null;
}
