import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

@Entity('cash_transactions')
export class CashTransaction {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ name: 'source_type', length: 50 })
  sourceType: string;

  @Column({ name: 'source_id', type: 'bigint', unsigned: true })
  sourceId: number;

  @Column({ name: 'source_ref', type: 'varchar', length: 100, nullable: true })
  sourceRef: string | null;

  @Column({ name: 'company_key', type: 'bigint', unsigned: true, nullable: true })
  companyKey: number | null;

  @Column({ name: 'payment_date', type: 'date' })
  paymentDate: string;

  @Column({ type: 'decimal', precision: 19, scale: 2, default: 0 })
  amount: number;

  @Column({ name: 'currency_code', type: 'varchar', length: 10, nullable: true, default: 'BIF' })
  currencyCode: string | null;

  @Column({ name: 'local_currency', type: 'varchar', length: 10, nullable: true, default: 'BIF' })
  localCurrency: string | null;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 18, scale: 8, nullable: true })
  exchangeRate: number | null;

  @Column({ name: 'local_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  localAmount: number | null;

  @Column({ name: 'payee_name', type: 'varchar', length: 255, nullable: true })
  payeeName: string | null;

  @Column({ name: 'payee_key', type: 'varchar', length: 64, nullable: true })
  payeeKey: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  narration: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  remarks: string | null;

  @Column({ name: 'paid_by', type: 'bigint', unsigned: true, nullable: true })
  paidBy: number | null;

  @Column({ name: 'paid_by_name', type: 'varchar', length: 150, nullable: true })
  paidByName: string | null;

  @Column({ length: 50, default: 'CASH_PAID' })
  status: string;

  @Column({ name: 'is_posted', type: 'tinyint', width: 1, default: 0 })
  isPosted: boolean;

  @Column({ name: 'journal_entry_id', type: 'bigint', unsigned: true, nullable: true })
  journalEntryId: number | null;

  @Column({ name: 'voucher_number', type: 'varchar', length: 50, nullable: true })
  voucherNumber: string | null;

  @Column({ name: 'fiscal_period_id', type: 'bigint', unsigned: true, nullable: true })
  fiscalPeriodId: number | null;

  @Column({ name: 'ledger_account_id', type: 'bigint', unsigned: true, nullable: true })
  ledgerAccountId: number | null;

  @Column({ name: 'purchase_expense_payment_id', type: 'bigint', unsigned: true, nullable: true })
  purchaseExpensePaymentId: number | null;

  @Column({ name: 'sti_expense_details_id', type: 'bigint', unsigned: true, nullable: true })
  stiExpenseDetailsId: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}