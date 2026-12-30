import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('other_cash_received')
export class OtherCashReceived {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true }) id: string;
  @Column({ name: 'receipt_no', type: 'varchar', length: 40, unique: true }) receiptNo: string;
  @Column({ name: 'company_key', type: 'int' }) companyKey: number;
  @Column({ name: 'receipt_date', type: 'date' }) receiptDate: string;
  @Column({ name: 'received_from', type: 'varchar', length: 180 }) receivedFrom: string;
  @Column({ name: 'category', type: 'varchar', length: 100 }) category: string;
  @Column({ name: 'purpose', type: 'varchar', length: 250 }) purpose: string;
  @Column({ name: 'amount', type: 'decimal', precision: 18, scale: 2 }) amount: string;
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'BIF' }) currencyCode: string;
  @Column({ name: 'payment_mode', type: 'varchar', length: 40 }) paymentMode: string;
  @Column({ name: 'account_reference', type: 'varchar', length: 120, nullable: true }) accountReference: string | null;
  @Column({ name: 'bank_name', type: 'varchar', length: 120, nullable: true }) bankName: string | null;
  @Column({ name: 'instrument_no', type: 'varchar', length: 120, nullable: true }) instrumentNo: string | null;
  @Column({ name: 'instrument_date', type: 'date', nullable: true }) instrumentDate: string | null;
  @Column({ name: 'reference_document_no', type: 'varchar', length: 120, nullable: true }) referenceDocumentNo: string | null;
  @Column({ name: 'description', type: 'text' }) description: string;
  @Column({ name: 'narration', type: 'text', nullable: true }) narration: string | null;
  @Column({ name: 'remarks', type: 'text', nullable: true }) remarks: string | null;
  @Column({ name: 'attachment_refs', type: 'json', nullable: true }) attachmentRefs: string[] | null;
  @Column({ name: 'status', type: 'varchar', length: 30, default: 'DRAFT' }) status: string;
  @Column({ name: 'is_submitted_to_accounts', type: 'boolean', default: false }) isSubmittedToAccounts: boolean;
  @Column({ name: 'submitted_to_accounts_at', type: 'datetime', nullable: true }) submittedToAccountsAt: Date | null;
  @Column({ name: 'voucher_created', type: 'boolean', default: false }) voucherCreated: boolean;
  @Column({ name: 'voucher_no', type: 'varchar', length: 80, nullable: true }) voucherNo: string | null;
  @Column({ name: 'voucher_date', type: 'date', nullable: true }) voucherDate: string | null;
  @Column({ name: 'voucher_created_by', type: 'int', nullable: true }) voucherCreatedBy: number | null;
  @Column({ name: 'voucher_created_at', type: 'datetime', nullable: true }) voucherCreatedAt: Date | null;
  @Column({ name: 'voucher_posted', type: 'boolean', default: false }) voucherPosted: boolean;
  @Column({ name: 'voucher_posted_at', type: 'datetime', nullable: true }) voucherPostedAt: Date | null;
  @Column({ name: 'cashier_key', type: 'int' }) cashierKey: number;
  @Column({ name: 'cashier_name', type: 'varchar', length: 150 }) cashierName: string;
  @Column({ name: 'accounts_remarks', type: 'text', nullable: true }) accountsRemarks: string | null;
  @Column({ name: 'voucher_type', type: 'varchar', length: 30, nullable: true }) voucherType: string | null;
  @Column({ name: 'voucher_id', type: 'bigint', nullable: true }) voucherId: string | null;
  @Column({ name: 'reviewed_by', type: 'int', nullable: true }) reviewedBy: number | null;
  @Column({ name: 'reviewed_at', type: 'datetime', nullable: true }) reviewedAt: Date | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at' }) updatedAt: Date;
}
