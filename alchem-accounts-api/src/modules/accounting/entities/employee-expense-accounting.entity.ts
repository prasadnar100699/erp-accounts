// src/modules/accounting/employee-expense/entities/employee-expense-accounting.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';

@Entity('employee_expense_accounting')
@Unique('uq_employee_expense_kind_record', ['expense_kind', 'record_id'])
@Index('idx_employee_expense_company', ['company_key'])
export class EmployeeExpenseAccounting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 10, comment: 'ADVANCE | CLAIM' })
  expense_kind: string;

  @Column({ type: 'bigint', comment: 'expense_advance_request.id or expense_claim.id (HRMS)' })
  record_id: number;

  @Column({ type: 'int', nullable: true })
  company_key: number | null;

  // ── Expense booking ──────────────────────────────────────
  @Column({ type: 'bigint', nullable: true })
  expense_journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  expense_voucher_number: string | null;

  @Column({ type: 'datetime', nullable: true })
  expense_booked_at: Date | null;

  // ── Payment booking (added) ──────────────────────────────
  @Column({ type: 'bigint', nullable: true })
  payment_id: number | null;

  @Column({ type: 'bigint', nullable: true })
  payment_journal_entry_id: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  payment_voucher_number: string | null;

  @Column({ type: 'datetime', nullable: true })
  payment_booked_at: Date | null;

  @CreateDateColumn({
    type: 'datetime',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
  })
  created_at: Date;

  @UpdateDateColumn({
    type: 'datetime',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updated_at: Date;
}