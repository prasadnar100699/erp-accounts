import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'credit_note' })
export class CreditNoteEntity {
  @PrimaryGeneratedColumn({ name: 'credit_note_id' })
  creditNoteId: number;

  @Column({ name: 'client_id', type: 'bigint', nullable: true })
  clientId: number;

  @Column({ name: 'credit_note_date', type: 'date', nullable: true })
  creditNoteDate: string;

  @Column({ name: 'declaration', nullable: true })
  declaration: string;

  @Column({ name: 'discount_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  discountAmount: string;

  @Column({ name: 'final_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  finalAmount: string;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoiceDate: string;

  @Column({ name: 'note', nullable: true })
  note: string;

  @Column({ name: 'other_cust_info', nullable: true })
  otherCustInfo: string;

  @Column({ name: 'return_reason', nullable: true })
  returnReason: string;

  @Column({ name: 'sales_invoice_id', type: 'bigint', nullable: true })
  salesInvoiceId: number;

  @Column({ name: 'tax_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  taxAmount: string;

  @Column({ name: 'total_amount', type: 'decimal', precision: 19, scale: 2, nullable: true })
  totalAmount: string;

  @Column({ name: 'warehouse_id', type: 'bigint', nullable: true })
  warehouseId: number;

  @Column({ name: 'credit_note_no', nullable: true })
  creditNoteNo: string;

  @Column({ name: 'approval_status', nullable: true })
  approvalStatus: string;

  @Column({ name: 'department_key', type: 'bigint', nullable: true })
  departmentKey: number;

  @Column({ name: 'pending_by', type: 'bigint', nullable: true })
  pendingBy: number;

  @Column({ name: 'reason', nullable: true })
  reason: string;

  @Column({ name: 'created_date', type: 'datetime', nullable: true })
  createdDate: Date;

  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  userId: number;

  @Column({ name: 'company_key', type: 'bigint', nullable: true })
  companyKey: number;

  @Column({ name: 'obr_date', type: 'datetime', nullable: true })
  obrDate: Date;

  @Column({ name: 'obr_invoice_no', nullable: true })
  obrInvoiceNo: string;

  @Column({ name: 'obr_status', nullable: true })
  obrStatus: string;

  @Column({ name: 'obr_message', nullable: true })
  obrMessage: string;

  @Column({
    name: 'payment_mode_category',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  paymentModeCategory: string | null;
  @Column({ name: 'accounting_posted', type: 'tinyint', width: 1, default: 0 })
  accountingPosted: number;

  @Column({ name: 'accounting_posted_at', type: 'datetime', nullable: true })
  accountingPostedAt: Date | null;

  @Column({ name: 'journal_entry_id', type: 'bigint', nullable: true })
  journalEntryId: number | null;

}