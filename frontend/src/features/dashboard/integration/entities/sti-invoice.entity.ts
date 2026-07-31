// src/modules/accounting/integration/entities/sti-invoice.entity.ts
//
// NOTE: Column names/types are inferred from the field mappings and
// business rules given in the Cashier module spec (commission_amt,
// commission_type, commission_percentage, sti_inv_no, invoice_status,
// invoice_type, sales_inv_id, client_id, contact_person_id, created_date).
// The exact schema of `sti_invoice` was not provided -- verify column
// types/lengths/nullability against the real sales DB table and adjust
// before running migrations/synchronize against it.
//
// This entity intentionally exposes raw/internal column names
// (commission_amt, sti_inv_no, etc). These must NEVER be returned directly
// to clients -- CashierService maps every field to the business-friendly
// names defined in SiExpenseResponseDto before it leaves this module.

import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';

@Entity({ name: 'sti_invoice' })
export class StiInvoice {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'id' })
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

  @Column({ type: 'decimal', precision: 10, scale: 2, name: 'commission_percentage', nullable: true })
  commissionPercentage: number | null;

  @Column({ type: 'varchar', length: 50, name: 'invoice_status', nullable: true })
  invoiceStatus: string | null;

  @Column({ type: 'varchar', length: 100, name: 'invoice_type', nullable: true })
  invoiceType: string | null;

  @Column({ type: 'bigint', name: 'company_key', nullable: true })
  companyKey: number | null;

  @Column({ type: 'datetime', name: 'created_date', nullable: true })
  createdDate: Date | null;
}
