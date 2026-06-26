import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { CommercialInvoice } from './commercial-invoice.entity';

@Entity({ name: 'commercial_invoice_details' })
export class CommercialInvoiceDetail {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'comm_inv_details_key' })
  comm_inv_details_key: number;

  @Column({ type: 'bigint', name: 'commercial_invoice_key', nullable: false })
  commercial_invoice_key: number;

  @Column({ type: 'bigint', name: 'sup_prof_inv_details_key', default: 0, nullable: false })
  sup_prof_inv_details_key: number;

  @Column({ type: 'bigint', name: 'product_key', nullable: false })
  product_key: number;

  @Column({ type: 'int', nullable: false })
  inv_qty: number;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  unit_price: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  amount: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 2, nullable: true })
  tax_per: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  tax_amount: number | null;

  @Column({ type: 'decimal', precision: 19, scale: 4, nullable: true })
  net_amount: number | null;

  @Column({ type: 'int', nullable: false })
  balance_qty: number;

  @Column({ name: 'is_dpav', type: 'boolean', nullable: true })
  is_dpav: boolean | null;

  @Column({ name: 'is_foc', type: 'boolean', nullable: true })
  is_foc: boolean | null;

  @Column({ name: 'is_rce', type: 'boolean', nullable: true })
  is_rce: boolean | null;

  @Column({ name: 'is_reambursible', type: 'boolean', nullable: true })
  is_reambursible: boolean | null;

  @Column({ type: 'date', nullable: true })
  expiry_date: Date | null;

  @Column({ type: 'date', nullable: true })
  manufacture_date: Date | null;

  @ManyToOne(() => CommercialInvoice, (invoice) => invoice.details)
  @JoinColumn({ name: 'commercial_invoice_key' })
  invoice: CommercialInvoice;
}