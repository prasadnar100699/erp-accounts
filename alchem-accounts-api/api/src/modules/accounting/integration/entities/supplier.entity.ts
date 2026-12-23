// src/modules/accounting/integration/purchase/entities/supplier.entity.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from 'typeorm';

@Entity('supplier_master')
export class Supplier {

  @PrimaryGeneratedColumn()
  supplier_key: number;

  @Column()
  supplier_name: string;

  @Column({ nullable: true })
  supplier_code: string;

  @Column()
  supplier_type: string;

  @Column()
  supplier_category: string;

  @Column()
  supplier_currency: string;

  @Column({ nullable: true })
  company_key: number;

  @Column({ nullable: true })
  country_key: number;

  @Column({ nullable: true })
  state_key: number;

  @Column({ nullable: true })
  city_key: number;

  @Column({ nullable: true })
  supplier_address: string;

  @Column({ nullable: true })
  tax_number: string;

  @Column({ nullable: true })
  credit_days: number;

  @Column({ nullable: true })
  credit_limit: number;

  @Column({ nullable: true })
  active_status: number;

  @Column({ nullable: true })
  is_delete: number;

  @Column({ type: 'timestamp', name: 'updated_dt' })
  updated_dt: Date;
}