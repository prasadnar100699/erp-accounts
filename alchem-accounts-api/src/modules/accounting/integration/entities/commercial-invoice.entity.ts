// src/modules/accounting/integration/purchase/entities/commercial-invoice.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { SupplierMaster } from './supplier-master.entity';

@Entity('commercial_invoice')
export class CommercialInvoice {

  @PrimaryGeneratedColumn()
  commercial_invoice_key: number;

  @Column()
  invoice_number: string;

  @Column({ type: 'date', nullable: true })
  invoice_date: Date;

  @Column()
  supplier_key: number;

  @Column()
  sup_prof_inv_key: number;

  @Column({ nullable: true })
  company_key: number;

  @ManyToOne(() => SupplierMaster, (supplier) => supplier.invoices, { nullable: true })
  @JoinColumn({ name: 'supplier_key' })
  supplier: SupplierMaster;

  @Column('decimal', { precision: 19, scale: 4 })
  total_amount: number;

  @Column('decimal', { precision: 19, scale: 4 })
  gross_amount: number;

  @Column('decimal', { precision: 19, scale: 4 })
  tax_amount: number;

  @Column({ nullable: true })
  payment_approval_status: string;

  @Column({ nullable: true })
  payment_list: number;

  @Column({ nullable: true })
  accounting_posted: boolean;

  @Column({ type: 'datetime', nullable: true })
  accounting_posted_at: Date;

  @Column({ nullable: true })
  journal_entry_id: number;
}