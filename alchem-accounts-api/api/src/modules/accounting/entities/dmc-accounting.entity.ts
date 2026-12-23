import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('dmc_accounting')
@Index('uq_dmc_accounting_dmc_id', ['dmcId'], { unique: true })
@Index('idx_dmc_accounting_company', ['companyKey'])
export class DmcAccounting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ name: 'dmc_id', type: 'bigint' })
  dmcId: number;

  @Column({ name: 'company_key', type: 'int', nullable: true })
  companyKey: number | null;

  @Column({
    name: 'expense_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  expenseJournalEntryId: number | null;

  @Column({
    name: 'expense_voucher_number',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  expenseVoucherNumber: string | null;

  @Column({
    name: 'expense_booked_at',
    type: 'datetime',
    nullable: true,
  })
  expenseBookedAt: Date | null;

  @Column({
    name: 'payment_id',
    type: 'bigint',
    nullable: true,
  })
  paymentId: number | null;

  @Column({
    name: 'allocation_booked_at',
    type: 'datetime',
    nullable: true,
  })
  allocationBookedAt: Date | null;

  @Column({
    name: 'allocation_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  allocationJournalEntryId: number | null;

  @Column({
    name: 'allocation_voucher_number',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  allocationVoucherNumber: string | null;

  @Column({
    name: 'allocated_at',
    type: 'datetime',
    nullable: true,
  })
  allocatedAt: Date | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamp',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamp',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updatedAt: Date;

  @Column({
    name: 'reimbursement_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  reimbursementJournalEntryId: number | null;

  @Column({
    name: 'reimbursement_voucher_number',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  reimbursementVoucherNumber: string | null;

  @Column({
    name: 'reimbursement_booked_at',
    type: 'datetime',
    nullable: true,
  })
  reimbursementBookedAt: Date | null;

  @Column({
    name: 'reimbursement_amount',
    type: 'decimal',
    precision: 19,
    scale: 2,
    nullable: true,
  })
  reimbursementAmount: number | null;
}
