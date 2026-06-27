import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';

import { ChartOfAccount } from './coa.entity';

@Entity('ar_debtor_account')
@Index(
  'UQ_ar_debtor_account_client_company',
  ['client_id', 'company_key'],
  { unique: true },
)
export class ARDebtorAccount {
  @PrimaryGeneratedColumn({
    type: 'bigint',
  })
  id: number;

  @Index('IDX_ar_debtor_account_client_id')
  @Column({
    type: 'bigint',
    name: 'client_id',
  })
  client_id: number;

  @Index('IDX_ar_debtor_account_company_key')
  @Column({
    type: 'varchar',
    length: 50,
    name: 'company_key',
  })
  company_key: string;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'credit_limit',
    nullable: true,
  })
  credit_limit: number | null;

  @Column({
    type: 'int',
    name: 'credit_period',
    nullable: true,
  })
  credit_period: number | null;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'total_debit',
    default: 0,
  })
  total_debit: number;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'total_credit',
    default: 0,
  })
  total_credit: number;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'outstanding_amount',
    default: 0,
  })
  outstanding_amount: number;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'advance_amount',
    default: 0,
  })
  advance_amount: number;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'on_account_amount',
    default: 0,
  })
  on_account_amount: number;

  @Column({
    type: 'decimal',
    precision: 19,
    scale: 4,
    name: 'unallocated_amount',
    default: 0,
  })
  unallocated_amount: number;

  @Column({
    type: 'date',
    name: 'last_payment_date',
    nullable: true,
  })
  last_payment_date: Date | null;

  @Column({
    type: 'date',
    name: 'last_invoice_date',
    nullable: true,
  })
  last_invoice_date: Date | null;

  @Column({
    type: 'enum',
    enum: ['ACTIVE', 'ON_HOLD', 'BLOCKED'],
    default: 'ACTIVE',
  })
  status: 'ACTIVE' | 'ON_HOLD' | 'BLOCKED';

  @Index('IDX_ar_debtor_account_ledger_account_id')
  @Column({
    type: 'int',
    name: 'ledger_account_id',
    nullable: true,
  })
  ledger_account_id: number | null;

  @CreateDateColumn({
    type: 'datetime',
    name: 'created_at',
  })
  created_at: Date;

  @UpdateDateColumn({
    type: 'datetime',
    name: 'updated_at',
  })
  updated_at: Date;

  @ManyToOne(() => ChartOfAccount, {
    eager: false,
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'ledger_account_id',
  })
  ledger_account: ChartOfAccount | null;
}