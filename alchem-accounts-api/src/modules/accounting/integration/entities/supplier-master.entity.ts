import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { CommercialInvoice } from './commercial-invoice.entity';

@Entity({ name: 'supplier_master' })
export class SupplierMaster {
  @PrimaryGeneratedColumn({ type: 'bigint', name: 'supplier_key' })
  supplier_key: number;

  @Column({ type: 'varchar', length: 255, nullable: false })
  supplier_name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  supplier_code: string | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  department_key: number | null;

  @Column({ type: 'varchar', length: 255, unique: true, nullable: true })
  abbreviation: string | null;

  @Column({ type: 'varchar', length: 255, nullable: false })
  supplier_type: string;

  @Column({ type: 'varchar', length: 255, nullable: false })
  supplier_category: string;

  @Column({ type: 'varchar', length: 255, default: '0', nullable: true })
  supplier_group_key: string | null;

  @Column({ type: 'bigint', nullable: false })
  country_key: number;

  @Column({ type: 'bigint', default: 0, nullable: true })
  state_key: number | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  city_key: number | null;

  @Column({ name: 'is_multiple_branches', type: 'boolean', default: false, nullable: true })
  is_multiple_branches: boolean | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  supplier_address: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  tax_number: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  nif_business_reg_no: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  tax_id_details: string | null;

  @Column({ type: 'varchar', length: 255, nullable: false })
  supplier_currency: string;

  @Column({ type: 'bigint', default: 0, nullable: true })
  credit_days: number | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  credit_limit: number | null;

  @Column({ varchar: true, length: 255, nullable: false } as any)
  contract_signed_status: string;

  @Column({ type: 'date', nullable: true })
  contract_signed_dte: Date | null;

  @Column({ type: 'date', nullable: true })
  expiry_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  contract_remark: string | null;

  @Column({ type: 'bigint', default: 0, nullable: true })
  doc_type_key: number | null;

  @Column({ type: 'date', nullable: true })
  doc_created_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  doc_id_no: string | null;

  @Column({ type: 'date', nullable: true })
  doc_validity_date: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  doc_owner: string | null;

  @Column({ type: 'int', default: 0, nullable: true })
  alert_days: number | null;

  @Column({ type: 'bigint', nullable: false })
  company_key: number;

  @Column({ type: 'smallint', default: 1, nullable: true })
  active_status: number | null;

  @Column({ type: 'smallint', default: 0, nullable: true })
  is_delete: number | null;

  @Column({ type: 'timestamp', nullable: true, default: () => 'CURRENT_TIMESTAMP' })
  created_dt: Date | null;

  @Column({ type: 'timestamp', nullable: true, default: () => 'CURRENT_TIMESTAMP' })
  updated_dt: Date | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  contract_type: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  nick_name: string | null;

  @OneToMany(() => CommercialInvoice, (invoice) => invoice.supplier)
  invoices: CommercialInvoice[];
}