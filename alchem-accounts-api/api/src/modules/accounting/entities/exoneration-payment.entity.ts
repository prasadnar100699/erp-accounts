import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('exoneration_payments')
@Index('uq_exoneration_payments_exoneration', ['exoneration_id'], {
  unique: true,
})
export class ExonerationPayment {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ type: 'bigint', unsigned: true })
  exoneration_id: number;

  @Column({ type: 'int', nullable: true })
  company_key: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  invoice_number: string | null;

  @Column({ type: 'date', nullable: true })
  invoice_date: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 50 })
  payment_mode: string;

  @Column({ type: 'bigint', unsigned: true })
  ledger_account_id: number;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  bank_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_no: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  narration: string | null;

  @Column({ type: 'bigint', unsigned: true })
  fiscal_period_id: number;

  @Column({ type: 'varchar', length: 10 })
  currency_code: string;

  @Column({ type: 'decimal', precision: 18, scale: 8 })
  exchange_rate: number;

  @Column({ type: 'varchar', length: 10, nullable: true })
  local_currency: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  local_amount: number | null;

  @Column({ type: 'varchar', length: 50, default: 'PAYMENT_CREATED' })
  payment_status: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  voucher_number: string | null;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  is_posted: boolean;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  created_by: number | null;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;
}
