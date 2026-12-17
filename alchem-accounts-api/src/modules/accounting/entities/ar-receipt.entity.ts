import { Entity, PrimaryGeneratedColumn, Column, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ARReceiptAllocation } from './ar-receipt-allocation.entity';
import { ARReceiptPaymentDetail } from './ar-receipt-payment-detail.entity';

export enum ReceiptMode {
  CASH = 'CASH',
  BANK_TRANSFER = 'BANK_TRANSFER',
  UPI = 'UPI',
  CHEQUE = 'CHEQUE',
  DD = 'DD',
}

export enum ReceiptStatus {
  RECEIPT_CREATED = 'RECEIPT_CREATED',
  RECEIPT_CONFIRMED = 'RECEIPT_CONFIRMED',
  RECEIPT_REJECTED = 'RECEIPT_REJECTED',
  RECEIPT_REVERSED = 'RECEIPT_REVERSED',
}

@Entity('ar_receipts')
export class ARReceipt {
  @PrimaryGeneratedColumn({ name: 'receipt_id' })
  receipt_id: number;

  @Column({ name: 'source_invoice_id', nullable: true })
  source_invoice_id?: number;

  @Column({ name: 'invoice_no', nullable: true })
  invoice_no?: string;

  @Column({ name: 'invoice_date', type: 'date', nullable: true })
  invoice_date?: Date;

  @Column({ name: 'client_id' })
  client_id: number;

  @Column({ name: 'company_key' })
  company_key: string;

  @Column({ name: 'receipt_date', type: 'date' })
  receipt_date: Date;

  @Column({ name: 'receipt_no', unique: true })
  receipt_no: string;

  @Column({ name: 'receipt_amount', type: 'decimal', precision: 15, scale: 2 })
  receipt_amount: number;

  @Column({ name: 'currency_code', default: 'BIF' })
  currency_code: string;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 10, scale: 6, default: 1.000000 })
  exchange_rate: number;

  @Column({ name: 'base_amount', type: 'decimal', precision: 15, scale: 2 })
  base_amount: number;

  @Column({ name: 'receipt_mode' })
  receipt_mode: ReceiptMode;

  @Column({ name: 'ledger_account_id', type: 'bigint', unsigned: true, nullable: true })
  ledger_account_id?: number;

  @Column({ name: 'bank_id', nullable: true })
  bank_id?: number;

  @Column({ name: 'bank_name', nullable: true })
  bank_name?: string;

  @Column({ name: 'bank_reference', nullable: true })
  bank_reference?: string;

  @Column({ name: 'cheque_number', type: 'varchar', length: 100, nullable: true })
  cheque_number?: string;

  @Column({ name: 'cheque_date', type: 'date', nullable: true })
  cheque_date?: Date;

  @Column({ name: 'bank_account_id', nullable: true })
  bank_account_id?: string;

  @Column({ name: 'proof_file_path', nullable: true })
  proof_file_path?: string;

  @Column({ name: 'receipt_status', default: ReceiptStatus.RECEIPT_CREATED })
  receipt_status: ReceiptStatus;

  @Column({ name: 'snapshot_locked', default: false })
  snapshot_locked: boolean;

  @Column({ name: 'gl_journal_entry_id', nullable: true })
  gl_journal_entry_id?: number;

  @Column({ name: 'gl_reversal_entry_id', nullable: true })
  gl_reversal_entry_id?: number;

  @Column({ name: 'fiscal_period_id', nullable: true })
  fiscal_period_id?: number;

  @Column({ name: 'created_by' })
  created_by: string;

  @Column({ name: 'created_by_id', nullable: true })
  created_by_id?: number;

  @Column({ name: 'confirmed_by', nullable: true })
  confirmed_by?: string;

  @Column({ name: 'confirmed_by_id', nullable: true })
  confirmed_by_id?: number;

  @Column({ name: 'confirmed_at', nullable: true })
  confirmed_at?: Date;

  @Column({ name: 'reversed_by', nullable: true })
  reversed_by?: string;

  @Column({ name: 'reversed_by_id', nullable: true })
  reversed_by_id?: number;

  @Column({ name: 'reversed_at', nullable: true })
  reversed_at?: Date;

  @Column({ name: 'reversal_reason', type: 'text', nullable: true })
  reversal_reason?: string;

  @Column({ name: 'remarks', type: 'text', nullable: true })
  remarks?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  created_at: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updated_at: Date;

  // Relations
  @OneToMany(() => ARReceiptAllocation, (alloc) => alloc.receipt)
  allocations: ARReceiptAllocation[];

  @OneToMany(() => ARReceiptPaymentDetail, (pd) => pd.receipt)
  paymentDetail: ARReceiptPaymentDetail[];
}