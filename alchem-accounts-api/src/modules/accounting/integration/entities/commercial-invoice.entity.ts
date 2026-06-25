import { Entity, PrimaryGeneratedColumn, Column, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { CommercialInvoiceDetail } from './commercial-invoice-detail.entity';
import { SupplierMaster } from './supplier-master.entity';

@Entity({ name: 'commercial_invoice' })
export class CommercialInvoice {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'commercial_invoice_key' })
  commercial_invoice_key: number;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  invoice_number: string;

  @Column({ date: true, nullable: true } as any)
  invoice_date: Date | null;

  @Column({ type: 'bigint', name: 'supplier_key', nullable: false })
  supplier_key: number;

  @Column({ type: 'bigint', name: 'sup_prof_inv_key', nullable: false })
  sup_prof_inv_key: number;

  @Column({ int: true, nullable: true } as any)
  status: number | null;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  pending_by: string;

  @Column({ name: 'linked_document', type: 'boolean', default: false, nullable: false })
  linked_document: boolean;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  total_amount: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  tax_amount: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  gross_amount: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  round_off: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  other_charges: number | null;

  @Column({ decimal: true, precision: 19, scale: 2, nullable: true } as any)
  other_tax_per: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  other_tax_amount: number | null;

  @Column({ decimal: true, precision: 19, scale: 4, nullable: true } as any)
  round_off_other: number | null;

  @Column({ type: 'bigint', name: 'company_key', nullable: false })
  company_key: number;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  shipment_status: string | null;

  @Column({ datetime: true, nullable: true } as any)
  date_of_order: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  no_of_cartons: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  no_of_pallets: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  pack_narration: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  total_vol: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  total_weight: string | null;

  @Column({ type: 'bigint', nullable: true })
  user_key: number | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  other_charges_keys: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  other_charges_amount: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  payment_approval_status: string | null;

  @Column({ smallint: true, nullable: true } as any)
  payment_list: number | null;

  @Column({ name: 'accounting_posted', type: 'smallint', default: 0, nullable: true })
  accounting_posted: number | null;

  @Column({ datetime: true, nullable: true } as any)
  accounting_posted_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  journal_entry_id: number | null;

  @ManyToOne(() => SupplierMaster, (supplier) => supplier.invoices)
  @JoinColumn({ name: 'supplier_key' })
  supplier: SupplierMaster;

  @OneToMany(() => CommercialInvoiceDetail, (detail) => detail.invoice)
  details: CommercialInvoiceDetail[];
}