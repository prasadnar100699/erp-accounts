import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

import { JournalEntry } from '../entities/journal-entry.entity';
import { ChartOfAccount } from './coa.entity';

@Entity('journal_lines')
export class JournalLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  journal_id: number;

  @Column()
  account_id: number;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  debit: number;

  @Column({
    type: 'decimal',
    precision: 15,
    scale: 2,
  })
  credit: number;

  @Column({
      name: 'fiscal_period_id',
      type: 'int',
      nullable: true,
  })
  fiscal_period_id: number | null;

  @Column({
    nullable: true,
    length: 500,
  })
  line_description: string;

  @ManyToOne(
    () => JournalEntry,
    (journal) => journal.lines,
  )
  @JoinColumn({
    name: 'journal_id',
  })
  journal: JournalEntry;

  @ManyToOne(
    () => ChartOfAccount,
  )
  @JoinColumn({
    name: 'account_id',
  })
  account: ChartOfAccount;
}