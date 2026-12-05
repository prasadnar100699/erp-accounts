// src/modules/accounting/entities/ar-ledger.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

export enum ARLedgerSourceType {
  INVOICE = 'INVOICE',
  RECEIPT = 'RECEIPT',
  ADJUSTMENT = 'ADJUSTMENT',
  CREDIT_NOTE = 'CREDIT_NOTE',
  CREDIT_NOTE_REFUND = 'CREDIT_NOTE_REFUND',
}

@Entity('ar_ledger')
export class ARLedger {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'bigint' })
  client_id: number;

  @Column({ type: 'varchar', length: 50 })
  company_key: string;

  @Column({ type: 'date' })
  entry_date: Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  particulars: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, default: 0 })
  debit: number;

  @Column({ type: 'decimal', precision: 19, scale: 4, default: 0 })
  credit: number;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  running_balance: number | null;

  @Column({ type: 'enum', enum: ARLedgerSourceType })
  source_type: ARLedgerSourceType;

  @Column({ type: 'bigint', nullable: true })
  source_id: number | null;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;
}