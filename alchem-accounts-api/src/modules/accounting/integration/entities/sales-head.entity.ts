import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'sales_head' })
export class SalesHead {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'sales_inv_id' })
  salesInvId: number;

  @Column({ type: 'varchar', length: 255, name: 'approval_status', nullable: true })
  approvalStatus: string | null;

  @Column({ type: 'bigint', name: 'client_id', nullable: true })
  clientId: number | null;

  @Column({ type: 'bigint', name: 'company_key', nullable: true })
  companyKey: number | null;

  @Column({ type: 'varchar', length: 255, name: 'declaration', nullable: true })
  declaration: string | null;

  @Column({ type: 'bigint', name: 'enquiry_id', nullable: true })
  enquiryId: number | null;

  @Column({ type: 'datetime', name: 'entry_date', nullable: true })
  entryDate: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 0, name: 'final_amount', nullable: true })
  finalAmount: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 0, name: 'final_total', nullable: true })
  finalTotal: number | null;

  @Column({ type: 'varchar', length: 255, name: 'inv_type', nullable: true })
  invType: string | null;

  @Column({ type: 'datetime', name: 'invoice_date', nullable: true })
  invoiceDate: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'note', nullable: true })
  note: string | null;

  @Column({ type: 'varchar', length: 255, name: 'other_cust_info', nullable: true })
  otherCustInfo: string | null;

  @Column({ type: 'varchar', length: 255, name: 'pv_or_do_number', nullable: true })
  pvOrDoNumber: string | null;

  @Column({ type: 'varchar', length: 255, name: 'ref_client_po_number', nullable: true })
  refClientPoNumber: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 0, name: 'tax_amount', nullable: true })
  taxAmount: number | null;

  @Column({ type: 'bigint', name: 'user_id', nullable: true })
  userId: number | null;

  @Column({ type: 'bigint', name: 'warehouse_id', nullable: true })
  warehouseId: number | null;

  @Column({ type: 'varchar', length: 255, name: 'sales_inv_no', nullable: true })
  salesInvNo: string | null;

  @Column({ type: 'varchar', length: 255, name: 'pending_by', nullable: true })
  pendingBy: string | null;

  @Column({ type: 'varchar', length: 255, name: 'reason', nullable: true })
  reason: string | null;

  @Column({ type: 'bigint', name: 'department_id', nullable: true })
  departmentId: number | null;

  @Column({ type: 'varchar', length: 255, name: 'so_gr_number', nullable: true })
  soGrNumber: string | null;

  @Column({ type: 'datetime', name: 'approve_date', nullable: true })
  approveDate: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'billing_address', nullable: true })
  billingAddress: string | null;

  @Column({ type: 'varchar', length: 255, name: 'shipping_address', nullable: true })
  shippingAddress: string | null;

  @Column({ type: 'varchar', length: 255, name: 'client_payment_mode', nullable: true })
  clientPaymentMode: string | null;

  @Column({ type: 'varchar', length: 255, name: 'payment_status', nullable: true })
  paymentStatus: string | null;

  @Column({ type: 'datetime', name: 'obr_date', nullable: true })
  obrDate: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'obr_invoice_no', nullable: true })
  obrInvoiceNo: string | null;

  @Column({ type: 'text', name: 'obr_signature', nullable: true })
  obrSignature: string | null;

  @Column({ type: 'varchar', length: 255, name: 'obr_status', nullable: true })
  obrStatus: string | null;

  @Column({ type: 'date', name: 'payment_date', nullable: true })
  paymentDate: Date | null;

  @Column({ type: 'date', name: 'payment_completed_date', nullable: true })
  paymentCompletedDate: Date | null;

  @Column({ type: 'decimal', precision: 19, scale: 0, name: 'received_amount', nullable: true })
  receivedAmount: number | null;

  @Column({ type: 'tinyint', name: 'accounting_posted', default: 0, nullable: true })
  accountingPosted: number | null;

  // --- Integration Error/Tracking Extensions ---
  @Column({ type: 'text', name: 'accounting_error', nullable: true })
  accountingError: string | null;

  @Column({ type: 'datetime', name: 'accounting_posted_at', nullable: true })
  accountingPostedAt: Date | null;

  @Column({ type: 'bigint', name: 'journal_entry_id', nullable: true })
  journalEntryId: number | null;
}