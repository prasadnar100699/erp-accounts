import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('purchase_expense_payments')
export class PurchaseExpensePayment {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ name: 'expense_id', type: 'bigint', unsigned: true })
  @Index('uk_expense_id', { unique: true })
  expenseId: number;

  @Column({ name: 'supporting_accounts_key', type: 'varchar', length: 64, nullable: true })
  supportingAccountsKey: string | null;

  @Column({ name: 'company_key', type: 'bigint', unsigned: true, nullable: true })
  companyKey: number | null;

  @Column({ name: 'invoice_number', type: 'varchar', length: 100, nullable: true })
  invoiceNumber: string | null;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoiceDate: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, default: 0 })
  amount: number;

  @Column({ name: 'payment_mode', type: 'varchar', length: 50 })
  paymentMode: string;

  @Column({ name: 'ledger_account_id', type: 'bigint', unsigned: true })
  ledgerAccountId: number;

  @Column({ name: 'bank_id', type: 'bigint', unsigned: true, nullable: true })
  bankId: number | null;

  @Column({ name: 'reference_no', type: 'varchar', length: 100, nullable: true })
  referenceNo: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  narration: string | null;

  @Column({ name: 'fiscal_period_id', type: 'bigint', unsigned: true, nullable: true })
  fiscalPeriodId: number | null;

  @Column({ name: 'currency_code', type: 'varchar', length: 10, nullable: true })
  currencyCode: string | null;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 18, scale: 8, nullable: true })
  exchangeRate: number | null;

  @Column({ name: 'local_currency', type: 'varchar', length: 10, nullable: true })
  localCurrency: string | null;

  @Column({ name: 'local_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  localAmount: number | null;

  @Column({ name: 'payment_status', type: 'varchar', length: 50, default: 'PAYMENT_CREATED' })
  paymentStatus: string;

  @Column({ name: 'journal_entry_id', type: 'bigint', unsigned: true, nullable: true })
  journalEntryId: number | null;

  @Column({ name: 'voucher_number', type: 'varchar', length: 50, nullable: true })
  voucherNumber: string | null;

  @Column({ name: 'is_posted', type: 'tinyint', width: 1, default: 0 })
  isPosted: boolean;

  @Column({ name: 'bank_slip_path', type: 'varchar', length: 500, nullable: true })
  bankSlipPath: string | null;

  @Column({ name: 'utr_no', type: 'varchar', length: 100, nullable: true })
  utrNo: string | null;

  @Column({ name: 'transaction_no', type: 'varchar', length: 100, nullable: true })
  transactionNo: string | null;

  @Column({ name: 'transaction_date', type: 'datetime', nullable: true })
  transactionDate: Date | null;

  @Column({ name: 'payment_proof_path', type: 'varchar', length: 500, nullable: true })
  paymentProofPath: string | null;

  @Column({ name: 'payment_confirmed_by', type: 'bigint', unsigned: true, nullable: true })
  paymentConfirmedBy: number | null;

  @Column({ name: 'payment_confirmed_at', type: 'datetime', nullable: true })
  paymentConfirmedAt: Date | null;

  @Column({ name: 'payment_remarks', type: 'varchar', length: 1000, nullable: true })
  paymentRemarks: string | null;

  @Column({ name: 'created_by', type: 'bigint', unsigned: true, nullable: true })
  createdBy: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}