import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { AccountingStatus } from './sti_expense_details.entity';

export enum ExpenseEntryStatus {
  POSTED = 'POSTED',
  REVERSED = 'REVERSED',
  CANCELLED = 'CANCELLED',
}

/**
 * Reference types used in sti_expense_entries_audit.reference_type.
 * Always use these constants instead of raw strings.
 */
export const StiAuditReferenceType = {
  SI_EXPENSE: 'SI_EXPENSE',
  STI_GROUP_ITEM: 'STI_GROUP_ITEM',
  STI_CASHIER_GROUP: 'STI_CASHIER_GROUP',
} as const;

export type StiAuditReferenceType =
  (typeof StiAuditReferenceType)[keyof typeof StiAuditReferenceType];

@Entity({ name: 'sti_expense_entries_audit' })
@Index(['expenseId'])
@Index(['journalEntryId'])
@Index(['referenceType', 'referenceId'])
@Index(
  ['referenceType', 'referenceId', 'journalEntryId'],
  { unique: true },
)
export class StiExpenseEntriesAudit {
  @PrimaryGeneratedColumn({
    type: 'bigint',
    name: 'id',
  })
  id: number;

  @Column({
    type: 'bigint',
    name: 'expense_id',
  })
  expenseId: number;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'expense_no',
  })
  expenseNo: string;

  @Column({
    type: 'bigint',
    nullable: true,
    name: 'sales_invoice_id',
  })
  salesInvoiceId?: number;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
    name: 'sales_invoice_no',
  })
  salesInvoiceNo?: string;

  @Column({
    type: 'bigint',
    name: 'company_key',
  })
  companyKey: number;

  @Column({
    type: 'bigint',
    nullable: true,
    name: 'client_id',
  })
  clientId?: number;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'client_name',
  })
  clientName?: string;

  @Column({
    type: 'bigint',
    nullable: true,
    name: 'contact_person_id',
  })
  contactPersonId?: number;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'contact_person_name',
  })
  contactPersonName?: string;

  @Column({
    type: 'bigint',
    name: 'journal_entry_id',
  })
  journalEntryId: number;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'voucher_number',
  })
  voucherNumber: string;

  @Column({
    type: 'date',
    name: 'voucher_date',
  })
  voucherDate: string;

  @Column({
    type: 'bigint',
    name: 'fiscal_period_id',
  })
  fiscalPeriodId: number;

  /** Amount booked in this voucher (this booking only). */
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'booked_amount',
  })
  bookedAmount: number;

  /** Remaining balance on the expense after this booking. */
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'remaining_amount',
  })
  remainingAmount: number;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'total_debit',
  })
  totalDebit: number;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'total_credit',
  })
  totalCredit: number;

  @Column({
    type: 'text',
    nullable: true,
    name: 'narration',
  })
  narration?: string;

  /** Lifecycle of this audit row (POSTED / REVERSED / CANCELLED). */
  @Column({
    type: 'enum',
    enum: ExpenseEntryStatus,
    name: 'entry_status',
    default: ExpenseEntryStatus.POSTED,
  })
  entryStatus: ExpenseEntryStatus;

  /** Snapshot of the parent expense accounting status after this booking. */
  @Column({
    type: 'enum',
    enum: AccountingStatus,
    name: 'accounting_status',
  })
  accountingStatus: AccountingStatus;

  @Column({
    type: 'bigint',
    nullable: true,
    name: 'posted_by',
  })
  postedBy?: number;

  @Column({
    type: 'varchar',
    length: 150,
    nullable: true,
    name: 'posted_by_name',
  })
  postedByName?: string;

  /**
   * SI_EXPENSE → single expense booking
   * STI_GROUP_ITEM → allocation against a StiPaymentGroupItem
   */
  @Column({
    type: 'varchar',
    length: 50,
    default: StiAuditReferenceType.SI_EXPENSE,
    name: 'reference_type',
  })
  referenceType: string;

  /**
   * When referenceType = STI_GROUP_ITEM → StiPaymentGroupItem.id
   * When referenceType = SI_EXPENSE → usually the expense id or null
   */
  @Column({
    type: 'bigint',
    nullable: true,
    name: 'reference_id',
  })
  referenceId?: number;

  @Column({
    type: 'text',
    nullable: true,
    name: 'remarks',
  })
  remarks?: string;

  @CreateDateColumn({
    type: 'datetime',
    name: 'created_at',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'datetime',
    name: 'updated_at',
  })
  updatedAt: Date;

  @Column({ name: 'received_by_name', type: 'varchar', length: 150, nullable: true })
  receivedByName: string | null;
}