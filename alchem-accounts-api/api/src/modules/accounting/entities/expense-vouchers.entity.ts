import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';

@Entity('expense_vouchers')
@Unique('ix_expense_vouchers_voucher_number', ['voucher_number'])
@Index('payment_mode_id', ['payment_mode_id'])
@Index('payment_account_id', ['payment_account_id'])
@Index('account_id', ['account_id'])
@Index('journal_entry_id', ['journal_entry_id'])
@Index('ix_expense_vouchers_id', ['id'])
@Index('ix_expense_vouchers_fiscal_period_id', ['fiscal_period_id'])
export class ExpenseVouchers {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100, nullable: false })
  voucher_number: string;

  @Column({ type: 'date', nullable: false })
  expense_date: Date;

  @Column({ type: 'date', nullable: true })
  bill_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: false })
  payee_name: string;

  @Column({ type: 'decimal', precision: 15, scale: 2, nullable: false })
  amount: string;

  @Column({ type: 'decimal', precision: 15, scale: 2, nullable: false })
  tax_amount: string;

  @Column({ type: 'decimal', precision: 15, scale: 2, nullable: false })
  total_amount: string;

  @Column({ type: 'int', nullable: false })
  payment_mode_id: number;

  @Column({ type: 'int', nullable: false })
  payment_account_id: number;

  @Column({ type: 'int', nullable: false })
  account_id: number;

  @Column({ type: 'int', nullable: true })
  fiscal_period_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  cost_center: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_number: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  attachment_path: string | null;

  @Column({ type: 'int', nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: false })
  status: string;

  @Column({ type: 'int', nullable: true })
  created_by: number | null;

  @CreateDateColumn({ type: 'datetime', nullable: false })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime', nullable: true })
  updated_at: Date | null;
}