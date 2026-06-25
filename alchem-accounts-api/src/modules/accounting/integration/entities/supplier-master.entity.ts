import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { CommercialInvoice } from './commercial-invoice.entity';

@Entity({ name: 'supplier_master' })
export class SupplierMaster {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'supplier_key' })
  supplier_key: number;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  supplier_name: string;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  supplier_code: string | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  department_key: number | null;

  @Column({ varchar: true, length: 255, unique: true, nullable: true } as any)
  abbreviation: string | null;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  supplier_type: string;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  supplier_category: string;

  @Column({ varchar: true, length: 255, default: 0, nullable: true } as any)
  supplier_group_key: string | null;

  @Column({ type: 'bigint', nullable: false })
  country_key: number;

  @Column({ type: 'bigint', default: 0, nullable: true })
  state_key: number | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  city_key: number | null;

  @Column({ name: 'is_multiple_branches', type: 'boolean', default: false, nullable: true })
  is_multiple_branches: boolean | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  supplier_address: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  tax_number: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  nif_business_reg_no: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  tax_id_details: string | null;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  supplier_currency: string;

  @Column({ type: 'bigint', default: 0, nullable: true })
  credit_days: number | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  credit_limit: number | null;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  contract_signed_status: string;

  @Column({ date: true, nullable: true } as any)
  contract_signed_dte: Date | null;

  @Column({ date: true, nullable: true } as any)
  expiry_date: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  contract_remark: string | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  doc_type_key: number | null;

  @Column({ date: true, nullable: true } as any)
  doc_created_date: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  doc_id_no: string | null;

  @Column({ date: true, nullable: true } as any)
  doc_validity_date: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  doc_owner: string | null;

  @Column({ int: true, default: 0, nullable: true } as any)
  alert_days: number | null;

  @Column({ type: 'bigint', nullable: false })
  company_key: number;

  @Column({ smallint: true, default: 1, nullable: true } as any)
  active_status: number | null;

  @Column({ smallint: true, default: 0, nullable: true } as any)
  is_delete: number | null;

  @Column({ timestamp: true, nullable: true, default: () => 'CURRENT_TIMESTAMP' } as any)
  created_dt: Date | null;

  @Column({ timestamp: true, nullable: true, default: () => 'CURRENT_TIMESTAMP' } as any)
  updated_dt: Date | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  contract_type: string | null;

  @Column({ varchar: true, length: 255, nullable: true } as any)
  nick_name: string | null;

  @OneToMany(() => CommercialInvoice, (invoice) => invoice.supplier)
  invoices: CommercialInvoice[];
}