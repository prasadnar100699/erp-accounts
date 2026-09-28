import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('dmc_accounting')
export class DmcAccounting {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ name: 'dmc_id', type: 'bigint', unique: true })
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
    type: 'datetime',
    nullable: true,
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'datetime',
    nullable: true,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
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