// src/modules/accounting/entities/journal-entry.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

import { JournalLine } from './journal-line.entity';

@Entity('journal_entries')
export class JournalEntry {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'date',
  })
  date: string;

  @Column({
    nullable: true,
    length: 500,
  })
  description: string;

  @Column({
    type: 'int',
    name: 'company_id',
    nullable: true,
  })
  company_id: number | null;

  @Column({
    type: 'int',
    name: 'branch_id',
    nullable: true,
  })
  branch_id: number | null;

  @Column({
    length: 10,
    nullable: true,
  })
  currency: string;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 6,
    name: 'exchange_rate',
    default: 1.000000,
  })
  exchange_rate: number;

  @Column({
    nullable: true,
    length: 50,
    name: 'reference_type',
  })
  reference_type: string;

  @Column({
    type: 'int',
    name: 'reference_id',
    nullable: true,
  })
  reference_id: number | null;

  @Column({
    nullable: true,
    length: 100,
    name: 'reference_number',
  })
  reference_number: string;

  @Column({
    nullable: true,
    length: 20,
    name: 'voucher_type',
  })
  voucher_type: string;

  @Column({
    nullable: true,
    length: 32,
    name: 'voucher_number',
  })
  voucher_number: string;

  // ─── CRITICAL BOOLEAN COALESCING FIELDS FOR FRONTEND ───
  @Column({
    type: 'tinyint',
    name: 'is_posted',
    default: 0,
    transformer: {
      from: (val: number) => val === 1,
      to: (val: boolean) => (val ? 1 : 0),
    },
  })
  is_posted: boolean;

  @Column({
    type: 'tinyint',
    name: 'is_system_generated',
    default: 0,
    transformer: {
      from: (val: number) => val === 1,
      to: (val: boolean) => (val ? 1 : 0),
    },
  })
  is_system_generated: boolean;

  @Column({
    type: 'datetime',
    name: 'posted_at',
    nullable: true,
  })
  posted_at: string | Date | null;

  @Column({
    type: 'int',
    name: 'posted_by',
    nullable: true,
  })
  posted_by: number | null;

  @Column({
    type: 'int',
    name: 'fiscal_period_id',
    nullable: true,
  })
  fiscal_period_id: number | null;

  @CreateDateColumn({ name: 'created_at' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updated_at: Date;

  @OneToMany(
    () => JournalLine,
    (line) => line.journal,
  )
  lines: JournalLine[];

  @Column({
    type: 'varchar',
    length: 10,
    name: 'foreign_currency',
    nullable: true,
  })
  foreign_currency: string | null;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'foreign_amount',
    nullable: true,
  })
  foreign_amount: number | null;
}