// src/modules/accounting/integration/entities/sti-invoice.entity.ts

import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity({ name: 'sti_invoice' })
export class StiInvoice {
  // Real PK column is "sti_invoice"
  @PrimaryColumn({ type: 'bigint', name: 'sti_invoice' })
  id: number;

  @Column({ type: 'bigint', name: 'sales_inv_id', nullable: true })
  salesInvId: number | null;

  @Column({ type: 'bigint', name: 'client_id', nullable: true })
  clientId: number | null;

  @Column({ type: 'bigint', name: 'contact_person_id', nullable: true })
  contactPersonId: number | null;

  @Column({ type: 'varchar', length: 255, name: 'sti_inv_no', nullable: true })
  stiInvNo: string | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, name: 'commission_amt', nullable: true })
  commissionAmt: number | null;

  @Column({ type: 'varchar', length: 100, name: 'commission_type', nullable: true })
  commissionType: string | null;

  // Real column is "commission_per", not "commission_percentage"
  @Column({ type: 'decimal', precision: 10, scale: 2, name: 'commission_per', nullable: true })
  commissionPercentage: number | null;

  @Column({ type: 'varchar', length: 50, name: 'invoice_status', nullable: true })
  invoiceStatus: string | null;

  @Column({ type: 'varchar', length: 100, name: 'invoice_type', nullable: true })
  invoiceType: string | null;

  @Column({ type: 'bigint', name: 'company_key', nullable: true })
  companyKey: number | null;

  @Column({ type: 'datetime', name: 'created_date', nullable: true })
  createdDate: Date | null;

  // Approval and verification are stored on the STI invoice itself.

  @Column({ type: 'decimal', precision: 19, scale: 2, name: 'invoice_commission_value', nullable: true })
  invoiceCommissionValue: number | null;

  @Column({ type: 'varchar', length: 255, name: 'approval_status', nullable: true })
  approvalStatus: string | null;

  @Column({ type: 'bit', name: 'verified', nullable: true })
  verified: Buffer | boolean | null;

  @Column({ type: 'datetime', name: 'approve_date', nullable: true })
  approveDate: Date | null;

  @Column({ type: 'varchar', length: 255, name: 'r1', nullable: true })
  r1: string | null;

  @Column({ type: 'varchar', length: 255, name: 'r2', nullable: true })
  r2: string | null;

  @Column({ name: 'paid_by', type: 'bigint', nullable: true })
  paidBy: number | null;

  @Column({ name: 'payment_date', type: 'datetime', nullable: true })
  paymentDate: Date | string | null;

  @Column({ name: 'sti_invoice_payment_date', type: 'datetime', nullable: true })
  stiInvoicePaymentDate: Date | string | null;

  @Column({ name: 'sti_invoice_payment_status', type: 'varchar', length: 255, nullable: true })
  stiInvoicePaymentStatus: string | null;
}