import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('agent_payments')
export class AgentPayment {
  @PrimaryGeneratedColumn({
    type: 'bigint',
  })
  id: string;

  @Index()
  @Column({
    type: 'bigint',
  })
  payment_waiting_id: string;

  @Index()
  @Column({
    type: 'bigint',
  })
  agent_key: string;

  @Column({
    type: 'bigint',
  })
  company_key: string;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  invoice_number: string | null;

  @Column({
    type: 'date',
    nullable: true,
  })
  invoice_date: Date | null;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
  })
  amount: string | null;

  @Column({
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  currency_code: string | null;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 6,
    default: '1.000000',
  })
  exchange_rate: string;

  @Column({
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  local_currency: string | null;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    nullable: true,
  })
  local_amount: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  payment_mode: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  ledger_account_id: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  bank_id: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  bank_name: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  reference_no: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  narration: string | null;

  @Index()
  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  voucher_number: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  fiscal_period_id: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  payment_status: string | null;

  @Index()
  @Column({
    type: 'bigint',
    nullable: true,
  })
  journal_entry_id: string | null;

  @Index()
  @Column({
    type: 'boolean',
    default: false,
  })
  is_posted: boolean;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  bank_slip_path: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  created_by: string | null;

  @CreateDateColumn({
    type: 'datetime',
  })
  created_at: Date;

  @UpdateDateColumn({
    type: 'datetime',
  })
  updated_at: Date;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  transaction_no: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  utr_no: string | null;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  transaction_date: Date | null;

  @Column({
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  payment_proof_path: string | null;

  @Column({
    type: 'bigint',
    nullable: true,
  })
  payment_confirmed_by: string | null;

  @Column({
    type: 'datetime',
    nullable: true,
  })
  payment_confirmed_at: Date | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  payment_remarks: string | null;
}