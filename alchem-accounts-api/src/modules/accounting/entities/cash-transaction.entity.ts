import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

@Entity('cash_transactions')
export class CashTransaction {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id: number;

  @Column({ name: 'source_type', length: 50 })
  sourceType: string;

  @Column({ type: 'enum', enum: ['IN', 'OUT'], default: 'OUT' })
  direction: 'IN' | 'OUT';

  @Column({ name: 'source_id', type: 'bigint', unsigned: true })
  sourceId: number;

  @Column({ name: 'source_ref', type: 'varchar', length: 100, nullable: true })
  sourceRef: string | null;

  @Column({ name: 'company_key', type: 'bigint', unsigned: true, nullable: true })
  companyKey: number | null;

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

  @Column({ name: 'payment_date', type: 'datetime' })
  paymentDate: Date;

  @Column({ type: 'text', nullable: true })
  narration: string | null;

  @Column({ name: 'receiver_name', type: 'varchar', length: 255, nullable: true })
  receiverName: string | null;

  @Column({ name: 'paid_by', type: 'bigint', unsigned: true, nullable: true })
  paidBy: number | null;

  @Column({ length: 50, default: 'CASH_PAID' })
  status: string;

  @Column({ name: 'journal_entry_id', type: 'bigint', unsigned: true, nullable: true })
  journalEntryId: number | null;

  @Column({ name: 'voucher_number', type: 'varchar', length: 50, nullable: true })
  voucherNumber: string | null;

  @Column({ name: 'ledger_account_id', type: 'bigint', unsigned: true, nullable: true })
  ledgerAccountId: number | null;

  @Column({ name: 'payment_mode_id', type: 'int', nullable: true })
  paymentModeId: number | null;

  @Column({ name: 'reference_no', type: 'varchar', length: 100, nullable: true })
  referenceNo: string | null;

  @Column({ name: 'instrument_date', type: 'date', nullable: true })
  instrumentDate: Date | null;

  @Column({
    name: 'clearance_status',
    type: 'enum',
    enum: ['NOT_REQUIRED', 'PENDING', 'CLEARED', 'REJECTED'],
    default: 'NOT_REQUIRED',
  })
  clearanceStatus: string;

  @Column({ name: 'purchase_expense_payment_id', type: 'bigint', unsigned: true, nullable: true })
  purchaseExpensePaymentId: number | null;

  @Column({ name: 'sti_expense_details_id', type: 'bigint', unsigned: true, nullable: true })
  stiExpenseDetailsId: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}