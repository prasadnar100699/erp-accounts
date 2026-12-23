// src/modules/accounting/employee-expense/entities/employee-expense-payment.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Unique,
} from 'typeorm';

@Entity('employee_expense_payments')
@Unique('uq_eep_record', ['expense_kind', 'record_id'])
export class EmployeeExpensePayment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'enum',
    enum: ['ADVANCE', 'CLAIM'],
  })
  expense_kind: 'ADVANCE' | 'CLAIM';

  @Column({ type: 'int' })
  record_id: number;

  @Column({ type: 'int', nullable: true })
  employee_id: number | null;

  @Column({ type: 'int', nullable: true })
  company_key: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_no: string | null;

  @Column({ type: 'decimal', precision: 18, scale: 2 })
  amount: number;

  @Column({ type: 'varchar', length: 10 })
  currency_code: string;

  @Column({ type: 'varchar', length: 50 })
  payment_mode: string;

  @Column({ type: 'int' })
  ledger_account_id: number;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  narration: string | null;

  @Column({ type: 'int' })
  fiscal_period_id: number;

  @Column({ type: 'varchar', length: 30, default: 'PAYMENT_CREATED' })
  payment_status: string;

  @Column({ type: 'tinyint', width: 1, default: 0 })
  is_posted: boolean;

  @Column({ type: 'int', nullable: true })
  journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  voucher_number: string | null;

  @Column({ type: 'int' })
  created_by: number;

  @CreateDateColumn({ type: 'datetime' })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime' })
  updated_at: Date;
}