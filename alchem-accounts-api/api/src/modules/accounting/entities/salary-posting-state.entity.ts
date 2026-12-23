// src/modules/accounting/entities/salary-posting-state.entity.ts
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity('salary_posting_state')
@Index(['salaryId'], { unique: true })
export class SalaryPostingState {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'salary_id' })
  salaryId: number;

  @Column({ name: 'employee_key' })
  employeeKey: number;

  @Column({ name: 'company_key' })
  companyKey: number;

  @Column({ name: 'accrual_journal_id', nullable: true })
  accrualJournalId: number | null;

  @Column({ name: 'payment_journal_id', nullable: true })
  paymentJournalId: number | null;

  @Column({ name: 'net_amount', type: 'double' })
  netAmount: number;

  @Column({ name: 'outstanding_amount', type: 'double' })
  outstandingAmount: number;

  @Column({ default: 'ACCRUED' })
  status: 'ACCRUED' | 'PAID';

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}