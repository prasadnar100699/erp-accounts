import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type RefundPaymentModeCategory = 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';
export type SalesCreditNoteRefundStatus = 'PENDING' | 'PAID';

@Entity({ name: 'sales_credit_note_refunds' })
@Index('uq_cn_refund_credit_note', ['creditNoteId'], { unique: true })
@Index('ix_cn_refund_status', ['status', 'paymentModeCategory'])
@Index('ix_cn_refund_client', ['clientId'])
export class SalesCreditNoteRefundEntity {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true, name: 'id' })
  id: number;

  @Column({ type: 'bigint', name: 'credit_note_id' })
  creditNoteId: number;

  @Column({ type: 'varchar', length: 100, name: 'credit_note_no', nullable: true })
  creditNoteNo: string | null;

  @Column({ type: 'date', name: 'credit_note_date', nullable: true })
  creditNoteDate: string | null;

  @Column({ type: 'bigint', name: 'sales_invoice_id', nullable: true })
  salesInvoiceId: number | null;

  @Column({ type: 'varchar', length: 100, name: 'sales_invoice_no', nullable: true })
  salesInvoiceNo: string | null;

  @Column({ type: 'bigint', name: 'client_id', nullable: true })
  clientId: number | null;

  @Column({ type: 'varchar', length: 255, name: 'client_name', nullable: true })
  clientName: string | null;

  @Column({ type: 'bigint', name: 'company_key', nullable: true })
  companyKey: number | null;

  @Column({ type: 'decimal', precision: 18, scale: 2, name: 'amount' })
  amount: string;

  @Column({ type: 'bigint', name: 'cn_journal_entry_id', nullable: true })
  cnJournalEntryId: number | null;

  @Column({ type: 'bigint', name: 'refund_account_id' })
  refundAccountId: number;

  // Sales Credit Note + Cashier Payee only: accounting payload held outside
  // journal tables until the Cashier confirms payment.
  @Column({ type: 'json', name: 'pending_journal_lines', nullable: true })
  pendingJournalLines: any[] | null;

  @Column({ type: 'date', name: 'pending_journal_date', nullable: true })
  pendingJournalDate: string | null;

  @Column({ type: 'varchar', length: 500, name: 'pending_journal_narration', nullable: true })
  pendingJournalNarration: string | null;

  @Column({ type: 'varchar', length: 100, name: 'pending_reference_no', nullable: true })
  pendingReferenceNo: string | null;

  @Column({ type: 'int', name: 'payment_mode_id' })
  paymentModeId: number;

  @Column({ type: 'varchar', length: 50, name: 'payment_mode_code', nullable: true })
  paymentModeCode: string | null;

  @Column({ type: 'varchar', length: 20, name: 'payment_mode_category' })
  paymentModeCategory: RefundPaymentModeCategory;

  @Column({
    type: 'tinyint',
    name: 'cashier_payee',
    width: 1,
    default: 0,
  })
  cashierPayee: boolean;

  @Column({ type: 'varchar', length: 20, name: 'status', default: 'PENDING' })
  status: SalesCreditNoteRefundStatus;

  @Column({ type: 'bigint', name: 'ledger_account_id', nullable: true })
  ledgerAccountId: number | null;

  @Column({ type: 'bigint', name: 'bank_id', nullable: true })
  bankId: number | null;

  @Column({ type: 'varchar', length: 150, name: 'bank_name', nullable: true })
  bankName: string | null;

  @Column({ type: 'varchar', length: 100, name: 'reference_no', nullable: true })
  referenceNo: string | null;

  @Column({ type: 'varchar', length: 50, name: 'cheque_no', nullable: true })
  chequeNo: string | null;

  @Column({ type: 'date', name: 'cheque_date', nullable: true })
  chequeDate: string | null;

  @Column({ type: 'varchar', length: 255, name: 'receiver_name', nullable: true })
  receiverName: string | null;

  @Column({ type: 'varchar', length: 500, name: 'narration', nullable: true })
  narration: string | null;

  @Column({ type: 'bigint', name: 'cash_transaction_id', nullable: true })
  cashTransactionId: number | null;

  @Column({ type: 'bigint', name: 'payment_journal_entry_id', nullable: true })
  paymentJournalEntryId: number | null;

  @Column({ type: 'varchar', length: 100, name: 'payment_voucher_number', nullable: true })
  paymentVoucherNumber: string | null;

  @Column({ type: 'bigint', name: 'paid_by', nullable: true })
  paidBy: number | null;

  @Column({ type: 'varchar', length: 255, name: 'paid_by_name', nullable: true })
  paidByName: string | null;

  @Column({ type: 'datetime', name: 'paid_at', nullable: true })
  paidAt: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'created_by', nullable: true })
  createdBy: string | null;

  @Column({ type: 'datetime', name: 'created_at', default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}
