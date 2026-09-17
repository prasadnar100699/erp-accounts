// src/modules/accounting/entities/payroll-transactions.entity.ts
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('payroll_transactions')
export class PayrollTransaction {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: number;

  @Column({ type: 'bigint', unsigned: true, unique: true })
  salary_id!: number;

  @Column({ type: 'bigint', unsigned: true })
  employee_id!: number;

  @Column({ length: 50 })
  employee_code!: string;

  @Column({ length: 255 })
  employee_name!: string;

  @Column({ type: 'int', default: 1 })
  company_key!: number;

  @Column({ type: 'tinyint', unsigned: true })
  salary_month!: number;

  @Column({ type: 'smallint', unsigned: true })
  salary_year!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  gross_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  net_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  bank_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  cash_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  employer_ss_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  employee_ss_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  tax_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  pension_amount!: number;

  @Column({ type: 'decimal', precision: 18, scale: 2, default: 0 })
  loan_recovery_amount!: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_mode!: string | null;

  @Column({ length: 30, default: 'PENDING' })
  status!: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  accrual_journal_entry_id!: number | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  accrual_voucher_no!: string | null;

  @Column({ type: 'datetime', nullable: true })
  accrued_at!: Date | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  accrued_by!: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  bank_journal_entry_id!: number | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  bank_voucher_no!: string | null;

  @Column({ type: 'datetime', nullable: true })
  bank_paid_at!: Date | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  bank_paid_by!: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  cash_journal_entry_id!: number | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  cash_voucher_no!: string | null;

  @Column({ type: 'datetime', nullable: true })
  cash_paid_at!: Date | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  cash_paid_by!: string | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  cash_account_id!: number | null;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  employee_coa_id!: number | null;

  @Column({ length: 10, default: 'BIF' })
  currency!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  remarks!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}