// src/modules/accounting/entities/ar-receipt-payment-detail.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ARReceipt } from './ar-receipt.entity';

export enum ClearanceStatus {
  PENDING = 'PENDING',
  CLEARED = 'CLEARED',
  BOUNCED = 'BOUNCED',
  CANCELLED = 'CANCELLED',
}

@Entity('ar_receipt_payment_details')
export class ARReceiptPaymentDetail {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  receipt_id: number;

  @Column()
  payment_mode: string;

  @Column({ nullable: true })
  bank_name?: string;

  @Column({ nullable: true })
  bank_branch?: string;

  @Column({ nullable: true })
  bank_ifsc?: string;

  @Column({ nullable: true })
  transaction_id?: string;

  @Column({ nullable: true })
  upi_id?: string;

  @Column({ nullable: true })
  cheque_number?: string;

  @Column({ type: 'date', nullable: true })
  cheque_date?: Date;

  @Column({ nullable: true })
  dd_number?: string;

  @Column({ type: 'date', nullable: true })
  dd_issue_date?: Date;

  @Column({ default: ClearanceStatus.PENDING })
  clearance_status: ClearanceStatus;

  @Column({ type: 'date', nullable: true })
  clearance_date?: Date;

  @Column({ type: 'text', nullable: true })
  clearance_remarks?: string;

  @Column({ type: 'text', nullable: true })
  bounced_reason?: string;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  // ==================== RELATION ====================
  @ManyToOne(() => ARReceipt, (receipt) => receipt.paymentDetail, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'receipt_id' })
  receipt: ARReceipt;
}