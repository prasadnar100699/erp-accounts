import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AccountingStatus } from './sti_expense_details.entity';
import { StiPaymentGroupItem } from './sti-payment-group-item.entity';

@Entity({ name: 'sti_payment_groups' })
@Index(['companyKey'])
@Index(['clientId'])
@Index(['cashTransactionId'])
@Index(['paymentDate'])
@Index(['accountingStatus'])
export class StiPaymentGroup {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'group_no', type: 'varchar', length: 100, nullable: true, unique: true })
  groupNo: string | null;

  @Column({ name: 'company_key', type: 'bigint', nullable: true })
  companyKey: number | null;

  @Column({ name: 'client_id', type: 'bigint', nullable: true })
  clientId: number | null;

  @Column({ name: 'client_name', type: 'varchar', length: 255 })
  clientName: string;

  @Column({
    name: 'cash_transaction_id',
    type: 'bigint',
    nullable: true,
  })
  cashTransactionId: number | null;

  @Column({ name: 'payment_date', type: 'date' })
  paymentDate: string;

  @Column({ name: 'expense_count', type: 'int', default: 0 })
  expenseCount: number;

  @Column({ name: 'total_amount', type: 'decimal', precision: 19, scale: 2, default: 0 })
  totalAmount: number;

  @Column({ name: 'posted_amount', type: 'decimal', precision: 19, scale: 2, default: 0 })
  postedAmount: number;

  @Column({ name: 'remaining_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  remainingAmount: number | null;

  @Column({ name: 'currency_code', type: 'varchar', length: 10, default: 'BIF' })
  currencyCode: string;

  @Column({ name: 'receiver_name', type: 'varchar', length: 255, nullable: true })
  receiverName: string | null;

  @Column({ name: 'narration', type: 'text', nullable: true })
  narration: string | null;

  @Column({ name: 'paid_by', type: 'bigint', nullable: true })
  paidBy: number | null;

  @Column({ name: 'paid_by_name', type: 'varchar', length: 255, nullable: true })
  paidByName: string | null;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 20,
    default: 'ACTIVE',
  })
  status: string;

  @Column({
    name: 'accounting_status',
    type: 'varchar',
    length: 20,
    default: AccountingStatus.PENDING,
  })
  accountingStatus: AccountingStatus;

  @Column({ name: 'journal_entry_id', type: 'bigint', nullable: true })
  journalEntryId: number | null;

  @Column({ name: 'voucher_number', type: 'varchar', length: 100, nullable: true })
  voucherNumber: string | null;

  @Column({ name: 'posted_by', type: 'bigint', nullable: true })
  postedBy: number | null;

  @Column({ name: 'posted_by_name', type: 'varchar', length: 255, nullable: true })
  postedByName: string | null;

  @Column({ name: 'posted_at', type: 'datetime', nullable: true })
  postedAt: Date | null;

  @Column({ name: 'accounting_narration', type: 'text', nullable: true })
  accountingNarration: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', nullable: true })
  updatedAt: Date | null;

  @OneToMany(() => StiPaymentGroupItem, (item) => item.group)
  items: StiPaymentGroupItem[];
}