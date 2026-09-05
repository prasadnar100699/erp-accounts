// src/modules/accounting/entities/general-ledger-entry.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ChartOfAccount } from '../entities/coa.entity';
import { JournalEntry } from '../entities/journal-entry.entity';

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

  @Column({
    name: 'posting_date',
    type: 'datetime',
  })
  posting_date: Date;

  @Column({ name: 'fiscal_period_id', type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @Column({ name: 'journal_entry_id', type: 'int', nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  reference_type: string;

  // Future implementation: ID of the source document driving this GL entry
  // (e.g. invoice id, payment id). Not validated or enforced anywhere yet.
  @Column({ name: 'reference_id', type: 'int', nullable: true })
  reference_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_number: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  // Future implementation: multi-company scoping. No validation applied —
  // left nullable until multi-company support is actually built.
  @Column({ name: 'company_id', type: 'int', nullable: true })
  company_id: number | null;

  // Future implementation: multi-branch scoping. Same as company_id above.
  @Column({ name: 'branch_id', type: 'int', nullable: true })
  branch_id: number | null;

  // Future implementation: multi-currency support. Defaults to INR for now.
  @Column({ type: 'varchar', length: 3, nullable: true, default: 'INR' })
  currency: string;

  // Future implementation: FX rate vs base currency. Defaults to 1.
  @Column({
    name: 'exchange_rate',
    type: 'decimal',
    precision: 18,
    scale: 6,
    nullable: true,
    default: 1,
  })
  exchange_rate: number;

  // Future implementation: track which user posted this entry.
  @Column({ name: 'posted_by', type: 'int', nullable: true })
  posted_by: number | null;

  @CreateDateColumn({ name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at: Date;

  @ManyToOne(() => ChartOfAccount)
  @JoinColumn({ name: 'account_id' })
  account: ChartOfAccount;

  @ManyToOne(() => JournalEntry)
  @JoinColumn({ name: 'journal_entry_id' })
  journalEntry: JournalEntry;

  // Transaction/invoice currency when it differs from `currency` (local).
  // e.g. 'USD' when this GL row's local currency is 'BIF'.
  @Column({
    name: 'foreign_currency',
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  foreign_currency: string | null;

  // Amount in `foreign_currency`, before conversion via exchange_rate.
  @Column({
    name: 'foreign_amount',
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
  })
  foreign_amount: number | null;
}