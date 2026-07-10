import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  Unique,
} from 'typeorm';

@Entity('expense_claims')
@Unique('ix_expense_claims_hrms_claim_id', ['hrms_claim_id'])
@Index('account_id', ['account_id'])
@Index('ix_expense_claims_employee_id', ['employee_id'])
@Index('ix_expense_claims_id', ['id'])
export class ExpenseClaims {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 50, nullable: false })
  hrms_claim_id: string;

  @Column({ type: 'varchar', length: 50, nullable: false })
  employee_id: string;

  @Column({ type: 'varchar', length: 255, nullable: false })
  employee_name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  employee_email: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  department: string | null;

  @Column({ type: 'date', nullable: false })
  claim_date: Date;

  @Column({ type: 'date', nullable: false })
  submitted_date: Date;

  @Column({ type: 'text', nullable: true })
  claim_description: string | null;

  @Column({ type: 'decimal', precision: 15, scale: 2, nullable: false })
  amount: string;

  @Column({ type: 'varchar', length: 3, nullable: false })
  currency: string;

  @Column({ type: 'varchar', length: 50, nullable: false })
  category: string;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: string;

  @Column({ type: 'int', nullable: true })
  account_id: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  cost_center: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  approved_by: string | null;

  @Column({ type: 'date', nullable: true })
  approved_date: Date | null;

  @Column({ type: 'text', nullable: true })
  rejection_reason: string | null;

  @Column({ type: 'date', nullable: true })
  paid_date: Date | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  reference_number: string | null;

  @CreateDateColumn({ type: 'datetime', nullable: false })
  created_at: Date;

  @UpdateDateColumn({ type: 'datetime', nullable: false })
  updated_at: Date;

  @Column({ type: 'datetime', nullable: true })
  synced_from_hrms_at: Date | null;
}