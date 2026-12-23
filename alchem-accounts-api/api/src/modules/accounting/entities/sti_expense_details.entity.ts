import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

/** Accounting lifecycle for an SI expense (supports partial bookings). */
export enum AccountingStatus {
  PENDING = 'PENDING',
  PARTIAL = 'PARTIAL',
  POSTED = 'POSTED',
}

@Entity({ name: 'sti_expense_details' })
export class StiExpenseDetails {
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
    name: 'sales_invoice_id',
    nullable: true,
  })
  salesInvoiceId?: number;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'sales_invoice_no',
    nullable: true,
  })
  salesInvoiceNo?: string;

  @Column({
    type: 'bigint',
    name: 'company_key',
    nullable: true,
  })
  companyKey?: number | null;

  @Column({
    type: 'bigint',
    name: 'client_id',
    nullable: true,
  })
  clientId?: number;

  @Column({
    type: 'varchar',
    length: 255,
    name: 'client_name',
    nullable: true,
  })
  clientName?: string;

  @Column({
    type: 'bigint',
    name: 'contact_person_id',
    nullable: true,
  })
  contactPersonId?: number;

  @Column({
    type: 'varchar',
    length: 255,
    name: 'contact_person_name',
    nullable: true,
  })
  contactPersonName?: string;

  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'expense_amount',
    nullable: true,
  })
  expenseAmount?: number;

  @Column({
    type: 'varchar',
    length: 50,
    name: 'expense_type',
    nullable: true,
  })
  expenseType?: string;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'expense_status',
    nullable: true,
  })
  expenseStatus?: string;

  @Column({
    type: 'date',
    name: 'payment_date',
    nullable: true,
  })
  paymentDate?: Date | null;

  @Column({
    type: 'text',
    name: 'remarks',
    nullable: true,
  })
  remarks?: string;

  @Column({
    type: 'varchar',
    length: 100,
    name: 'receipt_no',
    nullable: true,
  })
  receiptNo?: string;

  @Column({
    type: 'bigint',
    name: 'paid_by',
    nullable: true,
  })
  paidBy?: number | null;

  @Column({
    type: 'varchar',
    length: 150,
    name: 'paid_by_name',
    nullable: true,
  })
  paidByName?: string | null;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    name: 'payment_status',
    default: PaymentStatus.PENDING,
  })
  paymentStatus: PaymentStatus;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'source_system',
    default: 'SALES',
  })
  sourceSystem: string;

  @Column({
    type: 'bigint',
    name: 'source_expense_id',
    nullable: true,
  })
  sourceExpenseId?: number;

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

  @Column({ name: 'r1', type: 'varchar', length: 255, nullable: true })
  r1: string | null;

  @Column({ name: 'r2', type: 'varchar', length: 255, nullable: true })
  r2: string | null;

  // ── Accounting (latest booking snapshot) ───────────────────────────────

  @Column({
    name: 'journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  journalEntryId?: number;

  @Column({
    name: 'voucher_number',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  voucherNumber?: string;

  @Column({
    name: 'accounting_status',
    type: 'enum',
    enum: AccountingStatus,
    default: AccountingStatus.PENDING,
  })
  accountingStatus: AccountingStatus;

  @Column({
    name: 'posted_by',
    type: 'bigint',
    nullable: true,
  })
  postedBy?: number;

  @Column({
    name: 'posted_by_name',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  postedByName?: string;

  @Column({
    name: 'posted_at',
    type: 'datetime',
    nullable: true,
  })
  postedAt?: Date;

  @Column({
    name: 'accounting_narration',
    type: 'text',
    nullable: true,
  })
  accountingNarration?: string;

  /** Cumulative amount booked against this expense so far. */
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'posted_amount',
    default: 0,
  })
  postedAmount: number;

  /** expenseAmount − postedAmount; kept in sync on every booking. */
  @Column({
    type: 'decimal',
    precision: 18,
    scale: 2,
    name: 'remaining_amount',
    default: 0,
  })
  remainingAmount: number;

  @Column({
    name: 'paid_at',
    type: 'datetime',
    nullable: true,
    default: null,
  })
  paidAt: Date | null;
}