import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('purchase_expense_accounting')
@Index('uq_purchase_expense_accounting_expense_id', ['expenseId'], {
  unique: true,
})
@Index('idx_purchase_expense_accounting_company', ['companyKey'])
export class PurchaseExpenseAccounting {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ name: 'expense_id', type: 'bigint' })
  expenseId: number;

  @Column({ name: 'company_key', type: 'int', nullable: true })
  companyKey: number | null;

  @Column({ name: 'expense_journal_entry_id', type: 'bigint', nullable: true })
  expenseJournalEntryId: number | null;

  @Column({
    name: 'expense_voucher_number',
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  expenseVoucherNumber: string | null;

  @Column({ name: 'expense_booked_at', type: 'datetime', nullable: true })
  expenseBookedAt: Date | null;

  @Column({ name: 'payment_id', type: 'bigint', nullable: true })
  paymentId: number | null;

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
}
