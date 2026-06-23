// src/modules/accounting/general-ledger/entities/general-ledger-entry.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ChartOfAccount } from '../entities/coa.entity';
import { JournalEntry } from '../entities/journal-entry.entity'; // Create this simple placeholder or real entity

@Entity('general_ledger_entries')
export class GeneralLedgerEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'account_id', type: 'int' })
  account_id: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  debit: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  credit: number;

  @Column({ name: 'posting_date', type: 'datetime' })
  posting_date: string;

  @Column({ name: 'fiscal_period_id', type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @Column({ name: 'journal_entry_id', type: 'int', nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  reference_type: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_number: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @CreateDateColumn()
  created_at: Date;

  @ManyToOne(() => ChartOfAccount)
  @JoinColumn({ name: 'account_id' })
  account: ChartOfAccount;

  @ManyToOne(() => JournalEntry)
  @JoinColumn({ name: 'journal_entry_id' })
  journalEntry: JournalEntry;
}